#!/usr/bin/env bash
# Relit la dernière copie du terrain avec le dump pris juste avant elle : dump restauré dans une base de contrôle jetable,
# fichiers restaurés dans un dossier jetable, puis chaque fichier connu de la base comparé (taille, SHA-256).
# Usage : terrain-verify-restore.sh <hôte> <utilisateur> <sauvegardes> <base de contrôle, nom en _check>   (PGPASSWORD)
set -euo pipefail
HOST=$1 USER_DB=$2 DIR=$3 DST=$4
[[ $DST =~ ^[a-z_]+_check$ ]] || { echo "base de contrôle refusée : $DST (nom terminé par _check)" >&2; exit 1; }
ICI=$(cd "$(dirname "$0")" && pwd)
H=$(find "$DIR/terrain" -maxdepth 1 -name 'terrain-*.sha256' 2>/dev/null | sed 's/.*\/terrain-//; s/\.sha256$//' | LC_ALL=C sort | tail -n 1)
[ -n "$H" ] || { echo "aucune copie du terrain dans $DIR" >&2; exit 1; }
[ -f "$DIR/fadi-$H.dump" ] || { echo "dump jumeau absent : fadi-$H.dump" >&2; exit 1; }
T=$(mktemp -d)
sql() { psql -h "$HOST" -U "$USER_DB" -d postgres -q -v ON_ERROR_STOP=1 "$@"; }
menage() { rm -rf "$T"; sql -c "DROP DATABASE IF EXISTS \"$DST\"" || echo "base de contrôle à retirer : $DST" >&2; }
trap menage EXIT
sql -c "DROP DATABASE IF EXISTS \"$DST\"" -c "CREATE DATABASE \"$DST\""
sh "$ICI/restore.sh" "$HOST" "$USER_DB" "$DST" "$DIR/fadi-$H.dump"
bash "$ICI/terrain-sauvegarde.sh" restaurer "$DIR" "$H" "$T/terrain"
bash "$ICI/terrain-sauvegarde.sh" comparer-base "$HOST" "$USER_DB" "$DST" "$T/terrain"
