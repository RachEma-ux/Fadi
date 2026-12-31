#!/bin/bash
# Tests de fadi-preprod sans root ni démon Docker : dispositions jetables, doubles de docker / curl (doubles/), rôles
# simulés par SUDO_USER. Couvre la garde d'isolation (cas normaux + configurations dangereuses, dont le service
# terrain-import du profil terrain), la commande `terrain` (rôles, arguments fermés, entrée /dev/null), la propagation des
# échecs (build, check, smoke, backup, restore-check, migrate, e2e), la séparation D-7 (service migrate, app en fadi_app), l'extraction des rapports (liens, chemins),
# les droits des résultats, la séparation administrateur / opérateur et l'intégrité du code approuvé ; puis lance
# run-auto.sh (déploiement automatique, fadi-preprod-auto).
# Usage : deploy/preprod/tests/run.sh   (requiert bash, git, python3, le client docker compose)
set -uo pipefail
umask 077
ICI=$(cd "$(dirname "$0")" && pwd)
PREPROD=$(dirname "$ICI")
REPO=$(cd "$PREPROD/../.." && pwd)
SCRIPT=$PREPROD/fadi-preprod
T=$(mktemp -d)
trap 'chmod -R u+rwX "$T" 2>/dev/null; rm -rf "$T"' EXIT
ok=0; ko=0

# Liste e2e par défaut, calculée par fadi-preprod (e2e_defaut) sur le ci.yml de ce dépôt.
liste_e2e() { ( die() { echo "$*" >&2; exit 1; }; SRC=$REPO; eval "$(sed -n '/^E2E_HORS=/p;/^e2e_defaut() {/,/^}/p' "$SCRIPT")"; e2e_defaut ); }

# Disposition jetable : src = dépôt git (deploy/preprod + scénarios vides), commit approuvé, secrets factices 0600.
dispo() {
  local B=$T/$1
  mkdir -m 0700 "$B" "$B/env" "$B/src"
  mkdir -p "$B/src/deploy" "$B/src/apps/web/e2e"
  cp -r "$PREPROD" "$B/src/deploy/"; rm -rf "$B/src/deploy/preprod/tests"
  for s in $(liste_e2e); do : > "$B/src/apps/web/e2e/$s.mjs"; done
  mkdir -p "$B/src/.github/workflows"; cp "$REPO/.github/workflows/ci.yml" "$B/src/.github/workflows/"   # source de E2E_DEFAUT
  for f in "$REPO"/apps/web/e2e/*.mjs; do   # recettes écartées pour lecture de courriel : marqueur seul
    [ -e "$B/src/apps/web/e2e/${f##*/}" ] || ! grep -qE 'lib-invitations|MAILPIT|API_LOG' "$f" || echo lib-invitations > "$B/src/apps/web/e2e/${f##*/}"
  done
  mkdir -p "$B/src/docs/geodata"; cp -r "$REPO/docs/geodata/terrain" "$B/src/docs/geodata/"   # liste fermée des fiches
  git -C "$B/src" init -q
  git -C "$B/src" add -A
  git -C "$B/src" -c user.name=test -c user.email=test@invalid commit -qm dispo
  git -C "$B/src" rev-parse HEAD > "$B/approved-commit"
  chmod -R u=rwX,go=rX "$B/src"   # comme `sync` : code lisible par l'image, BASE reste en 0700
  printf 'PREPROD_POSTGRES_PASSWORD=test-a\nPREPROD_ARCHIVE_SIGNING_KEY=test-b\nPREPROD_FADI_APP_DB_PASSWORD=test-c\n' > "$B/env/.env.preprod"
  chmod 0600 "$B/env/.env.preprod"
  echo "$B"
}
# Lance fadi-preprod sur la disposition $B en opérateur.
fp() { env FADI_PREPROD_BASE="$B" FADI_PREPROD_TEST_BIN="$ICI/doubles" SUDO_USER=claude-fadi "$SCRIPT" "$@"; }
# Idem avec une variable de double (MOCK_…=valeur) ; fpa : administrateur (SUDO_USER vide).
fpe() { local vars=(); while [[ ${1:-} =~ ^[A-Z_]+= ]]; do vars+=("$1"); shift; done
  env "${vars[@]}" FADI_PREPROD_BASE="$B" FADI_PREPROD_TEST_BIN="$ICI/doubles" SUDO_USER=claude-fadi "$SCRIPT" "$@"; }
fpa() { local vars=(); while [[ ${1:-} =~ ^[A-Z_]+= ]]; do vars+=("$1"); shift; done
  env "${vars[@]}" FADI_PREPROD_BASE="$B" FADI_PREPROD_TEST_BIN="$ICI/doubles" SUDO_USER= "$SCRIPT" "$@"; }

# attendu <0|nz> <libellé> [motif attendu dans la sortie] -- commande…
attendu() {
  local exp=$1 lib=$2 motif="" out rc; shift 2
  if [ "$1" != -- ]; then motif=$1; shift; fi; shift
  out=$("$@" 2>&1); rc=$?
  local bon=0
  if [ "$exp" = 0 ]; then [ $rc -eq 0 ] && bon=1; else [ $rc -ne 0 ] && bon=1; fi
  if [ $bon -eq 1 ] && [ -n "$motif" ] && ! grep -qF -- "$motif" <<< "$out"; then bon=0; fi
  if [ $bon -eq 1 ]; then ok=$((ok + 1)); echo "✓ $lib (code $rc)"
  else ko=$((ko + 1)); echo "✗ $lib (code $rc, attendu $exp${motif:+, motif « $motif »})"; tail -8 <<< "$out" | sed 's/^/    /'; fi
}
# Modifie compose.yml de la disposition (remplacements uniques, par paires motif / remplacement), commit et approbation
# du nouveau commit.
muter() {
  python3 -I - "$B/src/deploy/preprod/compose.yml" "$@" <<'PY' || return 1
import sys
p, paires = sys.argv[1], sys.argv[2:]
t = open(p).read()
for a, b in zip(paires[::2], paires[1::2]):
    if a not in t: sys.exit(f"motif absent : {a!r}")
    t = t.replace(a, b, 1)
open(p, "w").write(t)
PY
  git -C "$B/src" -c user.name=test -c user.email=test@invalid commit -qam mutation
  git -C "$B/src" rev-parse HEAD > "$B/approved-commit"
}

