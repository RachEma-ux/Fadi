#!/usr/bin/env bash
# Sauvegarde du volume de terrain, relue par empreinte (GWS-425). Couvre `originaux/` et `derives/`, les seuls dossiers
# que la base référence (geodata_terrain_fichiers). Écartés : `cache-distant/` et `depot/` (relus à la source), `travail/`
# (temporaire), `exports/` (effacés après 24 h).
#   copier <terrain> <sauvegardes>                           après backup.sh : jumelée au dernier dump de <sauvegardes>
#   restaurer <sauvegardes> <horodatage|dernier> <dossier>   dossier absent ou vide ; chaque fichier est relu
#   comparer-base <hôte> <utilisateur> <base> <dossier>      chaque fichier connu de la base est là, même empreinte
#   vieux <hôte> <utilisateur> <base> <terrain>              passage à blanc : calculs anciens ou orphelins, avec leur taille
# Sous <sauvegardes>/terrain : objets/<sha256> (un contenu n'est copié qu'une fois) et terrain-<horodatage>.sha256
# (format de sha256sum, relisible à la main). Le dump est pris avant les fichiers : ceux-ci ne sont jamais réécrits, donc
# tout fichier connu du dump est dans la copie jumelle. Ce script n'efface jamais une sauvegarde ni un fichier du volume.
set -euo pipefail
export LC_ALL=C

die() { echo "terrain-sauvegarde : $*" >&2; exit 1; }
empreinte() { sha256sum < "$1" | cut -d' ' -f1; }
sql() { psql -h "$1" -U "$2" -d "$3" -v ON_ERROR_STOP=1 -tA -F $'\t' -c "SET default_transaction_read_only = on" -c "$4" | sed '1{/^SET$/d}'; }

horodatage_dernier_dump() { find "$1" -maxdepth 1 -type f -name 'fadi-*.dump' | sed 's/.*\/fadi-//; s/\.dump$//' | sort | tail -n 1; }

copier() {
  local src=$1 dst=$2 h f e n=0 neufs=0 octets=0 besoin libre
  [ -d "$src/originaux" ] && [ -d "$src/derives" ] || die "$src/originaux ou $src/derives absent : pas un volume de terrain"
  h=$(horodatage_dernier_dump "$dst"); [ -n "$h" ] || die "aucun dump fadi-*.dump dans $dst : lancer backup.sh d'abord"
  mkdir -p "$dst/terrain/objets"
  local m="$dst/terrain/terrain-$h.sha256"
  [ ! -e "$m" ] || die "copie déjà faite pour le dump $h"
  besoin=$(du -sm "$src/originaux" "$src/derives" | awk '{s += $1} END {print s}')
  libre=$(df -Pm "$dst" | awk 'NR == 2 {print $4}')
  [ $((libre - besoin)) -ge "${TERRAIN_SAUVEGARDE_RESERVE_MO:-5000}" ] || die "place insuffisante : $libre Mo libres, $besoin Mo à copier au plus"
  : > "$m.part"
  while IFS= read -r -d '' f; do
    [[ $f != *$'\n'* && $f != *\\* ]] || die "nom de fichier refusé : $f"
    e=$(empreinte "$src/$f")
    if [ ! -f "$dst/terrain/objets/$e" ]; then
      cp -- "$src/$f" "$dst/terrain/objets/$e.part"
      [ "$(empreinte "$dst/terrain/objets/$e.part")" = "$e" ] || die "copie infidèle, ou fichier modifié pendant la copie : $f"
      chmod 0400 "$dst/terrain/objets/$e.part"; mv "$dst/terrain/objets/$e.part" "$dst/terrain/objets/$e"
      neufs=$((neufs + 1)); octets=$((octets + $(stat -c %s "$src/$f")))
    fi
    printf '%s  %s\n' "$e" "$f" >> "$m.part"; n=$((n + 1))
  done < <(cd "$src" && find originaux derives -type f -print0 | sort -z)
  mv "$m.part" "$m"
  echo "terrain copié : $n fichiers, dont $neufs nouveaux ($octets octets), manifeste ${m##*/}"
}

