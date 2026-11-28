#!/usr/bin/env bash
# Test de diff-hq.sh dans un dépôt jetable : bash analyses/capitalisation/hq/outils/diff-hq.test.sh
set -euo pipefail
SCRIPT=$(cd "$(dirname "$0")" && pwd)/diff-hq.sh
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
echoue() { printf 'ÉCHEC : %s\n' "$*" >&2; exit 1; }
ok() { printf 'ok — %s\n' "$*"; }

cd "$T"
git init -q -b main depot && cd depot
git config user.name test && git config user.email test@example.invalid
P=analyses/capitalisation/hq/00-Pilotage
mkdir -p "$P" analyses/capitalisation/hq/outils
cp "$SCRIPT" analyses/capitalisation/hq/outils/diff-hq.sh
S=analyses/capitalisation/hq/outils/diff-hq.sh
printf '# Journal\n\n| a |\n' > "$P/JOURNAL.md"
printf 'tâches v1\n' > "$P/TACHES.md"
printf 'décisions v1\n' > "$P/DECISIONS.md"
git add -A && git commit -qm un
c1=$(git rev-parse HEAD)

# Première synchronisation : tout part.
[ "$(bash $S liste | wc -l)" = 3 ] || echoue "première synchronisation : 3 fichiers attendus"
bash $S liste | grep -q $'^A\t00-Pilotage/TACHES.md\t'"$(sha256sum < "$P/TACHES.md" | cut -d' ' -f1)" \
  || echoue "empreinte de TACHES.md"
ok "première synchronisation : tous les fichiers, avec leur empreinte"

# Rien n'a changé depuis c1 : rien à envoyer, projet non modifié.
[ -z "$(bash $S liste --depuis "$c1")" ] || echoue "liste vide attendue"
if bash $S modifie --depuis "$c1" >/dev/null; then echoue "modifie devait répondre non"; fi
ok "projet non modifié : aucune ligne, « non »"

# Un changement hors de 00-Pilotage ne compte pas.
echo code > autre.txt && git add -A && git commit -qm code
[ -z "$(bash $S liste --depuis "$c1")" ] || echoue "un fichier hors 00-Pilotage a compté"
ok "un changement hors de 00-Pilotage est ignoré"

# Une modification, un ajout et une suppression.
printf 'tâches v2\n' > "$P/TACHES.md"; printf 'x\n' > "$P/CORRECTIONS.md"; git rm -q "$P/DECISIONS.md"
git add -A && git commit -qm deux
sortie=$(bash $S liste --depuis "$c1")
grep -q $'^M\t00-Pilotage/TACHES.md\t' <<< "$sortie" || echoue "TACHES.md modifié"
grep -q $'^A\t00-Pilotage/CORRECTIONS.md\t' <<< "$sortie" || echoue "CORRECTIONS.md ajouté"
grep -q $'^D\t00-Pilotage/DECISIONS.md\t-\t' <<< "$sortie" || echoue "DECISIONS.md supprimé"
[ "$(bash $S modifie --depuis "$c1")" = oui ] || echoue "modifie devait répondre oui"
ok "modifié, ajouté, supprimé"

# Marque et JOURNAL Drive : la dernière marque donne le point de départ.
marque=$(bash $S marque)
grep -Eq "^Synchronisé avec Drive le [0-9]{2}\.[0-9]{2}\.[0-9]{4} à [0-9]{2} h [0-9]{2} — commit $(git rev-parse --short=7 HEAD)$" <<< "$marque" \
  || echoue "forme de la marque : $marque"
printf '# Journal\n\n| a |\n' > ancien.md
bash $S journal --journal-drive ancien.md --ligne "Synchronisé avec Drive le 01.01.2026 à 07 h 00 — commit ${c1:0:7}" > drive1.md
bash $S journal --journal-drive drive1.md --ligne "$marque" > drive2.md
[ "$(grep -c 'Synchronisé avec Drive' drive2.md)" = 2 ] || echoue "le bloc doit garder l'historique des marques"
[ "$(grep -c '^## Synchronisation$' drive2.md)" = 1 ] || echoue "un seul titre de bloc"
[ -z "$(bash $S liste --journal-drive drive2.md)" ] || echoue "après la dernière marque, rien ne doit partir"
[ "$(bash $S liste --journal-drive drive1.md | wc -l)" = 3 ] || echoue "depuis la première marque, 3 fichiers"
ok "marque, bloc du JOURNAL Drive, départ depuis la dernière marque"

# Vérification d'une copie Drive : identique, JOURNAL avec bloc, puis écart.
mkdir drive && git show HEAD:"$P/TACHES.md" > drive/TACHES.md && git show HEAD:"$P/CORRECTIONS.md" > drive/CORRECTIONS.md
cp drive2.md drive/JOURNAL.md
bash $S verifier --dossier drive > v.txt || { cat v.txt; echoue "copie identique jugée en écart"; }
[ "$(grep -c '^identique' v.txt)" = 3 ] || echoue "3 fichiers identiques attendus"
printf 'modifié dans Drive\n' >> drive/TACHES.md; touch drive/VIEUX.md
if bash $S verifier --dossier drive > v.txt; then echoue "écart non détecté"; fi
grep -q $'^écart\tTACHES.md' v.txt || echoue "écart sur TACHES.md"
grep -q $'^absent du dépôt\tVIEUX.md' v.txt || echoue "fichier en trop dans Drive"
ok "vérification Drive contre dépôt"

# Date et commit inconnus.
[ "$(bash $S liste --depuis 2000-01-01 2>&1 >/dev/null | grep -c 'aucun commit avant')" = 1 ] || echoue "date trop ancienne"
if bash $S liste --depuis deadbeef 2>/dev/null; then echoue "commit inconnu accepté"; fi
set +e; sortie=$(bash $S modifie --depuis deadbeef 2>/dev/null); code=$?; set -e
[ "$code" = 2 ] && [ -z "$sortie" ] || echoue "modifie avec un départ introuvable : code $code, sortie « $sortie »"
printf 'Synchronisé avec Drive le 01.01.2026 à 07 h 00 — commit deadbee\n' > marque-inconnue.md
set +e; bash $S modifie --journal-drive marque-inconnue.md >/dev/null 2>&1; code=$?; set -e
[ "$code" = 2 ] || echoue "modifie avec une marque introuvable : code $code"
ok "date trop ancienne et commit inconnu refusés"
echo "diff-hq.sh : tous les tests passent."
