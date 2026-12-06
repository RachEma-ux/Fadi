#!/usr/bin/env bash
# CE-00, lot B0e en local (non qualifiant) : essais de l'API sur une base PostgreSQL locale jetable.
# Prérequis : base locale migrée, DATABASE_URL exporté, `npm run build -w apps/api` fait, port 3001 libre.
# N'accepte qu'une base sur localhost. Les essais eux-mêmes ne font que lire (pg_stat_activity) ; l'API est démarrée
# sans ses travaux de fond (courriels, surveillance, import GeoData automatique, dépôt des extensions) ni migration,
# pour que la base ne soit pas modifiée et que ces travaux ne pèsent pas sur les connexions et les latences mesurées.
set -u
case "${DATABASE_URL:-}" in *@localhost*|*@127.0.0.1*) ;; *) echo "DATABASE_URL locale requise" >&2; exit 2;; esac
PORT=3001; URL="http://localhost:$PORT/health"; LOG=${LOG:-/tmp/b0e-api.log}
ms() { date +%s%3N; }
cnx() { psql "$DATABASE_URL" -Atc "SELECT count(*) FROM pg_stat_activity WHERE application_name = 'fadi-api'" 2>/dev/null || echo "?"; }
demarrer() { (env -u DATABASE_MIGRATION_URL -u MIGRATE_ON_START -u MIGRATE_ONLY ACCOUNT_WORKERS=0 STUDIO_SURVEILLANCE=0 \
  GEODATA_IMPORT_AUTO=non EXTENSIONS_DEPOT_AUTO=non nohup node apps/api/dist/server.js >"$LOG" 2>&1 &); }
attendre() { local t0; t0=$(ms); for _ in $(seq 1 600); do [ "$(curl -s -o /dev/null -w '%{http_code}' "$URL")" = "200" ] && { echo $(( $(ms) - t0 )); return; }; sleep 0.05; done; echo "jamais"; }
pid() { pgrep -f "apps/api/dist/server.js" | head -1; }

demarrer; echo "E1 démarrage : santé 200 après $(attendre) ms ; connexions fadi-api au repos : $(cnx)"
echo "E2 charge : 400 requêtes /health, 50 en parallèle"
seq 400 | xargs -P 50 -I{} curl -s -o /dev/null -w '%{http_code} %{time_total}\n' "$URL" > /tmp/b0e-latences.txt &
CH=$!; MAXC=0; while kill -0 $CH 2>/dev/null; do c=$(cnx); [ "$c" != "?" ] && [ "$c" -gt "$MAXC" ] && MAXC=$c; sleep 0.02; done
echo "   réponses : $(cut -d' ' -f1 /tmp/b0e-latences.txt | sort | uniq -c | tr -s ' ' | tr '\n' ';')"
cut -d' ' -f2 /tmp/b0e-latences.txt | sort -n | awk -v m="$MAXC" '{a[NR]=$1} END {printf "   p50 %.1f ms, p95 %.1f ms, max %.1f ms ; connexions fadi-api au plus : %s\n", a[int(NR*0.5)]*1000, a[int(NR*0.95)]*1000, a[NR]*1000, m}'
echo "E3 base arrêtée pendant que l'API tourne (API vivante avant : $([ -n "$(pid)" ] && echo oui || echo non))"
service postgresql stop >/dev/null 2>&1; sleep 1; t0=$(ms); code=$(curl -s -o /dev/null -w '%{http_code}' "$URL"); echo "   santé : $code en $(( $(ms) - t0 )) ms ; processus API vivant : $([ -n "$(pid)" ] && echo oui || echo non)"
service postgresql start >/dev/null 2>&1; echo "   base relancée : santé 200 après $(attendre) ms, sans relancer l'API ; connexions : $(cnx)"
echo "E4 arrêt propre (SIGTERM)"
P=$(pid); t0=$(ms); kill -TERM "$P"; while kill -0 "$P" 2>/dev/null; do sleep 0.02; done; echo "   processus terminé en $(( $(ms) - t0 )) ms ; connexions restantes : $(cnx)"
echo "E5 arrêt brutal (SIGKILL) puis redémarrage"
demarrer; attendre >/dev/null; P=$(pid); kill -KILL "$P"; sleep 0.5; echo "   connexions fadi-api 0,5 s après : $(cnx)"
demarrer; echo "   redémarrage : santé 200 après $(attendre) ms ; connexions : $(cnx)"
kill -TERM "$(pid)" 2>/dev/null; sleep 1
