#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")"; pwd)
: "${FADI_SOURCE:?fournir la copie fixée de Fadi}"
bindir=${PG_BINDIR:-$(pg_config --bindir)}
dir=$(mktemp -d "${TMPDIR:-/tmp}/ce00-postgis.XXXXXX")
stop() {
  "$bindir/pg_ctl" -D "$dir" -m fast -w stop >/dev/null 2>&1 || true
  if [[ ! -e "$dir/postmaster.pid" ]]; then rm -rf -- "$dir"; fi
}
trap stop EXIT
port=${CE00_PORT:-55478}
"$bindir/initdb" -D "$dir" -U fadi -A trust --no-locale --no-sync >&2
"$bindir/pg_ctl" -D "$dir" -l "$dir/postgres.log" -o "-h 127.0.0.1 -p $port -c unix_socket_directories=''" -w start >&2
"$bindir/createdb" -h 127.0.0.1 -p "$port" -U fadi ce00_jetable
"$bindir/psql" -h 127.0.0.1 -p "$port" -U fadi -d ce00_jetable -v ON_ERROR_STOP=1 -c 'CREATE EXTENSION postgis;' >&2
export CE00_DSN="postgresql://fadi@127.0.0.1:$port/ce00_jetable"
cd "$FADI_SOURCE"
if [[ "${CE00_MODE:-sql}" == "terrain" ]]; then
  export DATABASE_URL="$CE00_DSN" NODE_ENV=development
  node --import tsx apps/api/src/db/migrate.ts >&2
  node --import tsx "$here/recette-terrain.mts"
else
  node --import tsx "$here/banc-postgis.mts"
fi