restaurer() {
  local dir=$1 h=$2 dst=$3 m e f n=0
  [ "$h" != dernier ] || h=$(find "$dir/terrain" -maxdepth 1 -name 'terrain-*.sha256' | sed 's/.*\/terrain-//; s/\.sha256$//' | sort | tail -n 1)
  [[ $h =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || die "horodatage invalide ou aucune copie : « $h »"
  m="$dir/terrain/terrain-$h.sha256"; [ -f "$m" ] || die "manifeste absent : ${m##*/}"
  [ ! -e "$dst" ] || [ -z "$(ls -A "$dst")" ] || die "$dst n'est pas vide : restauration refusée"
  mkdir -p "$dst/originaux" "$dst/derives"
  while IFS= read -r ligne; do
    e=${ligne%%  *}; f=${ligne#*  }
    [[ $e =~ ^[0-9a-f]{64}$ && $f =~ ^(originaux|derives)/ && $f != *..* ]] || die "ligne de manifeste invalide : $ligne"
    [ -f "$dir/terrain/objets/$e" ] || die "objet absent de la sauvegarde : $e ($f)"
    mkdir -p "$dst/$(dirname "$f")"; cp -- "$dir/terrain/objets/$e" "$dst/$f"; chmod 0644 "$dst/$f"
    [ "$(empreinte "$dst/$f")" = "$e" ] || die "empreinte différente après restauration : $f"
    n=$((n + 1))
  done < "$m"
  echo "terrain restauré et relu : $n fichiers (copie $h)"
}

comparer_base() {
  local lignes cle e t n=0 ko=0
  lignes=$(sql "$1" "$2" "$3" "SELECT cle_stockage, empreinte, taille FROM geodata_terrain_fichiers ORDER BY 1")
  while IFS=$'\t' read -r cle e t; do
    [ -n "$cle" ] || continue
    n=$((n + 1))
    if [ ! -f "$4/$cle" ]; then echo "❌ absent : $cle"; ko=$((ko + 1))
    elif [ "$(stat -c %s "$4/$cle")" != "$t" ] || [ "$(empreinte "$4/$cle")" != "$e" ]; then echo "❌ différent de la base : $cle"; ko=$((ko + 1)); fi
  done <<< "$lignes"
  [ "$ko" = 0 ] || die "$ko fichier(s) sur $n ne correspondent pas à la base"
  echo "✅ base et fichiers concordent : $n fichiers, taille et empreinte"
}

vieux() {
  local connus d etat taille total=0
  connus=$(sql "$1" "$2" "$3" "SELECT id, etat, cle FROM geodata_terrain_versions ORDER BY 1")
  echo "Passage à blanc : rien n'est effacé. Une version « remplace » sert encore au retour arrière."
  while IFS= read -r d; do
    [ -n "$d" ] || continue
    etat=$(awk -F'\t' -v id="$d" '$1 == id {print $2 "\t" $3}' <<< "$connus")
    case "${etat%%$'\t'*}" in "") etat="orphelin"$'\t'"inconnu de la base" ;; remplace|retire|rejete) ;; *) continue ;; esac
    taille=$(du -sk "$4/derives/$d" | cut -f1); total=$((total + taille))
    printf '%s\t%s\t%s Ko\n' "$d" "$etat" "$taille"
  done < <(find "$4/derives" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort)
  echo "Total : $total Ko"
}

action=${1:-}; [ $# -gt 0 ] && shift
case "$action:$#" in
  copier:2) copier "$@" ;;
  restaurer:3) restaurer "$@" ;;
  comparer-base:4) comparer_base "$@" ;;
  vieux:4) vieux "$@" ;;
  *) sed -n 2,13p "$0"; exit 2 ;;
esac