echo "== Garde d'isolation"
B=$(dispo garde)
attendu 0 "garde : configuration normale" "✓ garde" -- fp garde
: > "$B/edge.on"
attendu 0 "garde : configuration phase 4 (edge)" "fadi-preprod-edge" -- fp garde
rm -f "$B/edge.on"
NL=$'\n'
MUT=(
  "port public|\"127.0.0.1:3101:3001\"|\"3101:3001\""
  "conteneur privilégié|    restart: unless-stopped|    privileged: true${NL}    restart: unless-stopped"
  "volume de production|fadi-preprod-db:/var/lib|fadi-db:/var/lib"
  "montage de l'hôte|      - fadi-preprod-out:/out|      - /:/host${NL}      - fadi-preprod-out:/out"
  "réseau de l'hôte|    network_mode: \"service:app\"|    network_mode: host"
  "migration au démarrage|MIGRATE_ON_START: \"0\"|MIGRATE_ON_START: \"1\""
  "app en superutilisateur (D-7)|postgresql://fadi_app:|postgresql://fadi:"
  "identifiant de migration donné à app|      APP_PUBLIC_URL:|      DATABASE_MIGRATION_URL: postgresql://fadi:x@db:5432/fadi${NL}      APP_PUBLIC_URL:"
  "mode migration dans app|      APP_PUBLIC_URL:|      MIGRATE_ONLY: \"1\"${NL}      APP_PUBLIC_URL:"
  "app sans attendre la migration|condition: service_completed_successfully|condition: service_started"
  "migrate relancé en boucle|    restart: \"no\"|    restart: unless-stopped"
  "migrate avec un port|    restart: \"no\"|    restart: \"no\"${NL}    ports:${NL}      - \"127.0.0.1:3102:3001\""
  "migrate sur le réseau front|      - internal${NL}    mem_limit: 1g|      - internal${NL}      - front${NL}    mem_limit: 1g"
  "migrate sans MIGRATE_ONLY|      MIGRATE_ONLY: \"1\"${NL}      NODE_ENV|      NODE_ENV"
  "base de production|@db:5432/fadi${NL}      WEB_ORIGIN: \${PREPROD|@172.18.0.2:5432/fadi${NL}      WEB_ORIGIN: \${PREPROD"
  "réseau de production externe|    name: fadi-preprod-front|    name: app_default${NL}    external: true"
  "image non autorisée|image: postgis/postgis:16-3.4${NL}    restart|image: postgres:16${NL}    restart"
  "SMTP_PASS donné à la recette (UM-28)|      ARCHIVE_SIGNING_KEY: \${PREPROD_ARCHIVE_SIGNING_KEY}${NL}|      ARCHIVE_SIGNING_KEY: \${PREPROD_ARCHIVE_SIGNING_KEY}${NL}      SMTP_PASS: \${PREPROD_SMTP_PASS:-}${NL}"
  "recette sur une image de base étrangère|APP_IMAGE: fadi-preprod-app:|APP_IMAGE: node:22-"
  "terrain en écriture pour la recette (GWS-425)|      - fadi-preprod-terrain:/data/terrain:ro${NL}    mem_limit: 3g|      - fadi-preprod-terrain:/data/terrain${NL}    mem_limit: 3g"
  "contexte de build supplémentaire|        APP_IMAGE: fadi-preprod-app:|        APP_IMAGE: fadi-preprod-app:\${FADI_COMMIT}${NL}      additional_contexts:${NL}        hote: /etc${NL}#"
  "volume de production externe|  fadi-preprod-db:${NL}    name: fadi-preprod-db|  fadi-preprod-db:${NL}    name: app_fadi-db${NL}    external: true"
)
# D-7 : refus attendus de la garde elle-même (motif exact), pas d'une configuration invalide.
declare -A MOTIF=(
  ["migration au démarrage"]="MIGRATE_ON_START=1 (attendu 0)"
  ["app en superutilisateur (D-7)"]="DATABASE_URL doit utiliser le rôle fadi_app"
  ["identifiant de migration donné à app"]="DATABASE_MIGRATION_URL réservé au service migrate"
  ["mode migration dans app"]="MIGRATE_ONLY réservé au service migrate"
  ["app sans attendre la migration"]="doit dépendre de migrate"
  ["migrate relancé en boucle"]="service migrate : restart"
  ["migrate avec un port"]="service migrate : aucun port publié"
  ["migrate sur le réseau front"]="attendu internal seul"
  ["migrate sans MIGRATE_ONLY"]="MIGRATE_ONLY=1 exigé"
  ["SMTP_PASS donné à la recette (UM-28)"]="SMTP_PASS réservé au service app"
  ["recette sur une image de base étrangère"]="APP_IMAGE"
  ["terrain en écriture pour la recette (GWS-425)"]="fadi-preprod-terrain en lecture seule exigé"
  ["contexte de build supplémentaire"]="additional_contexts interdit"
)
for m in "${MUT[@]}"; do
  # Découpage sans `read` : les motifs contiennent des sauts de ligne (${NL}), que `read` tronquerait.
  lib=${m%%|*}; reste=${m#*|}; a=${reste%%|*}; b=${reste#*|}
  B=$(dispo "mut-$RANDOM$RANDOM")
  if muter "$a" "$b"; then attendu nz "garde refuse : $lib" "${MOTIF[$lib]:-}" -- fp garde
  else ko=$((ko + 1)); echo "✗ mutation non appliquée : $lib"; fi
done

echo "== Garde : service terrain-import (profil terrain, TER-02)"
B=$(dispo garde-terrain); : > "$T/trace-garde"
attendu 0 "garde : terrain-import contrôlé dans la configuration normale" "terrain-import borné" -- fpe MOCK_TRACE="$T/trace-garde" garde
grep -q -- '--profile recette --profile terrain config --format json' "$T/trace-garde" \
  && { ok=$((ok + 1)); echo "✓ garde : configuration rendue avec les profils recette ET terrain"; } \
  || { ko=$((ko + 1)); echo "✗ garde : profil terrain absent de la configuration contrôlée"; sed 's/^/    /' "$T/trace-garde"; }
TI_VOL="      - fadi-preprod-terrain:/data/terrain${NL}    # \`front\`"
TI_DB="      DATABASE_URL: postgresql://fadi_app:\${PREPROD_FADI_APP_DB_PASSWORD:?PREPROD_FADI_APP_DB_PASSWORD manquant (fadi-preprod init-env)}@db:5432/fadi${NL}      NODE_ENV: production${NL}      GEODATA_TERRAIN_DIR"
TI_PROF="    profiles: [\"terrain\"]${NL}    restart: \"no\""
TI_IMG="image: fadi-preprod-app:\${FADI_COMMIT:?FADI_COMMIT manquant}${NL}    profiles: [\"terrain\"]"
TI_NETS="    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 1g"
VOLS="volumes:${NL}  fadi-preprod-db:"
NETS="networks:${NL}  internal:"
# terrain_mut <libellé> <motif de refus exact> <motif> <remplacement> [<motif> <remplacement>…]
terrain_mut() {
  local lib=$1 motif=$2; shift 2
  B=$(dispo "ti-$RANDOM$RANDOM")
  if muter "$@"; then attendu nz "garde refuse (terrain-import) : $lib" "$motif" -- fp garde
  else ko=$((ko + 1)); echo "✗ mutation non appliquée : $lib"; fi
}
HC_OFF="    # Aucun serveur HTTP : la sonde de l'image vise l'API (localhost:3001/health) et le marquerait « unhealthy » à tort ;${NL}    # l'état du conteneur (en cours, terminé et son code de sortie) fait foi.${NL}    healthcheck:${NL}      disable: true${NL}"
terrain_mut "sonde de l'image (aucune sonde propre)" "service terrain-import : sonde de santé désactivée exigée" \
  "${HC_OFF}${NL}  # Fond mondial" "${NL}  # Fond mondial"
terrain_mut "montage de l'hôte" "service terrain-import : volume '/mnt/data' interdit (fadi-preprod-terrain seul)" \
  "$TI_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}      - /mnt/data:/hote${NL}    # \`front\`"
terrain_mut "volume externe (production)" "service terrain-import : volume 'prod' interdit (fadi-preprod-terrain seul)" \
  "$TI_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}      - prod:/prod${NL}    # \`front\`" \
  "$VOLS" "volumes:${NL}  prod:${NL}    name: app_fadi-db${NL}    external: true${NL}  fadi-preprod-db:"
terrain_mut "second volume fadi-preprod (sauvegardes)" "service terrain-import : volume 'fadi-preprod-backups' interdit" \
  "$TI_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}      - fadi-preprod-backups:/backups${NL}    # \`front\`"
terrain_mut "volume terrain en lecture seule" "service terrain-import : fadi-preprod-terrain en écriture exigé" \
  "$TI_VOL" "      - fadi-preprod-terrain:/data/terrain:ro${NL}    # \`front\`"
terrain_mut "port publié (même local)" "service terrain-import : aucun port publié" \
  "$TI_PROF" "${TI_PROF}${NL}    ports:${NL}      - \"127.0.0.1:3102:3001\""
terrain_mut "réseau inconnu" "service terrain-import : réseaux ['autre', 'front', 'internal'] (attendu front et internal seuls)" \
  "$TI_NETS" "    networks:${NL}      - internal${NL}      - front${NL}      - autre${NL}    mem_limit: 1g" \
  "$NETS" "networks:${NL}  autre:${NL}    name: fadi-preprod-autre${NL}  internal:"
terrain_mut "réseau de l'hôte" "service terrain-import : network_mode interdit" \
  "$TI_NETS" "    network_mode: host${NL}    mem_limit: 1g"
terrain_mut "rôle superutilisateur" "service terrain-import : DATABASE_URL doit utiliser le rôle fadi_app sur @db:5432" \
  "$TI_DB" "      DATABASE_URL: postgresql://fadi:\${PREPROD_POSTGRES_PASSWORD}@db:5432/fadi${NL}      NODE_ENV: production${NL}      GEODATA_TERRAIN_DIR"
terrain_mut "base hors préproduction" "service terrain-import : DATABASE_URL doit utiliser le rôle fadi_app sur @db:5432" \
  "$TI_DB" "      DATABASE_URL: postgresql://fadi_app:x@172.18.0.2:5432/fadi${NL}      NODE_ENV: production${NL}      GEODATA_TERRAIN_DIR"
terrain_mut "SMTP_PASS" "service terrain-import : SMTP_PASS interdit" \
  "$TI_DB" "${TI_DB%GEODATA_TERRAIN_DIR}SMTP_PASS: \${PREPROD_SMTP_PASS:-}${NL}      GEODATA_TERRAIN_DIR"
terrain_mut "identifiant de migration" "service terrain-import : DATABASE_MIGRATION_URL interdit" \
  "$TI_DB" "${TI_DB%GEODATA_TERRAIN_DIR}DATABASE_MIGRATION_URL: postgresql://fadi:x@db:5432/fadi${NL}      GEODATA_TERRAIN_DIR"
terrain_mut "relancé en boucle" "service terrain-import : restart 'unless-stopped' (attendu \"no\")" \
  "$TI_PROF" "    profiles: [\"terrain\"]${NL}    restart: unless-stopped"
terrain_mut "image de la recette" "service terrain-import : image 'fadi-preprod-recette:" \
  "$TI_IMG" "image: fadi-preprod-recette:\${FADI_COMMIT:?FADI_COMMIT manquant}${NL}    profiles: [\"terrain\"]"
terrain_mut "image d'un autre commit" "service terrain-import : image 'fadi-preprod-app:0123456789ab'" \
  "$TI_IMG" "image: fadi-preprod-app:0123456789ab${NL}    profiles: [\"terrain\"]"
terrain_mut "service hors du profil contrôlé" "service terrain-import absent" \
  "$TI_PROF" "    profiles: [\"autre\"]${NL}    restart: \"no\""
terrain_mut "service inconnu du profil terrain (liste fermée)" "service 'terrain-extra' inconnu (liste fermée" \
  "$VOLS" "  terrain-extra:${NL}    image: fadi-preprod-app:\${FADI_COMMIT}${NL}    profiles: [\"terrain\"]${NL}    restart: \"no\"${NL}    networks:${NL}      - internal${NL}${NL}${VOLS}"
terrain_mut "service inconnu sans profil (liste fermée)" "service 'outil' inconnu (liste fermée" \
  "$VOLS" "  outil:${NL}    image: fadi-preprod-app:\${FADI_COMMIT}${NL}    restart: \"no\"${NL}    networks:${NL}      - internal${NL}${NL}${VOLS}"

echo "== Garde : service terrain-worker (TER-03, PR #387)"
# Bloc de la PR #387 (tête 7a786af), quota aligné sur 30 Go : inséré dans compose.yml de la disposition.
TW_NETS="    networks:${NL}      - internal${NL}    mem_limit: 3g"
TW_IMG="    image: fadi-preprod-app:\${FADI_COMMIT:?FADI_COMMIT manquant}-terrain"
TW_DF="      dockerfile: deploy/preprod/terrain-worker.Dockerfile"
TW_REST="    profiles: [\"terrain\"]${NL}    restart: \"no\"${NL}    depends_on:${NL}      db:${NL}        condition: service_healthy${NL}    environment:${NL}      DATABASE_URL: postgresql://fadi_app:"
TW_ENV="      NODE_ENV: production${NL}      GEODATA_TERRAIN_DIR: /data/terrain${NL}      GEODATA_TERRAIN_QUOTA_GO: \${PREPROD_GEODATA_TERRAIN_QUOTA_GO:-30}${NL}      GEODATA_TERRAIN_DEROGATION_TER_D26: \${PREPROD_GEODATA_TERRAIN_DEROGATION_TER_D26:-non}${NL}      # Export d'une zone du fond mondial (GWS-448) : cellules lues par le service terrain-distant, réseau internal seul.${NL}      GEODATA_TERRAIN_DISTANT_URL: http://fadi-preprod-terrain-distant:3002${NL}      GEODATA_TERRAIN_EXPORT_DUREE_HEURES: \${PREPROD_GEODATA_TERRAIN_EXPORT_DUREE_HEURES-24}${NL}    volumes:${NL}      - fadi-preprod-terrain:/data/terrain${NL}${TW_NETS}"
WORKER="  terrain-worker:${NL}${TW_IMG}${NL}    build:${NL}      context: \${FADI_SRC:?FADI_SRC manquant}${NL}${TW_DF}${NL}      args:${NL}        APP_IMAGE: fadi-preprod-app:\${FADI_COMMIT:?FADI_COMMIT manquant}${NL}${TW_REST}\${PREPROD_FADI_APP_DB_PASSWORD:?PREPROD_FADI_APP_DB_PASSWORD manquant (fadi-preprod init-env)}@db:5432/fadi${NL}${TW_ENV}${NL}    mem_limit: 3g${NL}    cpus: 2${NL}    logging: *logging${NL}${NL}${VOLS}"
WORKER=${WORKER/${TW_NETS}${NL}    mem_limit: 3g/${TW_NETS}}
# Depuis la fusion de la PR #387, compose.yml contient le bloc réel : il est alors contrôlé tel quel (aucune insertion).
grep -q '^  terrain-worker:$' "$PREPROD/compose.yml" && WORKER=$VOLS
B=$(dispo garde-worker); muter "$VOLS" "$WORKER"
attendu 0 "garde : terrain-worker (bloc de compose.yml) admis" "terrain-import borné" -- fp garde
worker_mut() {  # comme terrain_mut, sur une disposition où terrain-worker est présent
  local lib=$1 motif=$2; shift 2
  B=$(dispo "tw-$RANDOM$RANDOM")
  if muter "$VOLS" "$WORKER" "$@"; then attendu nz "garde refuse (terrain-worker) : $lib" "$motif" -- fp garde
  else ko=$((ko + 1)); echo "✗ mutation non appliquée : $lib"; fi
}
# Sonde du terrain-worker : deux états admis (sonde désactivée, ou sonde de vie du battement de la boucle --continu, commande
# exacte) ; toute autre sonde est refusée.
TW_SONDE='      test: ["CMD", "node", "apps/api/dist/terrain-sonde-vie.js"]'
TW_OFF="${HC_OFF}${NL}volumes:"  # bloc du terrain-worker (dernier service, avant volumes:)
TW_HC="    healthcheck:${NL}${TW_SONDE}${NL}      interval: 60s${NL}      timeout: 10s${NL}      start_period: 60s${NL}      retries: 3${NL}"
TW_COMPOSE=$(cat "$PREPROD/compose.yml")
[[ "$TW_COMPOSE" == *"$TW_HC"* || "$TW_COMPOSE" == *"$TW_OFF"* ]] \
  && { ok=$((ok + 1)); echo "✓ compose.yml : terrain-worker, sonde de vie ou sonde désactivée"; } \
  || { ko=$((ko + 1)); echo "✗ compose.yml : terrain-worker sans sonde admise"; }
worker_admis() {  # comme worker_mut, mutation admise par la garde
  local lib=$1; shift
  B=$(dispo "tw-$RANDOM$RANDOM")
  if muter "$VOLS" "$WORKER" "$@"; then attendu 0 "garde admet (terrain-worker) : $lib" -- fp garde
  else ko=$((ko + 1)); echo "✗ mutation non appliquée : $lib"; fi
}
worker_mut "sonde absente (celle de l'image, API sur 3001, s'appliquerait)" "service terrain-worker : sonde de vie attendue" \
  "    logging: *logging${NL}${HC_OFF}${NL}volumes:" "    logging: *logging${NL}${NL}volumes:"
worker_admis "sonde de vie (terrain-sonde-vie.js)" "$TW_OFF" "${TW_HC}${NL}volumes:"
worker_mut "sonde de l'API (localhost:3001/health)" "service terrain-worker : sonde de vie attendue" \
  "$TW_OFF" "    healthcheck:${NL}      test: [\"CMD\", \"curl\", \"-fsS\", \"http://localhost:3001/health\"]${NL}${NL}volumes:"
worker_mut "sonde en forme shell" "service terrain-worker : sonde de vie attendue" \
  "$TW_OFF" "    healthcheck:${NL}      test: [\"CMD-SHELL\", \"node apps/api/dist/terrain-sonde-vie.js || true\"]${NL}${NL}volumes:"
worker_mut "autre script que la sonde de vie" "service terrain-worker : sonde de vie attendue" \
  "$TW_OFF" "    healthcheck:${NL}      test: [\"CMD\", \"node\", \"apps/api/dist/geodata-terrain.js\", \"--etat\"]${NL}${NL}volumes:"
worker_mut "sonde désactivée avec une commande" "service terrain-worker : sonde de vie attendue" \
  "$TW_OFF" "    healthcheck:${NL}      disable: true${NL}${TW_SONDE}${NL}${NL}volumes:"
worker_mut "sortie vers l'extérieur (réseau front)" "service terrain-worker : réseaux ['front', 'internal'] (attendu internal seul)" \
  "$TW_NETS" "    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 3g"
worker_mut "port publié" "service terrain-worker : aucun port publié" \
  "$TW_NETS" "    ports:${NL}      - \"127.0.0.1:3103:3001\"${NL}${TW_NETS}"
worker_mut "montage de l'hôte" "service terrain-worker : volume '/mnt/data' interdit" \
  "      - fadi-preprod-terrain:/data/terrain${NL}${TW_NETS}" "      - fadi-preprod-terrain:/data/terrain${NL}      - /mnt/data:/hote${NL}${TW_NETS}"
worker_mut "volume des sauvegardes" "service terrain-worker : volume 'fadi-preprod-backups' interdit" \
  "      - fadi-preprod-terrain:/data/terrain${NL}${TW_NETS}" "      - fadi-preprod-terrain:/data/terrain${NL}      - fadi-preprod-backups:/b${NL}${TW_NETS}"
worker_mut "rôle superutilisateur" "service terrain-worker : DATABASE_URL doit utiliser le rôle fadi_app" \
  "${TW_REST}\${PREPROD_FADI_APP_DB_PASSWORD:?PREPROD_FADI_APP_DB_PASSWORD manquant (fadi-preprod init-env)}" "${TW_REST%fadi_app:}fadi:\${PREPROD_POSTGRES_PASSWORD}"
worker_mut "SMTP_PASS" "service terrain-worker : SMTP_PASS interdit" \
  "$TW_ENV" "      SMTP_PASS: x${NL}${TW_ENV}"
worker_mut "identifiant de migration" "service terrain-worker : DATABASE_MIGRATION_URL interdit" \
  "$TW_ENV" "      DATABASE_MIGRATION_URL: postgresql://fadi:x@db:5432/fadi${NL}${TW_ENV}"
worker_mut "relancé en boucle" "service terrain-worker : restart 'unless-stopped'" \
  "$TW_REST" "${TW_REST/restart: \"no\"/restart: unless-stopped}"
worker_mut "image de l'application (sans -terrain)" "service terrain-worker : image 'fadi-preprod-app:" \
  "$TW_IMG" "    image: fadi-preprod-app:\${FADI_COMMIT:?FADI_COMMIT manquant}"
worker_mut "Dockerfile étranger" "service terrain-worker : build hors de deploy/preprod/terrain-worker.Dockerfile" \
  "$TW_DF" "      dockerfile: Dockerfile"
worker_mut "image de base étrangère" "service terrain-worker : build hors de deploy/preprod/terrain-worker.Dockerfile" \
  "        APP_IMAGE: fadi-preprod-app:\${FADI_COMMIT:?FADI_COMMIT manquant}${NL}${TW_REST}" "        APP_IMAGE: osgeo/gdal:latest${NL}${TW_REST}"

echo "== Garde : service terrain-distant (fond mondial à la demande, TER-09)"
# Bloc réel de compose.yml (contrôlé tel quel dans la configuration normale), puis configurations dangereuses.
TD_ENT="    entrypoint: [\"node\", \"apps/api/dist/geodata-terrain.js\", \"--distant-serveur\"]"
TD_PORT="      GEODATA_TERRAIN_DISTANT_PORT: \"3002\""
TD_VOL="      - fadi-preprod-terrain:/data/terrain${NL}    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 768m"
TD_IMG="  terrain-distant:${NL}    image: fadi-preprod-app:\${FADI_COMMIT:?FADI_COMMIT manquant}"
TD_REST="    profiles: [\"terrain\"]${NL}    restart: \"no\"${NL}${TD_ENT}"
TD_CACHE="      GEODATA_TERRAIN_CACHE_QUOTA_GO: \${PREPROD_GEODATA_TERRAIN_CACHE_QUOTA_GO:-10}"
TD_APP="      GEODATA_TERRAIN_DISTANT_URL: http://fadi-preprod-terrain-distant:3002"
grep -q '^  terrain-distant:$' "$PREPROD/compose.yml" \
  && { ok=$((ok + 1)); echo "✓ compose.yml déclare terrain-distant (profil terrain)"; } || { ko=$((ko + 1)); echo "✗ terrain-distant absent de compose.yml"; }
B=$(dispo garde-distant)
attendu 0 "garde : terrain-distant (bloc de compose.yml) admis" "terrain-distant borné" -- fp garde
distant_mut() {  # distant_mut <libellé> <motif de refus> <motif> <remplacement> [<motif> <remplacement>…]
  local lib=$1 motif=$2; shift 2
  B=$(dispo "td-$RANDOM$RANDOM")
  if muter "$@"; then attendu nz "garde refuse (terrain-distant) : $lib" "$motif" -- fp garde
  else ko=$((ko + 1)); echo "✗ mutation non appliquée : $lib"; fi
}
B=$(dispo td-sans-copie)
if muter "$TD_PORT" "$TD_PORT${NL}      GEODATA_TERRAIN_DISTANT_SANS_COPIE: gedtm30-v1-2-mondial"; then attendu 0 "garde : lecture sans copie d'une fiche distante admise" "terrain-distant borné" -- fp garde
else ko=$((ko + 1)); echo "✗ mutation non appliquée : lecture sans copie"; fi
distant_mut "montage de l'hôte" "service terrain-distant : volume '/mnt/data' interdit (fadi-preprod-terrain seul)" \
  "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}      - /mnt/data:/hote${NL}    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 768m"
distant_mut "volume des sauvegardes" "service terrain-distant : volume 'fadi-preprod-backups' interdit" \
  "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}      - fadi-preprod-backups:/b${NL}    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 768m"
distant_mut "volume terrain en lecture seule" "service terrain-distant : fadi-preprod-terrain en écriture exigé" \
  "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain:ro${NL}    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 768m"
distant_mut "port publié (même local)" "service terrain-distant : aucun port publié" \
  "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}    ports:${NL}      - \"127.0.0.1:3102:3002\"${NL}    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 768m"
distant_mut "réseau supplémentaire" "service terrain-distant : réseaux ['autre', 'front', 'internal'] (attendu front et internal seuls)" \
  "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}    networks:${NL}      - internal${NL}      - front${NL}      - autre${NL}    mem_limit: 768m" \
  "$NETS" "networks:${NL}  autre:${NL}    name: fadi-preprod-autre${NL}  internal:"
distant_mut "réseau de l'hôte" "service terrain-distant : network_mode interdit" \
  "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}    network_mode: host${NL}    mem_limit: 768m"
distant_mut "accès à la base" "service terrain-distant : variable DATABASE_URL interdite" \
  "$TD_PORT" "${TD_PORT}${NL}      DATABASE_URL: postgresql://fadi_app:x@db:5432/fadi"
distant_mut "SMTP_PASS" "service terrain-distant : variable SMTP_PASS interdite" \
  "$TD_PORT" "${TD_PORT}${NL}      SMTP_PASS: x"
distant_mut "secret quelconque" "service terrain-distant : variable ARCHIVE_SIGNING_KEY interdite" \
  "$TD_PORT" "${TD_PORT}${NL}      ARCHIVE_SIGNING_KEY: x"
distant_mut "relancé en boucle" "service terrain-distant : restart 'unless-stopped' (attendu \"no\")" \
  "$TD_REST" "${TD_REST/restart: \"no\"/restart: unless-stopped}"
distant_mut "point d'entrée détourné" "service terrain-distant : point d'entrée" \
  "$TD_ENT" "    entrypoint: [\"node\", \"apps/api/dist/geodata-terrain.js\", \"--telecharger\"]"
distant_mut "commande ajoutée" "service terrain-distant : command interdite" \
  "$TD_ENT" "${TD_ENT}${NL}    command: [\"--etat\"]"
distant_mut "image de la recette" "service terrain-distant : image 'fadi-preprod-recette:" \
  "$TD_IMG" "  terrain-distant:${NL}    image: fadi-preprod-recette:\${FADI_COMMIT:?FADI_COMMIT manquant}"
distant_mut "image d'un autre commit" "service terrain-distant : image 'fadi-preprod-app:0123456789ab'" \
  "$TD_IMG" "  terrain-distant:${NL}    image: fadi-preprod-app:0123456789ab"
distant_mut "cache plus grand que le volume terrain" "service terrain-distant : quota du cache 40.0 Go hors du quota du volume terrain" \
  "$TD_CACHE" "      GEODATA_TERRAIN_CACHE_QUOTA_GO: \"40\""
TD_HC="      test: [\"CMD\", \"node\", \"-e\", \"fetch('http://127.0.0.1:' + process.env.GEODATA_TERRAIN_DISTANT_PORT + '/sante')"
distant_mut "sonde de l'image (API sur 3001)" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "$TD_HC" "      test: [\"CMD\", \"node\", \"-e\", \"fetch('http://localhost:3001/health')"
distant_mut "sonde désactivée" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "    healthcheck:${NL}$TD_HC" "    healthcheck:${NL}      disable: true${NL}$TD_HC"
TD_HC_BLOC="    healthcheck:${NL}${TD_HC}.then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))\"]${NL}      interval: 30s${NL}      timeout: 5s${NL}      start_period: 20s${NL}      retries: 3${NL}"
distant_mut "sonde absente (celle de l'image s'appliquerait)" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "$TD_HC_BLOC" ""
distant_mut "port littéral différent du port d'écoute" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "$TD_HC" "      test: [\"CMD\", \"node\", \"-e\", \"fetch('http://127.0.0.1:3003/sante')"
distant_mut "port lu dans une autre variable" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "process.env.GEODATA_TERRAIN_DISTANT_PORT + '/sante'" "process.env.NODE_ENV + '/sante'"
distant_mut "autre chemin que /sante" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "+ '/sante')" "+ '/health')"
distant_mut "port d'écoute suivi d'un chiffre (30020)" "service terrain-distant : sonde de santé attendue sur GET /sante" \
  "+ '/sante')" "+ '0/sante')"
B=$(dispo "td-litteral"); muter "$TD_HC" "      test: [\"CMD\", \"node\", \"-e\", \"fetch('http://127.0.0.1:3002/sante')"
attendu 0 "garde : sonde au port d'écoute écrit en littéral (3002) admise" "terrain-distant borné" -- fp garde
distant_mut "API pointée vers un autre hôte" "service app : GEODATA_TERRAIN_DISTANT_URL 'http://exemple.test:3002'" \
  "$TD_APP" "      GEODATA_TERRAIN_DISTANT_URL: http://exemple.test:3002"

echo "== Propagation des échecs"
B=$(dispo codes)
attendu 0  "build réussi" -- fp build
SHA_CODES=$(git -C "$B/src" rev-parse HEAD); : > "$T/trace-build"
attendu 0  "build avec version de l'image" -- fpe MOCK_TRACE="$T/trace-build" build
grep ' build app$' "$T/trace-build" | grep -Eq "FADI_BUILD_COMMIT=$SHA_CODES FADI_BUILD_DATE=[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z " \
  && { ok=$((ok + 1)); echo "✓ build : commit complet et date UTC fournis à l'image (GET /version)"; } \
  || { ko=$((ko + 1)); echo "✗ arguments de version absents : $(grep ' build ' "$T/trace-build")"; }
# La recette reprend les builds de l'image applicative : construite après elle, jamais en parallèle.
grep -n ' build ' "$T/trace-build" | sed -E 's/^([0-9]+):.* build (.*)$/\1 \2/' | tr '\n' ';' | grep -Eq '^[0-9]+ app;[0-9]+ recette;$' \
  && { ok=$((ok + 1)); echo "✓ build : app d'abord, puis la recette (builds copiés de l'image applicative)"; } \
  || { ko=$((ko + 1)); echo "✗ ordre des constructions : $(grep ' build ' "$T/trace-build")"; }
# Slice fadi-build.slice installée : l'image applicative passe par buildx, plafonnée par --cgroup-parent, avec les
# contexte, Dockerfile, étiquette et arguments du service app de compose.yml ; la recette suit, toujours par compose.
mkdir -p "$T/unites"; cp "$ICI/../systemd/fadi-build.slice" "$T/unites/"; : > "$T/trace-slice"
attendu 0  "build plafonné par la slice" -- fpe FADI_PREPROD_UNITES="$T/unites" MOCK_TRACE="$T/trace-slice" build
grep -Eq "^FADI_BUILD_COMMIT=$SHA_CODES FADI_BUILD_DATE=[0-9TZ:-]{20} buildx build --load --progress plain --cgroup-parent fadi-build\.slice -t fadi-preprod-app:${SHA_CODES:0:12} -f $B/src/Dockerfile --build-arg FADI_COMMIT=$SHA_CODES --build-arg FADI_BUILD_DATE=[0-9TZ:-]{20} $B/src\$" "$T/trace-slice" \
  && ! grep -q ' build app$' "$T/trace-slice" && grep -q ' build recette$' "$T/trace-slice" \
  && { ok=$((ok + 1)); echo "✓ build : slice installée, image applicative par buildx --cgroup-parent fadi-build.slice, recette par compose"; } \
  || { ko=$((ko + 1)); echo "✗ build plafonné : $(grep -E 'build' "$T/trace-slice")"; }
attendu nz "build plafonné en échec : propagé" -- fpe FADI_PREPROD_UNITES="$T/unites" MOCK_FAIL=build build
FADI_SRC=$B/src FADI_COMMIT=0123456789ab PREPROD_POSTGRES_PASSWORD=x PREPROD_ARCHIVE_SIGNING_KEY=x PREPROD_FADI_APP_DB_PASSWORD=x \
  docker compose -f "$B/src/deploy/preprod/compose.yml" --profile recette config --format json 2>/dev/null \
  | python3 -I -c 'import json, sys; b = json.load(sys.stdin)["services"]["recette"]["build"]; sys.exit(0 if b["args"] == {"APP_IMAGE": "fadi-preprod-app:0123456789ab"} and not b.get("additional_contexts") else 1)' \
  && { ok=$((ok + 1)); echo "✓ compose : la recette part de l'image applicative du même commit (APP_IMAGE), sans additional_contexts"; } \
  || { ko=$((ko + 1)); echo "✗ compose : APP_IMAGE de la recette absent ou faux"; }
FADI_SRC=$B/src FADI_COMMIT=x FADI_BUILD_COMMIT=$SHA_CODES FADI_BUILD_DATE=2026-10-20T00:00:00Z PREPROD_POSTGRES_PASSWORD=x PREPROD_ARCHIVE_SIGNING_KEY=x PREPROD_FADI_APP_DB_PASSWORD=x \
  docker compose -f "$B/src/deploy/preprod/compose.yml" config --format json 2>/dev/null \
  | python3 -I -c 'import json, sys; a = json.load(sys.stdin)["services"]["app"]["build"]["args"]; sys.exit(0 if a == {"FADI_COMMIT": sys.argv[1], "FADI_BUILD_DATE": "2026-10-20T00:00:00Z"} else 1)' "$SHA_CODES" \
  && { ok=$((ok + 1)); echo "✓ compose : arguments FADI_COMMIT / FADI_BUILD_DATE transmis au Dockerfile"; } \
  || { ko=$((ko + 1)); echo "✗ compose : arguments de build de l'image absents ou faux"; }
attendu nz "build en échec → code non nul" "échec simulé (build)" -- fpe MOCK_FAIL=build build

echo "== Nettoyage des images"
C12=$(git -C "$B/src" rev-parse HEAD | cut -c1-12)
PREC=1111111111111111111111111111111111111111
: > "$T/trace-net"
attendu 0 "nettoyer : anciens commits supprimés" "nettoyage : 6 image(s) supprimée(s)" -- \
  fpe "MOCK_IMAGES=$C12 $C12-terrain 111111111111 111111111111-terrain 222222222222 222222222222-terrain 333333333333 latest" MOCK_TRACE="$T/trace-net" nettoyer $PREC
python3 -I - "$T/trace-net" "$C12" <<'PY' && { ok=$((ok + 1)); echo "✓ nettoyer : commit approuvé et retour arrière gardés, dépôts fadi-preprod seuls, étiquette non-commit ignorée"; } || { ko=$((ko + 1)); echo "✗ nettoyer : suppressions inattendues"; cat "$T/trace-net"; }
import sys
rm = sorted(l.split()[-1] for l in open(sys.argv[1]) if " image rm " in l)
att = sorted(f"{d}:{t}" for d in ("fadi-preprod-app", "fadi-preprod-recette") for t in ("222222222222", "222222222222-terrain", "333333333333"))
sys.exit(0 if rm == att else 1)
PY
grep -qE ' builder prune -f --max-used-space 3gb$' "$T/trace-net" && ! grep -qE ' (image|system|volume|container) prune' "$T/trace-net" \
  && { ok=$((ok + 1)); echo "✓ nettoyer : cache de construction borné à 3gb, ni image ni conteneur purgé en masse"; } \
  || { ko=$((ko + 1)); echo "✗ nettoyer : cache de construction non borné ou purge trop large"; cat "$T/trace-net"; }
: > "$T/trace-net2"
attendu 0 "nettoyer : ancien buildx → --keep-storage" "cache de construction borné à 3gb" -- \
  fpe MOCK_FAIL=prune-nouveau MOCK_TRACE="$T/trace-net2" nettoyer
grep -qE ' builder prune -f --keep-storage 3gb$' "$T/trace-net2" \
  && { ok=$((ok + 1)); echo "✓ nettoyer : repli --keep-storage tracé"; } || { ko=$((ko + 1)); echo "✗ nettoyer : repli --keep-storage absent"; }
attendu 0 "nettoyer : cache non borné sans échec du nettoyage" "cache de construction non borné" -- fpe MOCK_FAIL=prune nettoyer
attendu 0 "nettoyer : place libre journalisée" "place libre après nettoyage" -- fp nettoyer
attendu 0 "build : place libre journalisée avant construction" "Mo (seuil 2048 Mo)" -- fp build
attendu 0 "place : suffisante, code 0" "place libre : " -- fp place
# Codes de `place` lus par fadi-preprod-auto : 2 sous le seuil, 1 illisible ; aucune action Docker hors info.
for c in "2 sous-le-seuil FADI_PREPROD_PLACE_MIN_MO=999999999" "1 illisible MOCK_FAIL=info FADI_PREPROD_RACINE_DOCKER=/inexistant"; do
  set -- $c; : > "$T/trace-pl"
  fpe "$3" ${4:+"$4"} MOCK_TRACE="$T/trace-pl" place > /dev/null 2>&1; rc=$?
  if [ "$rc" = "$1" ] && ! grep -qE ' (image|builder|compose|buildx|run) ' "$T/trace-pl"; then ok=$((ok + 1)); echo "✓ place : $2, code $1, aucune action"
  else ko=$((ko + 1)); echo "✗ place : $2 (code $rc, attendu $1)"; cat "$T/trace-pl"; fi
done
attendu 0 "place : repli sur le répertoire déclaré journalisé" "place mesurée sur /tmp" -- fpe MOCK_FAIL=info FADI_PREPROD_RACINE_DOCKER=/tmp place
attendu nz "nettoyer : liste d'images illisible → erreur, jamais « 0 supprimée »" "liste des images fadi-preprod-app illisible" -- \
  fpe MOCK_FAIL=image-ls nettoyer $PREC
attendu 0 "nettoyer : place illisible après nettoyage écrite « illisible »" "place libre après nettoyage : illisible" -- \
  fpe MOCK_FAIL=info FADI_PREPROD_RACINE_DOCKER=/inexistant nettoyer
attendu nz "build : refusé sous le seuil de place libre" "place disque insuffisante" -- \
  fpe FADI_PREPROD_PLACE_MIN_MO=999999999 MOCK_TRACE="$T/trace-place" build
! grep -qE 'buildx build| compose .* build' "$T/trace-place" 2>/dev/null \
  && { ok=$((ok + 1)); echo "✓ build refusé : aucune construction lancée (version en ligne intacte)"; } \
  || { ko=$((ko + 1)); echo "✗ build refusé : une construction a quand même démarré"; cat "$T/trace-place"; }
attendu nz "build : place illisible → refus motivé" "place libre illisible" -- fpe MOCK_FAIL=info FADI_PREPROD_RACINE_DOCKER=/inexistant build
attendu nz "nettoyer : sha à garder invalide refusé" "sha complet" -- fp nettoyer 1234
attendu 0 "nettoyer : image en usage conservée sans échec" "conservée (en usage ?)" -- fpe "MOCK_IMAGES=222222222222" MOCK_FAIL=image-rm nettoyer
attendu 0  "check réussi" -- fp check
attendu nz "check en échec → code non nul, journal nommé" "journal : check.log" -- fpe MOCK_FAIL=run-check check
attendu 0  "backup réussi" -- fp backup
attendu nz "backup en échec → code non nul" "échec simulé (backup)" -- fpe MOCK_FAIL=run-backup backup
attendu 0  "restore-check réussi" -- fp restore-check
attendu nz "restore-check en échec → code non nul" "échec simulé (restore)" -- fpe MOCK_FAIL=run-restore restore-check
attendu 0  "terrain-backup réussi" -- fp terrain-backup
attendu nz "terrain-backup en échec → code non nul" "échec simulé (terrain-copie)" -- fpe MOCK_FAIL=run-terrain-copie terrain-backup
attendu 0  "terrain-restore-check réussi" -- fp terrain-restore-check
attendu nz "terrain-restore-check en échec → code non nul" "échec simulé (terrain-relecture)" -- fpe MOCK_FAIL=run-terrain-relecture terrain-restore-check
attendu 0  "terrain-vieux réussi" -- fp terrain-vieux
attendu 0  "migrate réussi (service migrate, puis app en fadi_app)" "fadi_app peut créer : false" -- fp migrate
attendu nz "migrate sans « Migration terminée » → code non nul" "Migration terminée" -- fpe 'MOCK_MIGRATE_LOG=Schema applied (init.sql).' migrate
attendu nz "migrate sans « Schema applied » → code non nul" "Schema applied" -- fpe 'MOCK_MIGRATE_LOG=Migration terminée (MIGRATE_ONLY) : arrêt sans écouter.' migrate
attendu nz "migration réussie mais fadi_app peut créer dans public → code non nul" "fadi_app peut créer dans public" -- fpe MOCK_FADI_APP_CREATE=true migrate
: > "$T/trace-ko"
attendu nz "service migrate en échec : supprimé, application non redémarrée" "application non redémarrée" -- fpe MOCK_FAIL=run-migrate MOCK_TRACE="$T/trace-ko" migrate
tail -1 "$T/trace-ko" | grep -q ' rm -f -s migrate$' && ! grep -q 'force-recreate app' "$T/trace-ko" \
  && { ok=$((ok + 1)); echo "✓ échec de la migration : dernier appel Docker = suppression du service migrate, app jamais recréée"; } \
  || { ko=$((ko + 1)); echo "✗ rétablissement absent :"; tail -3 "$T/trace-ko" | sed 's/^/    /'; }
: > "$T/trace-ok"
attendu 0 "migrate réussi : ordre migrate puis app" -- fpe MOCK_TRACE="$T/trace-ok" migrate
python3 -I - "$T/trace-ok" <<'PY' && { ok=$((ok + 1)); echo "✓ migration réussie : run migrate avant app, app sans dépendances, aucun rétablissement"; } || { ko=$((ko + 1)); echo "✗ ordre migrate / app"; cat "$T/trace-ok" | sed 's/^/    /'; }
import sys
l = open(sys.argv[1]).read().splitlines()
i = next(i for i, x in enumerate(l) if x.endswith("run --rm --no-deps -T migrate"))
j = next(j for j, x in enumerate(l) if x.endswith("up -d --no-deps --force-recreate app"))
sys.exit(0 if i < j and not any(x.endswith("rm -f -s migrate") for x in l) else 1)
PY
attendu nz "up en échec → code non nul" -- fpe MOCK_FAIL=up up
attendu 0  "e2e réussi (2 scénarios)" "2 réussi(s)" -- fp e2e accueils-design studio-domaines
attendu nz "e2e avec un scénario en échec → code non nul" "échecs : studio-domaines" -- fpe MOCK_FAIL=e2e-studio-domaines e2e accueils-design studio-domaines
attendu 0  "e2e sans argument : liste lue dans le ci.yml approuvé" "e2e : $(liste_e2e | wc -w) réussi(s)" -- fp e2e
attendu nz "e2e : scénario inconnu refusé" "scénario inconnu" -- fp e2e inexistant
attendu nz "e2e : nom de scénario invalide refusé" "scénario invalide" -- fp e2e '../x'
# Préfixe NODE_OPTIONS de la CI (recettes qui chargent un module TypeScript par tsx) : gardé tel quel en préproduction.
: > "$T/trace-e2e"
attendu 0 "e2e sans argument, appels tracés" "e2e : $(liste_e2e | wc -w) réussi(s)" -- fpe MOCK_TRACE="$T/trace-e2e" e2e
python3 -I - "$REPO/.github/workflows/ci.yml" "$T/trace-e2e" "$(liste_e2e)" <<'PY' && { ok=$((ok + 1)); echo "✓ e2e : chaque recette lancée avec NODE_OPTIONS dans ci.yml le garde en préproduction, les autres sans"; } || { ko=$((ko + 1)); echo "✗ e2e : préfixe NODE_OPTIONS de la CI perdu ou ajouté"; }
import re, sys
ci = open(sys.argv[1]).read(); trace = open(sys.argv[2]).read(); lst = sys.argv[3].split()
avec = {m.group(2) for m in re.finditer(r'^\s+((?:[A-Z_]+=\S+ )*)node apps/web/e2e/([a-z0-9-]+)\.mjs', ci, re.M) if "NODE_OPTIONS=--import=tsx " in m.group(1)}
avec &= set(lst)
erreurs = []
for s in lst:
    lance = f"node apps/web/e2e/{s}.mjs"
    if lance not in trace: erreurs.append(f"{s} : jamais lancée")
    elif (f"NODE_OPTIONS=--import=tsx {lance}" in trace) != (s in avec): erreurs.append(f"{s} : préfixe {'perdu' if s in avec else 'ajouté'}")
print(f"   {len(avec)} recette(s) avec tsx : {' '.join(sorted(avec))}")
for e in erreurs: print("   ", e)
sys.exit(0 if avec and not erreurs else 1)
PY
prefixe() { ( die() { echo "$*" >&2; exit 1; }; SRC=$1; eval "$(sed -n '/^prefixe_node() {/,/^}/p' "$SCRIPT")"; prefixe_node "$2" ); }
mkdir -p "$T/ci-autre/.github/workflows"
printf '      - run: |\n          OUT=x NODE_OPTIONS=--require=./y.js node apps/web/e2e/essai.mjs\n' > "$T/ci-autre/.github/workflows/ci.yml"
sortie=$(prefixe "$T/ci-autre" essai 2>&1) && { ko=$((ko + 1)); echo "✗ NODE_OPTIONS hors liste accepté : $sortie"; } \
  || { case "$sortie" in *"NODE_OPTIONS non admis"*) ok=$((ok + 1)); echo "✓ NODE_OPTIONS autre que --import=tsx dans ci.yml : recette refusée";; *) ko=$((ko + 1)); echo "✗ refus sans motif : $sortie";; esac; }

