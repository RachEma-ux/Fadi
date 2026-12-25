#!/bin/bash
# Essais de scripts/terrain-sauvegarde.sh sans base : copie, copie suivante, restauration, sauvegardes abîmées.
# La comparaison avec la base est essayée par un double de psql.
set -uo pipefail
S=$(cd "$(dirname "$0")/../../.." && pwd)/scripts/terrain-sauvegarde.sh
T=$(mktemp -d); trap 'chmod -R u+rwX "$T"; rm -rf "$T"' EXIT
export TERRAIN_SAUVEGARDE_RESERVE_MO=0
ok=0; ko=0
attendu() { # <0|nz> <libellé> <motif> commande…
  local exp=$1 lib=$2 motif=$3 out rc; shift 3
  out=$("$@" 2>&1); rc=$?
  if [ "$exp" = "$([ $rc = 0 ] && echo 0 || echo nz)" ] && grep -qF -- "$motif" <<< "$out"; then ok=$((ok + 1)); echo "✓ $lib"
  else ko=$((ko + 1)); echo "✗ $lib (code $rc)"; tail -5 <<< "$out" | sed 's/^/    /'; fi
}
V=$T/terrain; B=$T/sauvegardes; mkdir -p "$V"/{originaux,derives/gdtv_a,cache-distant,depot,travail,exports} "$B"
echo original > "$V/originaux/o1"; echo pente > "$V/derives/gdtv_a/pente.tif"; echo bloc > "$V/cache-distant/b"
attendu nz "sans dump : refus" "lancer backup.sh d'abord" bash "$S" copier "$V" "$B"
: > "$B/fadi-20261225T010000Z.dump"
attendu 0 "première copie, cache écarté" "2 fichiers, dont 2 nouveaux" bash "$S" copier "$V" "$B"
attendu nz "même dump deux fois : refus" "copie déjà faite" bash "$S" copier "$V" "$B"
: > "$B/fadi-20261225T020000Z.dump"; echo ombrage > "$V/derives/gdtv_a/ombrage.tif"
attendu 0 "copie suivante : seul le nouveau est copié" "3 fichiers, dont 1 nouveaux" bash "$S" copier "$V" "$B"
attendu nz "réserve de place respectée" "place insuffisante" env TERRAIN_SAUVEGARDE_RESERVE_MO=999999999 bash -c ": > $B/fadi-20261225T030000Z.dump; bash $S copier $V $B"
attendu 0 "restauration de la dernière copie" "3 fichiers" bash "$S" restaurer "$B" dernier "$T/r1"
attendu 0 "fichiers identiques au volume" "" bash -c "diff -r $V/originaux $T/r1/originaux && diff -r $V/derives $T/r1/derives"
attendu 0 "restauration d'une copie antérieure" "2 fichiers" bash "$S" restaurer "$B" 20261225T010000Z "$T/r2"
attendu nz "dossier non vide : refus" "n'est pas vide" bash "$S" restaurer "$B" dernier "$T/r1"
mkdir "$T/bin"; printf '#!/bin/bash\ncat "$LIGNES"\n' > "$T/bin/psql"; chmod +x "$T/bin/psql"; export LIGNES=$T/lignes
base() { printf '%s\t%s\t%s\n' "$1" "$(sha256sum < "$V/$1" | cut -d' ' -f1)" "$(stat -c %s "$V/$1")"; }
{ base originaux/o1; base derives/gdtv_a/pente.tif; } > "$LIGNES"
attendu 0 "base et fichiers concordent" "concordent : 2 fichiers" env PATH="$T/bin:$PATH" bash "$S" comparer-base h u b "$T/r1"
echo PENTE > "$T/r1/derives/gdtv_a/pente.tif"
attendu nz "contenu différent de la base : refus" "différent de la base : derives/gdtv_a/pente.tif" env PATH="$T/bin:$PATH" bash "$S" comparer-base h u b "$T/r1"
rm "$T/r1/originaux/o1"
attendu nz "fichier connu de la base mais absent : refus" "absent : originaux/o1" env PATH="$T/bin:$PATH" bash "$S" comparer-base h u b "$T/r1"
mkdir "$V/derives/gdtv_b" "$V/derives/gdtv_c"; printf 'gdtv_a\tpublie\tx\ngdtv_b\tremplace\tx\n' > "$LIGNES"
attendu 0 "vieux calculs : version remplacée listée" "gdtv_b" env PATH="$T/bin:$PATH" bash "$S" vieux h u b "$V"
attendu 0 "vieux calculs : dossier orphelin listé" "inconnu de la base" env PATH="$T/bin:$PATH" bash "$S" vieux h u b "$V"
attendu 0 "vieux calculs : version publiée jamais listée, rien d'effacé" "" bash -c "! PATH=$T/bin:\$PATH bash $S vieux h u b $V | grep gdtv_a && [ -d $V/derives/gdtv_b ] && [ -d $V/derives/gdtv_c ]"
o=$(find "$B/terrain/objets" -type f | head -1); chmod 600 "$o"; echo abime >> "$o"
attendu nz "objet abîmé dans la sauvegarde : refus" "empreinte différente après restauration" bash "$S" restaurer "$B" dernier "$T/r3"
rm "$o"; attendu nz "objet perdu : refus" "objet absent de la sauvegarde" bash "$S" restaurer "$B" dernier "$T/r4"
echo "terrain-sauvegarde : $ok réussis, $ko échecs"; [ "$ko" = 0 ]
