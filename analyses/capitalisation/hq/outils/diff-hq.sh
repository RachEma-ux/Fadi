#!/usr/bin/env bash
# diff-hq.sh — ce qui doit partir dans Drive à la fin d'une session, pour le seul projet du dépôt.
#
# Source = le dépôt : `analyses/capitalisation/hq/00-Pilotage/` est la copie de référence de
# `Claude HQ/Projets/<projet>/00-Pilotage/` dans Drive (règle 8 de Claude HQ/CLAUDE.md, voir ../SYNCHRONISATION.md).
#
# Usage
#   diff-hq.sh liste    [--depuis <commit|date>] [--journal-drive <fichier>] [--ref <ref>]
#       Fichiers de 00-Pilotage modifiés entre <depuis> et <ref> (défaut origin/main, sinon HEAD).
#       Une ligne par fichier, séparée par des tabulations :  état  chemin-Drive  sha256  chemin-dépôt
#       état : A ajouté · M modifié · D supprimé (pas d'empreinte). Rien à envoyer = aucune ligne, code 0.
#       <depuis> : un commit, ou une date « AAAA-MM-JJ » / « AAAA-MM-JJ HH:MM » (heure de Zurich) ;
#       sans --depuis, le commit de la dernière marque du JOURNAL Drive passé par --journal-drive ;
#       sans l'un ni l'autre : tous les fichiers (première synchronisation).
#   diff-hq.sh modifie  [mêmes options]
#       Écrit « oui » (code 0) si le projet a changé depuis <depuis>, « non » (code 1) sinon.
#   diff-hq.sh journal  --journal-drive <fichier> --ligne "<texte>" [--ref <ref>]
#       Écrit sur la sortie le JOURNAL à envoyer : le JOURNAL du dépôt à <ref>, puis le bloc
#       « Synchronisation » déjà présent dans le JOURNAL Drive, puis la nouvelle ligne.
#   diff-hq.sh marque   [--ref <ref>]
#       Écrit la ligne de marque à ajouter : « Synchronisé avec Drive le JJ.MM.AAAA à HH h MM — commit <sha> ».
#   diff-hq.sh verifier --dossier <copie locale du 00-Pilotage Drive> [--ref <ref>]
#       Compare chaque fichier téléchargé de Drive à celui du dépôt (le bloc « Synchronisation » du JOURNAL est
#       ignoré). Écrit « identique » / « écart » / « absent de Drive » / « absent du dépôt » par fichier ; code 1 s'il
#       y a un écart.
#
# Le script ne lit ni n'écrit Drive : il dit au coordinateur quoi envoyer, lui seul a l'écriture Drive.
set -euo pipefail

RACINE=$(git rev-parse --show-toplevel)
PILOTAGE=analyses/capitalisation/hq/00-Pilotage
BLOC='<!-- synchronisation-drive : bloc écrit par le coordinateur, absent du dépôt -->'
TZ_SUISSE=Europe/Zurich

erreur() { printf 'diff-hq : %s\n' "$*" >&2; exit 2; }

commande=${1:-}
[ -n "$commande" ] || erreur "commande attendue : liste, modifie, journal, marque ou verifier"
shift
depuis='' journal_drive='' ref='' ligne='' dossier=''
while [ $# -gt 0 ]; do
  case "$1" in
    --depuis) depuis=${2-}; shift 2 ;;
    --journal-drive) journal_drive=${2-}; shift 2 ;;
    --ref) ref=${2-}; shift 2 ;;
    --ligne) ligne=${2-}; shift 2 ;;
    --dossier) dossier=${2-}; shift 2 ;;
    *) erreur "option inconnue : $1" ;;
  esac
done
cd "$RACINE"
if [ -z "$ref" ]; then
  if git rev-parse -q --verify origin/main >/dev/null; then ref=origin/main; else ref=HEAD; fi
fi
tete=$(git rev-parse -q --verify "$ref^{commit}") || erreur "référence introuvable : $ref"

# Commit de la dernière marque d'un JOURNAL Drive.
derniere_marque() {
  [ -f "$1" ] || erreur "JOURNAL Drive introuvable : $1"
  sed -n 's/.*Synchronisé avec Drive le .* — commit \([0-9a-f]\{7,40\}\).*/\1/p' "$1" | tail -n 1
}