echo "== Contrôles HTTP (smoke)"
attendu 0  "smoke conforme" "✓ smoke" -- fp smoke
attendu nz "smoke : /health en 503" "/health : code 503" -- fpe MOCK_HEALTH_CODE=503 smoke
attendu nz "smoke : base indisponible" '"db":"ok"' -- fpe 'MOCK_HEALTH_BODY={"status":"degraded","db":"unavailable"}' smoke
attendu nz "smoke : application absente de /accueil" '<div id="root"' -- fpe 'MOCK_ACCUEIL_BODY=<html></html>' smoke
attendu nz "smoke : /projects sans authentification en 200" "code 200 au lieu de 401" -- fpe MOCK_PROJECTS_CODE=200 smoke
attendu nz "smoke : en-tête nosniff absent" "x-content-type-options" -- fpe MOCK_NO_NOSNIFF=1 smoke
attendu nz "smoke : en-tête X-Powered-By présent" "x-powered-by" -- fpe MOCK_POWERED=1 smoke
attendu nz "smoke : application injoignable" "code 000" -- fpe MOCK_DOWN=1 smoke

echo "== Extraction des rapports et droits des résultats"
mk_tar() {  # $1 = fichier, $2 = cas
  python3 -I - "$1" "$2" <<'PY'
import io, sys, tarfile
dest, cas = sys.argv[1:3]
with tarfile.open(dest, "w") as tf:
    def fichier(nom, data=b"x"):
        ti = tarfile.TarInfo(nom); ti.size = len(data); tf.addfile(ti, io.BytesIO(data))
    if cas == "bon": fichier("./parcours-scenario/rapport.txt", b"ok"); fichier("./a/b/capture.png", b"png")
    elif cas == "lien":
        ti = tarfile.TarInfo("./piege"); ti.type = tarfile.SYMTYPE; ti.linkname = "/etc"; tf.addfile(ti)
        fichier("./piege/passwd", b"pwned")
    elif cas == "dur":
        ti = tarfile.TarInfo("./dur"); ti.type = tarfile.LNKTYPE; ti.linkname = "/etc/passwd"; tf.addfile(ti)
    elif cas == "absolu": fichier("/tmp/fadi-preprod-test-absolu")
    elif cas == "remonte": fichier("./../../../evade")
    elif cas == "doublon": fichier("./x"); fichier("./x")
PY
}
for cas in lien dur absolu remonte doublon; do
  mk_tar "$T/$cas.tar" "$cas"
  attendu nz "extraction refusée : $cas" "extraction des rapports refusée" -- fpe "MOCK_TAR=$T/$cas.tar" e2e accueils-design