# Résout <depuis> en commit ; vide = tout le projet.
base_de() {
  local d=$1 c
  if [ -z "$d" ] && [ -n "$journal_drive" ]; then d=$(derniere_marque "$journal_drive"); fi
  [ -n "$d" ] || return 0
  if [[ "$d" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}([ T][0-9]{2}:[0-9]{2})?$ ]]; then
    c=$(TZ=$TZ_SUISSE git rev-list -1 --before="$d" "$tete" 2>/dev/null || true)
    [ -n "$c" ] || erreur "aucun commit avant le $d dans l'historique local (clone superficiel ? git fetch --depth=200 origin main)"
    printf '%s\n' "$c"
    return 0
  fi
  c=$(git rev-parse -q --verify "$d^{commit}") \
    || erreur "commit $d absent du clone (clone superficiel ? git fetch --depth=200 origin main)"
  printf '%s\n' "$c"
}

lister() {
  local base etat chemin nom
  base=$(base_de "$depuis") || exit 2
  if [ -z "$base" ]; then
    git ls-tree -r --name-only "$tete" -- "$PILOTAGE" | sed 's/^/A\t/'
  else
    git diff --no-renames --name-status "$base" "$tete" -- "$PILOTAGE"
  fi | while IFS=$'\t' read -r etat chemin; do
    nom=${chemin#"$PILOTAGE"/}
    if [ "$etat" = D ]; then
      printf 'D\t00-Pilotage/%s\t-\t%s\n' "$nom" "$chemin"
    else
      printf '%s\t00-Pilotage/%s\t%s\t%s\n' "${etat:0:1}" "$nom" "$(git show "$tete:$chemin" | sha256sum | cut -d' ' -f1)" "$chemin"
    fi
  done
}

# Contenu d'un JOURNAL Drive sans son bloc de synchronisation.
sans_bloc() { awk -v b="$BLOC" '$0 == b { exit } { print }' "$1"; }
sans_fin_vide() { sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'; }
bloc_de() { awk -v b="$BLOC" 'f { print } $0 == b { f = 1 }' "$1"; }

case "$commande" in
  liste) lister ;;
  modifie)
    # Le point de départ doit être résolu : une erreur n'est jamais lue comme « modifié ».
    sortie=$(lister) || exit 2
    if [ -n "$sortie" ]; then echo oui; else echo non; exit 1; fi ;;
  marque)
    printf 'Synchronisé avec Drive le %s — commit %s\n' \
      "$(TZ=$TZ_SUISSE date '+%d.%m.%Y à %H h %M')" "$(git rev-parse --short=7 "$tete")" ;;
  journal)
    [ -n "$journal_drive" ] || erreur "--journal-drive attendu"
    [ -n "$ligne" ] || erreur "--ligne attendue"
    [ -f "$journal_drive" ] || erreur "JOURNAL Drive introuvable : $journal_drive"
    git show "$tete:$PILOTAGE/JOURNAL.md"
    printf '\n%s\n\n## Synchronisation\n\n' "$BLOC"
    bloc_de "$journal_drive" | sed '/^## Synchronisation$/d' | sed '/./,$!d'
    printf -- '- %s\n' "$ligne" ;;
  verifier)
    [ -d "$dossier" ] || erreur "--dossier attendu (copie locale du 00-Pilotage Drive)"
    ecart=0
    noms=$( { git ls-tree -r --name-only "$tete" -- "$PILOTAGE" | sed "s|^$PILOTAGE/||"; (cd "$dossier" && find . -type f -name '*.md' | sed 's|^\./||'); } | sort -u)
    while IFS= read -r nom; do
      [ -n "$nom" ] || continue
      if ! git cat-file -e "$tete:$PILOTAGE/$nom" 2>/dev/null; then printf 'absent du dépôt\t%s\n' "$nom"; ecart=1; continue; fi
      if [ ! -f "$dossier/$nom" ]; then printf 'absent de Drive\t%s\n' "$nom"; ecart=1; continue; fi
      if [ "$nom" = JOURNAL.md ]; then
        # Le bloc « Synchronisation » n'existe que dans Drive ; les lignes vides finales ne comptent pas.
        drive=$(sans_bloc "$dossier/$nom" | sans_fin_vide | sha256sum)
        depot=$(git show "$tete:$PILOTAGE/$nom" | sans_fin_vide | sha256sum)
      else
        drive=$(sha256sum < "$dossier/$nom")
        depot=$(git show "$tete:$PILOTAGE/$nom" | sha256sum)
      fi
      if [ "$drive" = "$depot" ]; then printf 'identique\t%s\n' "$nom"; else printf 'écart\t%s\n' "$nom"; ecart=1; fi
    done <<< "$noms"
    exit "$ecart" ;;
  *) erreur "commande inconnue : $commande" ;;
esac