done
[ ! -e /tmp/fadi-preprod-test-absolu ] && [ ! -e "$T/evade" ] && [ ! -e "$B/evade" ] && [ ! -e "$B/out/evade" ] \
  && { ok=$((ok + 1)); echo "✓ aucune écriture hors du dossier de l'exécution"; } \
  || { ko=$((ko + 1)); echo "✗ écriture hors du dossier de l'exécution"; }
mk_tar "$T/bon.tar" bon
attendu 0 "extraction de rapports ordinaires" "rapports extraits : 2" -- fpe "MOCK_TAR=$T/bon.tar" e2e accueils-design
larges=$(find "$B/out" \( -type d -perm /077 \) -o \( -type f -perm /177 \) | head -5)
[ -z "$larges" ] && { ok=$((ok + 1)); echo "✓ résultats en 0700 / 0600 seulement"; } \
  || { ko=$((ko + 1)); echo "✗ droits trop larges :"; echo "$larges"; }
grep -nE '0?777|a\+[rwx]|o\+[rwx]|go\+' "$SCRIPT" "$PREPROD"/*.yml "$PREPROD"/recette.Dockerfile > "$T/larges" \
  && { ko=$((ko + 1)); echo "✗ droits globaux dans les fichiers :"; cat "$T/larges"; } \
  || { ok=$((ok + 1)); echo "✓ aucun 0777 ni droit global dans les fichiers de la préproduction"; }
# Exécution la plus récente par date de modification (deux exécutions dans la même seconde se classent par PID, pas par ordre).
RUNID=$(ls -t "$B/out" | grep -- '-e2e$' | head -1)
attendu 0  "show : liste des fichiers d'une exécution" "rapport.txt" -- fp show "$RUNID"
attendu 0  "show : lecture d'un rapport" "ok" -- fp show "$RUNID" out/parcours-scenario/rapport.txt
attendu nz "show : remontée de dossier refusée" "fichier invalide" -- fp show "$RUNID" ../../env/.env.preprod
attendu nz "show : exécution invalide refusée" "exécution invalide" -- fp show ../env
ln -s "$B/env/.env.preprod" "$B/out/$RUNID/lien"
attendu nz "show : lien symbolique refusé" "chemin refusé" -- fp show "$RUNID" lien
printf '{"commit":"%s","resultat":"succes"}\n' "$(git -C "$B/src" rev-parse HEAD)" > "$B/etat.json"
attendu 0  "status : état du déploiement automatique affiché" '"resultat":"succes"' -- fp status
attendu 0  "show : état du déploiement automatique affiché" '"resultat":"succes"' -- fp show
# Verrou (27.11.2026) : un chevauchement bref attend au lieu d'échouer ; aucun processus ne garde le verrou après sync.
( flock "$B/.verrou" sleep 3 ) & sleep 0.5
attendu 0  "verrou tenu 3 s : la commande attend puis passe" '"resultat":"succes"' -- fp status
wait
grep -q 'flock -w 120 9' "$SCRIPT" && grep -q 'maintenance.auto=false' "$SCRIPT" && grep -q '9>&-' "$SCRIPT" \
  && { ok=$((ok + 1)); echo "✓ sync : git sans maintenance détachée ni descripteur du verrou"; } \
  || { ko=$((ko + 1)); echo "✗ sync : git peut garder le verrou après sync"; }

echo "== Terrain haute résolution (fadi-preprod terrain, TER-02)"
B=$(dispo terrain); : > "$T/trace-terrain"
attendu 0 "opérateur : terrain --etat (lecture)" "terrain-import ok" -- fpe MOCK_TRACE="$T/trace-terrain" terrain --etat
python3 -I - "$T/trace-terrain" <<'PY' && { ok=$((ok + 1)); echo "✓ terrain --etat : garde (profil terrain), puis run --rm --no-deps -T terrain-import avec le fichier d'environnement, entrée /dev/null"; } || { ko=$((ko + 1)); echo "✗ terrain --etat : appels"; sed 's/^/    /' "$T/trace-terrain"; }
import sys
l = open(sys.argv[1]).read().splitlines()
g = next(i for i, x in enumerate(l) if "--profile terrain config" in x)
r = next(i for i, x in enumerate(l) if x.endswith("--profile terrain run --rm --no-deps -T terrain-import --etat"))
s = l[r + 1] if r + 1 < len(l) else ""
sys.exit(0 if g < r and "--env-file" in l[r] and "/src/deploy/preprod/compose.yml" in l[r] and s == "stdin=/dev/null" else 1)
PY
for a in --telecharger --importer --lever; do
  attendu nz "opérateur : terrain $a refusé" "« terrain $a » est réservée à l'administrateur" -- fp terrain $a lucerne-dtm2024-mnt-1150337
done
attendu nz "terrain sans action" "terrain --etat |" -- fp terrain
attendu nz "terrain : action inconnue" "terrain --etat |" -- fpa terrain --sql x
: > "$T/trace-terrain-a"
attendu 0 "administrateur : terrain --telecharger d'une fiche livrée" "terrain-import ok" -- fpa MOCK_TRACE="$T/trace-terrain-a" terrain --telecharger gedtm30-v1-2-benslimane
grep -q -- '-T terrain-import --telecharger gedtm30-v1-2-benslimane$' "$T/trace-terrain-a" \
  && { ok=$((ok + 1)); echo "✓ terrain --telecharger : fiche transmise seule"; } || { ko=$((ko + 1)); echo "✗ terrain --telecharger : $(grep terrain-import "$T/trace-terrain-a")"; }
attendu 0 "administrateur : terrain --importer --par" "terrain-import ok" -- fpa terrain --importer lucerne-dtm2024-mnt-1150337 --par gestion@example.test
attendu nz "terrain : adresse au lieu d'une fiche" "fiche invalide" -- fpa terrain --telecharger https://exemple.test/a.tif
attendu nz "terrain : chemin au lieu d'une fiche" "fiche invalide" -- fpa terrain --importer ../../etc/passwd --par gestion@example.test
attendu nz "terrain : fiche hors de la liste fermée" "fiche inconnue" -- fpa terrain --telecharger fiche-inventee
attendu nz "terrain --importer sans --par" "--par <courriel> requis" -- fpa terrain --importer lucerne-dtm2024-mnt-1150337
attendu nz "terrain : courriel invalide" "courriel invalide" -- fpa terrain --importer lucerne-dtm2024-mnt-1150337 --par 'x;rm'
attendu nz "terrain : option inconnue (--url)" "option refusée pour terrain --telecharger : --url" -- fpa terrain --telecharger lucerne-dtm2024-mnt-1150337 --url https://exemple.test
attendu nz "terrain : option répétée" "option répétée : --par" -- fpa terrain --importer lucerne-dtm2024-mnt-1150337 --par a@example.test --par b@example.test
attendu nz "terrain --etat avec argument" "option refusée pour terrain --etat" -- fp terrain --etat x
V=gdtv_01234567-89ab-cdef-0123-456789abcdef; : > "$T/trace-lever"
attendu 0 "administrateur : terrain --lever consigné" "terrain-import ok" -- fpa MOCK_TRACE="$T/trace-lever" terrain --lever $V --par resp@example.test --motif "Réponse écrite du producteur" --reference-libelle "LN02" --reference-source "Courriel du 3.11.2026" --reference-code EPSG:5728
grep -qF -- "-T terrain-import --lever $V --par resp@example.test --motif Réponse écrite du producteur --reference-libelle LN02 --reference-source Courriel du 3.11.2026 --reference-code EPSG:5728" "$T/trace-lever" \
  && { ok=$((ok + 1)); echo "✓ terrain --lever : arguments transmis tels quels"; } || { ko=$((ko + 1)); echo "✗ terrain --lever : $(grep terrain-import "$T/trace-lever")"; }
attendu nz "terrain --lever : identifiant invalide" "identifiant de version invalide" -- fpa terrain --lever 'x; drop' --par resp@example.test --motif m
attendu nz "terrain --lever sans --motif" "--motif" -- fpa terrain --lever $V --par resp@example.test
attendu nz "terrain --lever : motif pris pour une option" "texte invalide pour --motif" -- fpa terrain --lever $V --par resp@example.test --motif --telecharger
attendu nz "terrain --lever : code de référence invalide" "code de référence invalide" -- fpa terrain --lever $V --par resp@example.test --motif m --reference-code 'EPSG:1;x'
B=$(dispo terrain-sans-worker); muter "$VOLS" "$WORKER" "$TW_REST" "    profiles: [\"autre\"]${TW_REST#    profiles: \[\"terrain\"\]}"
attendu nz "terrain worker : service absent du commit approuvé → refus" "service terrain-worker absent" -- fpa terrain worker --essai-gdal
attendu nz "opérateur : terrain worker refusé" "« terrain worker » est réservée à l'administrateur" -- fp terrain worker --essai-gdal
attendu nz "terrain worker : action inconnue" "terrain worker --essai-gdal |" -- fpa terrain worker --sql
B=$(dispo terrain-worker); muter "$VOLS" "$WORKER"; : > "$T/trace-worker"
attendu 0 "administrateur : terrain worker --essai-gdal" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-worker" terrain worker --essai-gdal
attendu 0 "administrateur : terrain worker --traiter <version> --par" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-worker" terrain worker --traiter $V --par gestion@example.test
attendu 0 "administrateur : terrain worker --traiter (toutes les versions prêtes)" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-worker" terrain worker --traiter
attendu 0 "administrateur : terrain worker --decider" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-worker" terrain worker --decider $V --decision accepte --motif "Rapport qualité relu" --par resp@example.test
python3 -I - "$T/trace-worker" "$V" <<'PY' && { ok=$((ok + 1)); echo "✓ terrain worker : run --rm --no-deps -T terrain-worker, arguments fermés, entrée /dev/null"; } || { ko=$((ko + 1)); echo "✗ terrain worker : appels"; sed 's/^/    /' "$T/trace-worker"; }
import sys
l = open(sys.argv[1]).read().splitlines(); v = sys.argv[2]
r = [x.split("-T terrain-worker ", 1)[1] for x in l if "--profile terrain run --rm --no-deps -T terrain-worker " in x]
s = [x for x in l if x.startswith("stdin=")]
sys.exit(0 if r == ["--essai-gdal", f"--traiter {v} --par gestion@example.test", "--traiter", f"--decider {v} --decision accepte --motif Rapport qualité relu --par resp@example.test"] and s == ["stdin=/dev/null"] * 4 else 1)
PY
attendu nz "terrain worker --traiter : identifiant invalide" "identifiant de version invalide" -- fpa terrain worker --traiter ../x
attendu nz "terrain worker --essai-gdal : argument refusé" "option refusée pour terrain --essai-gdal" -- fpa terrain worker --essai-gdal --par a@example.test
attendu nz "terrain worker --traiter : option inconnue" "option refusée pour terrain --traiter : --url" -- fpa terrain worker --traiter --url https://exemple.test
attendu nz "terrain worker --decider : décision inconnue" "décision invalide" -- fpa terrain worker --decider $V --decision publie --motif m --par resp@example.test
attendu nz "terrain worker --decider sans --motif" "--decision, --motif" -- fpa terrain worker --decider $V --decision accepte --par resp@example.test
# --controler : points de contrôle seulement depuis $BASE/controles/<nom>.csv, transmis sur l'entrée standard.
attendu nz "terrain worker --controler : chemin au lieu d'un nom" "points de contrôle invalides" -- fpa terrain worker --controler $V --points /etc/passwd --methode m --par g@example.test
attendu nz "terrain worker --controler : dossier controles absent" "controles absent" -- fpa terrain worker --controler $V --points releve-gnss --methode m --par g@example.test
mkdir -m 0700 "$B/controles"; printf 'id;x;y;z;classe;incertitude\np1;1;2;3;sol-nu;0.02\n' > "$B/controles/releve-gnss.csv"; chmod 0600 "$B/controles/releve-gnss.csv"
attendu nz "terrain worker --controler : fichier inconnu" "points de contrôle inconnus" -- fpa terrain worker --controler $V --points autre-releve --methode m --par g@example.test
: > "$T/trace-ctl"
attendu 0 "administrateur : terrain worker --controler (CSV de controles/ sur l'entrée standard)" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-ctl" terrain worker --controler $V --points releve-gnss --methode "GNSS RTK, points indépendants" --par g@example.test --cible-rmsez 0.10 --cible-p95 0.20 --cible-classe sol-nu
grep -qF -- "-T terrain-worker --controler $V --points /dev/stdin --methode GNSS RTK, points indépendants --par g@example.test --cible-rmsez 0.10 --cible-p95 0.20 --cible-classe sol-nu" "$T/trace-ctl" \
  && grep -qx "stdin=$B/controles/releve-gnss.csv" "$T/trace-ctl" \
  && { ok=$((ok + 1)); echo "✓ terrain worker --controler : --points /dev/stdin, entrée = controles/releve-gnss.csv, aucun chemin transmis"; } \
  || { ko=$((ko + 1)); echo "✗ terrain worker --controler : appels"; sed 's/^/    /' "$T/trace-ctl"; }
attendu 0 "terrain worker --controler : empreinte du CSV journalisée" "$(sha256sum "$B/controles/releve-gnss.csv" | cut -d' ' -f1)" -- fpa terrain worker --controler $V --points releve-gnss --methode m --par g@example.test
attendu nz "terrain worker --controler : cible incomplète" "--cible-rmsez et --cible-p95 vont ensemble" -- fpa terrain worker --controler $V --points releve-gnss --methode m --par g@example.test --cible-rmsez 0.10
attendu nz "terrain worker --controler : cible non numérique" "valeur invalide pour --cible-p95" -- fpa terrain worker --controler $V --points releve-gnss --methode m --par g@example.test --cible-rmsez 0.10 --cible-p95 'x;y'
attendu nz "terrain worker --controler sans --methode" "--points <nom>, --methode" -- fpa terrain worker --controler $V --points releve-gnss --par g@example.test
ln -s /etc/passwd "$B/controles/lien.csv"
attendu nz "terrain worker --controler : lien symbolique refusé" "lien symbolique" -- fpa terrain worker --controler $V --points lien --methode m --par g@example.test
cp "$B/controles/releve-gnss.csv" "$B/controles/ouvert.csv"; chmod 0666 "$B/controles/ouvert.csv"
attendu nz "terrain worker --controler : CSV modifiable par d'autres refusé" "modifiable par le groupe ou les autres" -- fpa terrain worker --controler $V --points ouvert --methode m --par g@example.test
head -c 10000001 /dev/zero > "$B/controles/gros.csv"
attendu nz "terrain worker --controler : CSV > 10 Mo refusé" "trop volumineux" -- fpa terrain worker --controler $V --points gros --methode m --par g@example.test
# TER-04 : publication, exports, mode continu (conteneur détaché unique, restart "no").
: > "$T/trace-t4"
attendu 0 "administrateur : terrain worker --publier" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-t4" terrain worker --publier $V --motif "Revue acceptée" --par resp@example.test
attendu nz "terrain worker --publier sans --motif" "--motif" -- fpa terrain worker --publier $V --par resp@example.test
attendu nz "terrain worker --publier : identifiant invalide" "identifiant de version invalide" -- fpa terrain worker --publier x --motif m --par resp@example.test
attendu 0 "administrateur : terrain worker --exports" "terrain-worker ok" -- fpa MOCK_TRACE="$T/trace-t4" terrain worker --exports
attendu nz "terrain worker --exports : argument refusé" "option refusée pour terrain --exports" -- fpa terrain worker --exports --url https://exemple.test
attendu 0 "administrateur : terrain worker --continu 30" "travailleur continu lancé (fadi-preprod-terrain-continu, pause 30 s)" -- fpa MOCK_TRACE="$T/trace-t4" terrain worker --continu 30
grep -qF -- "--profile terrain run --rm --no-deps -T terrain-worker --publier $V --motif Revue acceptée --par resp@example.test" "$T/trace-t4" \
  && grep -q -- "--profile terrain run --rm --no-deps -T terrain-worker --exports$" "$T/trace-t4" \
  && grep -q -- "--profile terrain run -d --rm --no-deps -T --name fadi-preprod-terrain-continu terrain-worker --continu 30$" "$T/trace-t4" \
  && { ok=$((ok + 1)); echo "✓ terrain worker TER-04 : --publier, --exports, --continu (détaché, nommé, --rm)"; } \
  || { ko=$((ko + 1)); echo "✗ terrain worker TER-04 : appels"; sed 's/^/    /' "$T/trace-t4"; }
attendu nz "terrain worker --continu : déjà en marche" "déjà en marche" -- fpa MOCK_CONTINU=1 terrain worker --continu 30
for s in 4 3601 abc '30;x' ''; do
  attendu nz "terrain worker --continu « $s » refusé" "pause invalide" -- fpa terrain worker --continu "$s"
done
attendu nz "terrain worker --continu : argument en trop" "option refusée pour terrain --continu" -- fpa terrain worker --continu 30 --par a@example.test
: > "$T/trace-arret"
attendu 0 "administrateur : terrain worker --arreter" "travailleur continu arrêté" -- fpa MOCK_CONTINU=1 MOCK_TRACE="$T/trace-arret" terrain worker --arreter
grep -q ' stop fadi-preprod-terrain-continu$' "$T/trace-arret" && ! grep -q ' compose ' "$T/trace-arret" \
  && { ok=$((ok + 1)); echo "✓ terrain worker --arreter : docker stop du seul conteneur continu, aucune action compose"; } \
  || { ko=$((ko + 1)); echo "✗ terrain worker --arreter : $(cat "$T/trace-arret")"; }
# Changement d'image : le travailleur continu est arrêté avant la migration, puis relancé sur la nouvelle image.
verifie_ordre() {  # $1 = libellé, $2 = trace, puis les motifs attendus dans cet ordre
  local lib=$1 trace=$2 n=0 l; shift 2
  for m in "$@"; do
    l=$(grep -nE -- "$m" "$trace" | cut -d: -f1 | awk -v n="$n" '$1 > n { print; exit }')
    [ -n "$l" ] || { ko=$((ko + 1)); echo "✗ $lib : « $m » absent ou mal placé"; sed 's/^/    /' "$trace"; return; }
    n=$l
  done
  ok=$((ok + 1)); echo "✓ $lib"
}
ARRET=' stop fadi-preprod-terrain-continu$' MIGRER=' run --rm --no-deps -T migrate$'
RELANCE='run -d --rm --no-deps -T --name fadi-preprod-terrain-continu terrain-worker --continu 45$'
touch "$T/continu"; : > "$T/trace-image"
attendu 0 "migrate : travailleur continu relancé" "travailleur continu relancé sur la nouvelle image (fadi-preprod-terrain-continu, pause 45 s)" -- fpe MOCK_CONTINU="$T/continu" MOCK_TRACE="$T/trace-image" migrate
verifie_ordre "migrate : arrêt du travailleur, migration, application, relance avec la même pause" "$T/trace-image" "$ARRET" "$MIGRER" ' up -d --no-deps --force-recreate app$' "$RELANCE"
touch "$T/continu"; : > "$T/trace-echec"
attendu nz "migrate en échec : travailleur continu arrêté" "travailleur continu arrêté avant le changement d'image" -- fpe MOCK_CONTINU="$T/continu" MOCK_FAIL=run-migrate MOCK_TRACE="$T/trace-echec" migrate
! grep -qE -- "$RELANCE" "$T/trace-echec" && { ok=$((ok + 1)); echo "✓ migrate en échec : pas de relance sur un schéma incertain"; } || { ko=$((ko + 1)); echo "✗ migrate en échec : relance"; }
attendu 0 "retour arrière après cet échec : travailleur continu relancé" "travailleur continu relancé" -- fpe MOCK_CONTINU="$T/continu" migrate
attendu 0 "migrate suivant : rien à relancer" "fadi_app peut créer : false" -- fpe MOCK_TRACE="$T/trace-rien" migrate
! grep -qE -- "$RELANCE|$ARRET" "$T/trace-rien" && { ok=$((ok + 1)); echo "✓ sans travailleur continu : aucun lancement"; } || { ko=$((ko + 1)); echo "✗ sans travailleur continu : lancement inattendu"; sed 's/^/    /' "$T/trace-rien"; }
touch "$T/continu"; : > "$T/trace-meme"
attendu 0 "up : même image, travailleur continu laissé en marche" -- fpe MOCK_CONTINU="$T/continu" MOCK_CONTINU_IMAGE="fadi-preprod-app:$(git -C "$B/src" rev-parse --short=12 HEAD)-terrain" MOCK_TRACE="$T/trace-meme" up
! grep -qE -- "$ARRET" "$T/trace-meme" && { ok=$((ok + 1)); echo "✓ même image : aucun arrêt"; } || { ko=$((ko + 1)); echo "✗ même image : arrêt inattendu"; }
touch "$T/continu"
attendu 0 "relance impossible : déploiement gardé, commande à passer écrite" "travailleur continu NON relancé" -- fpe MOCK_CONTINU="$T/continu" MOCK_FAIL=run-terrain migrate
rm -f -- "$T/continu"
attendu 0 "terrain worker --arreter sans conteneur en marche" "aucun travailleur continu en marche" -- fpa terrain worker --arreter
attendu nz "opérateur : terrain worker --continu refusé" "« terrain worker » est réservée à l'administrateur" -- fp terrain worker --continu 30
attendu nz "opérateur : terrain worker --arreter refusé" "« terrain worker » est réservée à l'administrateur" -- fp terrain worker --arreter
attendu nz "opérateur : terrain worker --controler refusé" "« terrain worker » est réservée à l'administrateur" -- fp terrain worker --controler $V --points releve-gnss --methode m --par g@example.test
attendu nz "opérateur : terrain worker --decider refusé" "« terrain worker » est réservée à l'administrateur" -- fp terrain worker --decider $V --decision accepte --motif m --par resp@example.test
attendu nz "terrain en échec → code non nul, journal nommé" "journal : terrain.log" -- fpe MOCK_FAIL=run-terrain terrain --etat
B=$(dispo terrain-garde)
muter "$TI_PROF" "${TI_PROF}${NL}    ports:${NL}      - \"127.0.0.1:3102:3001\""; : > "$T/trace-terrain-g"
attendu nz "terrain : garde refusée → refus" "service terrain-import : aucun port publié" -- fpe MOCK_TRACE="$T/trace-terrain-g" terrain --etat
! grep -q 'terrain-import' "$T/trace-terrain-g" && ! grep -q ' up -d db' "$T/trace-terrain-g" \
  && { ok=$((ok + 1)); echo "✓ terrain : garde en échec, ni base démarrée ni terrain-import lancé"; } || { ko=$((ko + 1)); echo "✗ terrain lancé malgré la garde"; }

echo "== Fond mondial à la demande (fadi-preprod terrain distant, TER-09)"
B=$(dispo distant)
attendu nz "opérateur : terrain distant --etat, service arrêté" "service terrain-distant non démarré" -- fp terrain distant --etat
: > "$T/trace-distant"
attendu 0 "opérateur : terrain distant --etat (lecture)" "gedtm30-v1-2-mondial" -- fpe MOCK_DISTANT=1 MOCK_TRACE="$T/trace-distant" terrain distant --etat
grep -q -- "exec -e GEODATA_TERRAIN_DISTANT_URL=http://localhost:3002 fadi-preprod-terrain-distant node apps/api/dist/geodata-terrain.js --distant-etat$" "$T/trace-distant" \
  && { ok=$((ok + 1)); echo "✓ terrain distant --etat : lecture dans le conteneur, sans garde ni lancement"; } || { ko=$((ko + 1)); echo "✗ terrain distant --etat : $(cat "$T/trace-distant")"; }
for a in --demarrer --arreter --vider; do
  attendu nz "opérateur : terrain distant $a refusé" "« terrain distant $a » est réservée à l'administrateur" -- fp terrain distant $a
done
: > "$T/trace-distant-a"
attendu 0 "administrateur : terrain distant --demarrer" "service terrain-distant lancé (fadi-preprod-terrain-distant" -- fpa MOCK_TRACE="$T/trace-distant-a" terrain distant --demarrer
python3 -I - "$T/trace-distant-a" <<'PY' && { ok=$((ok + 1)); echo "✓ terrain distant --demarrer : garde (profils recette et terrain), puis conteneur détaché unique, sans argument ni base"; } || { ko=$((ko + 1)); echo "✗ terrain distant --demarrer : appels"; sed 's/^/    /' "$T/trace-distant-a"; }
import sys
l = open(sys.argv[1]).read().splitlines()
g = next(i for i, x in enumerate(l) if "--profile recette --profile terrain config --format json" in x)
r = next(i for i, x in enumerate(l) if x.endswith("--profile terrain run -d --rm --no-deps -T --name fadi-preprod-terrain-distant terrain-distant"))
assert g < r and not any(" up -d db" in x for x in l), l
PY
attendu nz "terrain distant --demarrer : déjà en marche" "déjà en marche" -- fpa MOCK_DISTANT=1 terrain distant --demarrer
attendu nz "terrain distant --demarrer : démarrage non constaté" "terrain-distant n'a pas démarré" -- fpa MOCK_DISTANT_LOG="erreur" terrain distant --demarrer
attendu 0 "administrateur : terrain distant --arreter" "service terrain-distant arrêté" -- fpa MOCK_DISTANT=1 terrain distant --arreter
attendu nz "terrain distant --vider : service en marche" "terrain distant --arreter d'abord" -- fpa MOCK_DISTANT=1 terrain distant --vider
: > "$T/trace-distant-v"
attendu 0 "administrateur : terrain distant --vider (service arrêté)" "terrain-import ok" -- fpa MOCK_TRACE="$T/trace-distant-v" terrain distant --vider
grep -q -- "--profile terrain run --rm --no-deps -T terrain-import --distant-vider$" "$T/trace-distant-v" \
  && { ok=$((ok + 1)); echo "✓ terrain distant --vider : par terrain-import (volume terrain), sans argument libre"; } || { ko=$((ko + 1)); echo "✗ terrain distant --vider : $(grep run "$T/trace-distant-v")"; }
attendu nz "terrain distant : argument en trop" "terrain distant --demarrer | --arreter | --etat | --vider" -- fpa terrain distant --demarrer --par a@example.test
attendu nz "terrain distant : action inconnue" "terrain distant --demarrer | --arreter | --etat | --vider" -- fpa terrain distant --telecharger
B=$(dispo distant-garde)
muter "$TD_VOL" "      - fadi-preprod-terrain:/data/terrain${NL}    ports:${NL}      - \"127.0.0.1:3102:3002\"${NL}    networks:${NL}      - internal${NL}      - front${NL}    mem_limit: 768m"; : > "$T/trace-distant-g"
attendu nz "terrain distant --demarrer : garde refusée → refus" "service terrain-distant : aucun port publié" -- fpa MOCK_TRACE="$T/trace-distant-g" terrain distant --demarrer
! grep -q 'terrain-distant$' "$T/trace-distant-g" \
  && { ok=$((ok + 1)); echo "✓ terrain distant : garde en échec, aucun conteneur lancé"; } || { ko=$((ko + 1)); echo "✗ terrain-distant lancé malgré la garde"; }

echo "== Travailleur des plans d'acquisition (fadi-preprod terrain acquisitions, SU-5)"
B=$(dispo acquisitions)
RUN_ACQ="--profile terrain run -d --rm --no-deps -T --name fadi-preprod-acquisitions terrain-import --acquisitions --continu-acquisitions"
controle() { if "${@:2}"; then ok=$((ok + 1)); echo "✓ $1"; else ko=$((ko + 1)); echo "✗ $1"; sed 's/^/    /' "$T/trace-acq"; fi; }
sans() { ! grep -qE -- "$1" "$T/trace-acq"; }
attendu 0 "opérateur : terrain acquisitions --etat, arrêté" "un plan autorisé attend" -- fp terrain acquisitions --etat
attendu 0 "opérateur : terrain acquisitions --etat, en marche" "en marche (pause 60 s)" -- fpe MOCK_ACQ=1 terrain acquisitions --etat
for a in "--continu 60" --arreter; do
  # shellcheck disable=SC2086
  attendu nz "opérateur : terrain acquisitions $a refusé" "« terrain acquisitions ${a%% *} » est réservée à l'administrateur" -- fp terrain acquisitions $a
done
: > "$T/trace-acq"
attendu 0 "administrateur : terrain acquisitions --continu 60" "travailleur des acquisitions lancé (fadi-preprod-acquisitions, pause 60 s)" -- fpa MOCK_TRACE="$T/trace-acq" terrain acquisitions --continu 60
controle "terrain acquisitions --continu : conteneur détaché unique du service terrain-import, sans argument libre" grep -q -- "$RUN_ACQ 60\$" "$T/trace-acq"
controle "terrain acquisitions --continu : garde avant le lancement" python3 -I -c 'import sys
l = open(sys.argv[1]).read().splitlines()
g = next(i for i, x in enumerate(l) if "config --format json" in x); r = next(i for i, x in enumerate(l) if "--continu-acquisitions" in x)
sys.exit(not g < r)' "$T/trace-acq"
attendu nz "terrain acquisitions --continu : déjà en marche" "déjà en marche" -- fpa MOCK_ACQ=1 terrain acquisitions --continu 60
for s in 4 3601 abc '30;x' ''; do
  attendu nz "terrain acquisitions --continu « $s » refusé" "pause invalide" -- fpa terrain acquisitions --continu "$s"
done
attendu nz "terrain acquisitions : argument en trop" "terrain acquisitions --continu <secondes> | --arreter | --etat" -- fpa terrain acquisitions --continu 60 --url https://exemple.test
attendu nz "terrain acquisitions : action inconnue" "terrain acquisitions --continu <secondes> | --arreter | --etat" -- fpa terrain acquisitions --sql
: > "$T/trace-acq"
attendu 0 "administrateur : terrain acquisitions --arreter" "travailleur des acquisitions arrêté" -- fpa MOCK_ACQ=1 MOCK_TRACE="$T/trace-acq" terrain acquisitions --arreter
controle "terrain acquisitions --arreter : le seul conteneur des acquisitions, aucune action compose" eval 'grep -q " stop fadi-preprod-acquisitions$" "$T/trace-acq" && sans " compose "'
attendu 0 "terrain acquisitions --arreter sans travailleur" "aucun travailleur des acquisitions en marche" -- fpa terrain acquisitions --arreter
# Mise en service : le travailleur en marche passe au nouveau commit, à la même cadence ; arrêté, il le reste.
: > "$T/trace-acq"
attendu 0 "up : travailleur des acquisitions en marche relancé" "relancé sur ce commit (pause 60 s)" -- fpe MOCK_ACQ=1 MOCK_TRACE="$T/trace-acq" up
controle "up : arrêt, puis relance à la même cadence, après l'application" python3 -I -c 'import sys
l = open(sys.argv[1]).read().splitlines()
i = [next(i for i, x in enumerate(l) if x.endswith(f)) for f in ("up -d --no-deps app", " stop fadi-preprod-acquisitions", "--continu-acquisitions 60")]
sys.exit(i != sorted(i))' "$T/trace-acq"
: > "$T/trace-acq"
attendu 0 "up : sans travailleur des acquisitions" -- fpe MOCK_TRACE="$T/trace-acq" up
controle "up : un travailleur arrêté le reste" sans "--acquisitions|stop fadi-preprod-acquisitions"
attendu 0 "up : relance impossible, dite sans faire échouer la mise en service" "NON relancé" -- fpe MOCK_ACQ=1 MOCK_FAIL=run-terrain up
attendu 0 "up : cadence illisible, travailleur laissé en marche et dit" "NON relancé" -- fpe MOCK_ACQ=1 MOCK_ACQ_ARGS=autre up

echo "== Rôles et intégrité du code approuvé"
B=$(dispo roles)
attendu nz "opérateur : sync refusé" "réservée à l'administrateur" -- fp sync 0123456789abcdef0123456789abcdef01234567
attendu nz "opérateur : init-env refusé" "réservée à l'administrateur" -- fp init-env
attendu nz "opérateur : edge refusé" "réservée à l'administrateur" -- fp edge on
attendu nz "commande inconnue refusée" "commande inconnue" -- fp rm -rf
rm "$B/env/.env.preprod"
attendu 0 "administrateur : init-env crée les secrets" "0600" -- fpa init-env
[ "$(stat -c %a "$B/env/.env.preprod")" = 600 ] && ! grep -q 'test-a' "$B/env/.env.preprod" \
  && grep -Eq '^PREPROD_FADI_APP_DB_PASSWORD=[0-9a-f]{64}$' "$B/env/.env.preprod" \
  && grep -Eq '^PREPROD_FADI_ENCRYPTION_KEY=[A-Za-z0-9+/]{43}=$' "$B/env/.env.preprod" \
  && { ok=$((ok + 1)); echo "✓ secrets générés en 0600, dont fadi_app et la clé de chiffrement"; } || { ko=$((ko + 1)); echo "✗ secrets générés"; }
empreinte=$(sha256sum "$B/env/.env.preprod")
attendu 0 "init-env sur des secrets complets : rien n'est écrasé" "rien n'est écrasé" -- fpa init-env
[ "$(sha256sum "$B/env/.env.preprod")" = "$empreinte" ] \
  && { ok=$((ok + 1)); echo "✓ secrets complets inchangés octet pour octet"; } || { ko=$((ko + 1)); echo "✗ secrets modifiés"; }
B=$(dispo ancien)
printf 'PREPROD_POSTGRES_PASSWORD=ancien-a\nPREPROD_ARCHIVE_SIGNING_KEY=ancien-b\nPREPROD_WEB_ORIGIN=https://preprod.example.invalid' > "$B/env/.env.preprod"
cp "$B/env/.env.preprod" "$T/ancien.env"
sortie=$(fpa init-env 2>&1); rc=$?
python3 -I - "$B/env/.env.preprod" "$T/ancien.env" "$rc" "$sortie" <<'PY' && { ok=$((ok + 1)); echo "✓ init-env sur d'anciens secrets : clés manquantes ajoutées, existantes intactes, valeurs jamais affichées"; } || { ko=$((ko + 1)); echo "✗ init-env sur d'anciens secrets :"; echo "$sortie" | sed 's/^/    /'; }
import os, re, stat, sys
nouveau, ancien, rc, sortie = open(sys.argv[1]).read(), open(sys.argv[2]).read(), sys.argv[3], sys.argv[4]
lignes = nouveau.splitlines()
ajout = dict(l.split("=", 1) for l in lignes[3:])
ok = (rc == "0" and lignes[:3] == ancien.splitlines() and len(lignes) == 5
      and re.fullmatch(r"[0-9a-f]{64}", ajout.get("PREPROD_FADI_APP_DB_PASSWORD", ""))
      and re.fullmatch(r"[A-Za-z0-9+/]{43}=", ajout.get("PREPROD_FADI_ENCRYPTION_KEY", ""))
      and stat.S_IMODE(os.stat(sys.argv[1]).st_mode) == 0o600
      and not any(v in sortie for v in list(ajout.values()) + ["ancien-a", "ancien-b"])
      and "PREPROD_FADI_APP_DB_PASSWORD" in sortie)
sys.exit(0 if ok else 1)
PY
B=$(dispo vides)
printf 'PREPROD_POSTGRES_PASSWORD=ancien-a\nPREPROD_FADI_APP_DB_PASSWORD=\nPREPROD_FADI_ENCRYPTION_KEY=\n' > "$B/env/.env.preprod"
attendu 0 "init-env sur des clés vides (gabarit env.example) : régénérées" "PREPROD_FADI_APP_DB_PASSWORD" -- fpa init-env
python3 -I - "$B/env/.env.preprod" <<'PY' && { ok=$((ok + 1)); echo "✓ clés vides remplacées une seule fois, autres lignes intactes"; } || { ko=$((ko + 1)); echo "✗ clés vides : $(cut -d= -f1 "$B/env/.env.preprod" | tr '\n' ' ')"; }
import re, sys
l = open(sys.argv[1]).read().splitlines(); d = dict(x.split("=", 1) for x in l)
sys.exit(0 if (len(l) == 3 and l[0] == "PREPROD_POSTGRES_PASSWORD=ancien-a"
               and re.fullmatch(r"[0-9a-f]{64}", d["PREPROD_FADI_APP_DB_PASSWORD"])
               and re.fullmatch(r"[A-Za-z0-9+/]{43}=", d["PREPROD_FADI_ENCRYPTION_KEY"])) else 1)
PY
B=$(dispo initenv644)
chmod 0644 "$B/env/.env.preprod"; cp "$B/env/.env.preprod" "$T/644.env"
attendu nz "init-env refuse des secrets lisibles par d'autres, sans rien modifier" "0600" -- fpa init-env
cmp -s "$B/env/.env.preprod" "$T/644.env" && [ ! -e "$B/env/.env.preprod.tmp" ] \
  && { ok=$((ok + 1)); echo "✓ secrets 0644 non modifiés, aucun fichier temporaire laissé"; } || { ko=$((ko + 1)); echo "✗ secrets 0644 modifiés"; }
B=$(dispo sansfadiapp)
sed -i '/^PREPROD_FADI_APP_DB_PASSWORD=/d' "$B/env/.env.preprod"
attendu nz "secrets sans PREPROD_FADI_APP_DB_PASSWORD : refus, init-env indiqué" "fadi-preprod init-env" -- fp up
B=$(dispo approuve)
echo 0123456789abcdef0123456789abcdef01234567 > "$B/approved-commit"
attendu nz "code différent du commit approuvé refusé" "n'est pas le commit approuvé" -- fp build
B=$(dispo sale)
: > "$B/src/deploy/preprod/.env"
attendu nz "src modifiée (fichier ajouté) refusée" "src modifiée" -- fp build
B=$(dispo env644)
chmod 0644 "$B/env/.env.preprod"
attendu nz "secrets lisibles par d'autres refusés" "0600" -- fp up
B=$(dispo envlien)
mv "$B/env/.env.preprod" "$B/env/vrai"; ln -s vrai "$B/env/.env.preprod"
attendu nz "secrets en lien symbolique refusés" "lien symbolique" -- fp up
B=$(dispo srcg)
chmod g+w "$B/src"
attendu nz "src modifiable par le groupe refusée" "modifiable par le groupe" -- fp build
B=$(dispo envmigrate)
echo 'MIGRATE_ON_START=1' >> "$B/env/.env.preprod"; : > "$T/trace-env"
attendu 0 "MIGRATE_ON_START=1 dans les secrets : sans effet (valeur fixe de compose.yml, contrôlée par la garde)" -- fpe MOCK_TRACE="$T/trace-env" up
grep -q 'up -d --no-deps app$' "$T/trace-env" && ! grep -q ' migrate$' "$T/trace-env" \
  && { ok=$((ok + 1)); echo "✓ up démarre l'application sans dépendances et ne lance jamais la migration"; } \
  || { ko=$((ko + 1)); echo "✗ up : $(grep -E 'up -d|migrate' "$T/trace-env")"; }
B=$(dispo illisible)
chmod 0600 "$B/src/deploy/preprod/compose.edge.yml"
attendu nz "code illisible par l'image (EACCES) refusé" "code illisible par l'image" -- fp build
B=$(dispo sansapprob)
rm "$B/approved-commit"
attendu nz "sans commit approuvé : refus" "approved-commit absent" -- fp build

echo "== sync (administrateur) : code approuvé lisible par l'image"
B=$(dispo source)
git clone -q --bare "$B/src" "$T/depot.git"
SHA=$(git -C "$B/src" rev-parse HEAD)
B=$T/sync; mkdir -m 0700 "$B" "$B/env"
printf 'PREPROD_POSTGRES_PASSWORD=test-a\nPREPROD_ARCHIVE_SIGNING_KEY=test-b\nPREPROD_FADI_APP_DB_PASSWORD=test-c\n' > "$B/env/.env.preprod"; chmod 0600 "$B/env/.env.preprod"
attendu 0 "sync d'un commit (dépôt local de test)" "commit approuvé et figé" -- env FADI_PREPROD_REPO="$T/depot.git" FADI_PREPROD_BASE="$B" FADI_PREPROD_TEST_BIN="$ICI/doubles" SUDO_USER= "$SCRIPT" sync "$SHA"
[ "$(stat -c %a "$B/src/deploy/preprod/compose.yml")" = 644 ] && [ "$(stat -c %a "$B/src/deploy/preprod/fadi-preprod")" = 755 ] \
  && [ "$(stat -c %a "$B")" = 700 ] && [ "$(cat "$B/approved-commit")" = "$SHA" ] \
  && { ok=$((ok + 1)); echo "✓ après sync : code en 0644 / 0755, BASE en 0700, commit approuvé enregistré"; } \
  || { ko=$((ko + 1)); echo "✗ droits après sync : $(stat -c '%a %n' "$B/src/deploy/preprod/compose.yml" "$B")"; }
attendu 0 "build sur le code synchronisé" -- fp build
attendu nz "sync d'un commit inexistant refusé" "introuvable" -- env FADI_PREPROD_REPO="$T/depot.git" FADI_PREPROD_BASE="$B" FADI_PREPROD_TEST_BIN="$ICI/doubles" SUDO_USER= "$SCRIPT" sync 0123456789abcdef0123456789abcdef01234567

echo "== Courriel de la préproduction (UM-28)"
# compose.yml résolu : sans PREPROD_MAIL_TRANSPORT, aucun envoi et quota prudent ; avec les variables, tout est transmis
# à app ; SMTP_PASS jamais à la recette ni à la migration.
courriel() {  # $1 = libellé, $2 = attendu (python), reste = variables PREPROD_* supplémentaires
  local lib=$1 att=$2; shift 2
  env FADI_SRC="$REPO" FADI_COMMIT=x PREPROD_POSTGRES_PASSWORD=x PREPROD_ARCHIVE_SIGNING_KEY=x PREPROD_FADI_APP_DB_PASSWORD=x "$@" \
    docker compose -f "$REPO/deploy/preprod/compose.yml" --profile recette config --format json 2>/dev/null \
    | python3 -I -c "import json, sys; s = json.load(sys.stdin)['services']; a = s['app']['environment']; r = s['recette']['environment']; m = s['migrate']['environment']; sys.exit(0 if ($att) and 'SMTP_PASS' not in r and 'SMTP_PASS' not in m else 1)" \
    && { ok=$((ok + 1)); echo "✓ $lib"; } || { ko=$((ko + 1)); echo "✗ $lib"; }
}
courriel "sans PREPROD_MAIL_TRANSPORT : aucun envoi, quota 50 / 24 h, 5 / h / destinataire" \
  "a['MAIL_TRANSPORT'] == '' and a['MAIL_DAILY_LIMIT'] == '50' and a['MAIL_RECIPIENT_HOURLY_LIMIT'] == '5' and a['SMTP_SECURE'] == 'true' and a['SMTP_PASS'] == ''"
courriel "recettes (Issue #425) : liens des domaines réservés copiés par app, lus par la recette en lecture seule" \
  "a['MAIL_CAPTURE_RECETTE'] == r['API_LOG'] == '/data/courriels/recette.jsonl' and any(v['source'] == 'fadi-preprod-courriels' and v['target'] == '/data/courriels' and not v.get('read_only') for v in s['app']['volumes']) and any(v['source'] == 'fadi-preprod-courriels' and v.get('read_only') for v in s['recette']['volumes'])"
env FADI_SRC="$REPO" FADI_COMMIT=x PREPROD_POSTGRES_PASSWORD=x PREPROD_ARCHIVE_SIGNING_KEY=x PREPROD_FADI_APP_DB_PASSWORD=x \
  docker compose -f "$REPO/deploy/preprod/compose.yml" --profile terrain config --format json 2>/dev/null \
  | python3 -I -c "import json, sys; s = json.load(sys.stdin)['services']; sys.exit(0 if s['app']['environment']['GEODATA_TERRAIN_QUOTA_GO'] == '30' and s['terrain-import']['environment']['GEODATA_TERRAIN_QUOTA_GO'] == '30' else 1)" \
  && { ok=$((ok + 1)); echo "✓ quota terrain : 30 Go par défaut pour app et terrain-import (TER-D7 révisée, disque partagé avec la production)"; } \
  || { ko=$((ko + 1)); echo "✗ quota terrain : défaut différent de 30 Go"; }
courriel "temps réel (Issue #283) : drapeau FADI_TEMPS_REEL posé par défaut sur app seule" \
  "a['FADI_TEMPS_REEL'] == '1' and 'FADI_TEMPS_REEL' not in r and 'FADI_TEMPS_REEL' not in m"
courriel "temps réel : PREPROD_FADI_TEMPS_REEL=0 le coupe" "a['FADI_TEMPS_REEL'] == '0'" PREPROD_FADI_TEMPS_REEL=0
courriel "avec les variables PREPROD_* : SMTP transmis à app seul, SMTP_PASS jamais à la recette" \
  "a['MAIL_TRANSPORT'] == 'smtp' and a['SMTP_HOST'] == 'mail.infomaniak.com' and a['SMTP_PORT'] == '465' and a['SMTP_USER'] == 'noreply@fadimmo.com' and a['SMTP_PASS'] == 'secret-test' and a['MAIL_FROM'] == 'Fadi <noreply@fadimmo.com>' and a['MAIL_DAILY_LIMIT'] == '20'" \
  PREPROD_MAIL_TRANSPORT=smtp PREPROD_SMTP_USER=noreply@fadimmo.com PREPROD_SMTP_PASS=secret-test "PREPROD_MAIL_FROM=Fadi <noreply@fadimmo.com>" PREPROD_MAIL_DAILY_LIMIT=20

echo "== Liste e2e identique à la CI"
python3 -I - "$REPO/.github/workflows/ci.yml" "$(liste_e2e)" <<'PY' && { ok=$((ok + 1)); echo "✓ E2E_DEFAUT = scénarios de la CI, même ordre, sans comptes-* ni geodata (base jetable) ni lecture de courriel"; } || { ko=$((ko + 1)); echo "✗ E2E_DEFAUT ≠ CI"; }
import re, sys
ci = open(sys.argv[1]).read(); order = []
for m in re.finditer(r'^\s+(?:[A-Z_]+=\S+ )*node apps/web/e2e/([a-z0-9-]+)\.mjs', ci, re.M):
    if m.group(1) not in order: order.append(m.group(1))
hors = {"comptes-api", "comptes-securite", "comptes-admin", "geodata", "geodata-src6c", "geodata-styles-vues", "geodata-gde-decoupage", "geodata-gde-catalogue", "geodata-source-diagramme-3d", "geodata-zone-forme", "studio-preuves-e", "studio-exemple-p118", "studio-exemple-p118-dalles", "extensions-administration", "extensions-ecarts", "planche-bibliotheque", "planche-matieres-bibliotheque", "planche-matieres-nuanciers", "planche-textures", "planche-textures-servies", "planche-site-dispersion", "atelier-sous-sections", "gde-p118", "geodata-diagramme-p118", "geodata-pannes", "geodata-colorgram-couches-3d", "parcelle-cle-fournie", "k1-raccord", "v02-chaine-site", "planche-impression-relief", "planche-decoupe-laser", "planche-publication-interactive", "geodata-occupation-zone", "geodata-decoupage-ecran", "geodata-soleil-site", "geodata-population", "geodata-archimap", "geodata-synthese", "geodata-contexte-site", "studio05-limite-emprise", "studio05-remises", "studio05-droits-export", "studio05-ratios-base", "studio05-anglais", "studio05-estimation-relecture", "geodata-collection-telephone", "emprise-couverte", "partager-carte", "partager-jeu-collection", "geodata-export-carte"}
assert hors <= set(order), "scénarios exclus absents de la CI"
# Recettes qui lisent les courriels envoyés : impossibles en préproduction (aucun envoi aux domaines réservés, pas de Mailpit).
racine = sys.argv[1].rsplit("/.github/", 1)[0]
courriel = lambda s: re.search(r"lib-invitations|MAILPIT|API_LOG", open(f"{racine}/apps/web/e2e/{s}.mjs").read())
order = [s for s in order if s not in hors and not courriel(s)]
lst = sys.argv[2].split()   # liste calculée par fadi-preprod (e2e_defaut)
print(f"   CI {len(order)}, préproduction {len(lst)}")
sys.exit(0 if order == lst else 1)
PY

echo
echo "Résultat : $ok réussi(s), $ko échec(s)"
echo
echo "== fadi-preprod-auto (tests/run-auto.sh)"
bash "$ICI/run-auto.sh"; auto=$?
echo
echo "== terrain-sauvegarde (tests/run-terrain-sauvegarde.sh)"
bash "$ICI/run-terrain-sauvegarde.sh"; terrain=$?
[ "$ko" -eq 0 ] && [ "$auto" -eq 0 ] && [ "$terrain" -eq 0 ]
