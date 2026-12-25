#!/bin/sh
# Vérifie la procédure de restauration de bout en bout : sauvegarde de la base source, restauration dans une base
# neuve, comparaison du nombre de lignes des tables métier et d'une empreinte de contenu, puis sonde de l'API sur
# la base restaurée. Exécuté par la CI (`.github/workflows/ci.yml`, job restore) et utilisable à la main.
# Usage : verify-restore.sh <hôte> <utilisateur> <base source> <base de contrôle>  (PGPASSWORD dans l'environnement)
set -eu
HOST="$1"; USER="$2"; SRC="$3"; DST="$4"
DIR="$(mktemp -d)"
sh "$(dirname "$0")/backup.sh" "$HOST" "$USER" "$SRC" "$DIR"
FILE="$(ls "$DIR"/fadi-*.dump | head -1)"
psql -h "$HOST" -U "$USER" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$DST\";" -c "CREATE DATABASE \"$DST\";"
sh "$(dirname "$0")/restore.sh" "$HOST" "$USER" "$DST" "$FILE"
# D-7 : la restauration (--no-owner --no-privileges) ne reprend ni propriétaires ni droits ; le schéma idempotent les
# rétablit (propriété fadi_owner, droits de fadi_app / fadi_retention / fadi_backup), comme au démarrage de l'API.
# GEO-599 : le socle est rejoué comme le fait `migrer` (contraintes redéfinies par une migration appliquée laissées en
# place) ; `init.sql` brut les rétrécissait, ou s'arrêtait sur les lignes qu'elles admettent (fichiers GeoData du
# registre, de Colorgram, des champs). Sans tsx, init.sql brut, comme avant.
SOCLE="$(dirname "$0")/../apps/api/src/db/init.sql"
VERSIONS="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "SELECT coalesce(string_agg(version, ',' ORDER BY version), '') FROM schema_migrations" 2>/dev/null || true)"
if [ -n "$VERSIONS" ] && npx --no-install tsx "$(dirname "$0")/../apps/api/src/db/socle-rejeu.ts" "$VERSIONS" > "$DIR/socle.sql" 2> "$DIR/socle.err"; then
  SOCLE="$DIR/socle.sql"
else
  echo "socle : rejoué brut (tsx indisponible ou journal des migrations absent)"
fi
psql -h "$HOST" -U "$USER" -d "$DST" -v ON_ERROR_STOP=1 -q -f "$SOCLE" > /dev/null
TABLES="users projects project_steps atelier_niveaux atelier_objets atelier_relations atelier_definitions atelier_calques atelier_groupes atelier_references atelier_problemes atelier_site atelier_commands atelier_outbox atelier_versions atelier_variants atelier_publications atelier_locks volumes parcels programme_cases programme_repartitions project_members project_comments produced_documents step_files drawing_exports studio_studies studio_variants studio_revisions studio_comments studio_observations studio_observation_events studio_study_steps studio_publications studio_publication_events studio_tool_preferences studio_requirement_sets studio_requirement_checks studio_quantity_adjustments auth.user_recovery_codes project_support_grants auth.invitations auth.account_tokens admin.audit_log admin.mail_outbox"
for t in $TABLES; do
  a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "SELECT count(*) FROM $t")"
  b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "SELECT count(*) FROM $t")"
  if [ "$a" != "$b" ]; then echo "❌ $t : $a lignes dans $SRC, $b dans $DST"; exit 1; fi
  echo "✓ $t : $a lignes"
done
# Empreinte de contenu des étapes (le gros du dossier), des objets du modèle typé et du journal des commandes : identiques avant / après.
# Volumes (BD-9.1) : contenu en base, ou clé de l'objet quand il est dans le stockage objet (sauvegardé à part).
for q in "SELECT coalesce(md5(string_agg(project_id || ':' || step_number || ':' || status || ':' || md5(content::text), ',' ORDER BY project_id, step_number)), 'vide') FROM project_steps" "SELECT coalesce(md5(string_agg(project_id || ':' || id || ':' || classe || ':' || model_revision || ':' || md5(params::text), ',' ORDER BY project_id, id)), 'vide') FROM atelier_objets" "SELECT coalesce(md5(string_agg(project_id || ':' || request_id || ':' || result_revision || ':' || md5(inverse::text), ',' ORDER BY project_id, result_revision)), 'vide') FROM atelier_commands" "SELECT coalesce(md5(string_agg(id || ':' || revision || ':' || empreinte || ':' || md5(modele::text), ',' ORDER BY id)), 'vide') FROM atelier_versions" "SELECT coalesce(md5(string_agg(id || ':' || md5(documents::text) || ':' || md5(catalogues::text), ',' ORDER BY id)), 'vide') FROM atelier_publications" "SELECT coalesce(md5(string_agg(id || ':' || coalesce(md5(content), 'objet:' || objet_cle), ',' ORDER BY id)), 'vide') FROM volumes"; do
  a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$q")"
  b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$q")"
  if [ "$a" != "$b" ]; then echo "❌ empreinte différente : $q"; exit 1; fi
done
echo "✓ empreintes des étapes, du modèle de l'Atelier, de son journal, des versions, des publications et des volumes identiques"
# Studio (R.1-02) : révisions immuables (document, empreinte de requête), journaux et publications identiques.
for q in "SELECT coalesce(md5(string_agg(id || ':' || variant_id || ':' || coalesce(parent_revision_id, '-') || ':' || payload_hash || ':' || md5(document::text) || ':' || created_at, ',' ORDER BY id)), 'vide') FROM studio_revisions" "SELECT coalesce(md5(string_agg(id || ':' || head_revision_id || ':' || name, ',' ORDER BY id)), 'vide') FROM studio_variants" "SELECT coalesce(md5(string_agg(id || ':' || md5(body) || ':' || coalesce(deleted_at::text, '-'), ',' ORDER BY id)), 'vide') FROM studio_comments" "SELECT coalesce(md5(string_agg(id || ':' || seq || ':' || action || ':' || at, ',' ORDER BY id)), 'vide') FROM studio_observation_events" "SELECT coalesce(md5(string_agg(id || ':' || status || ':' || document_hash || ':' || coalesce(package_hash, '-') || ':' || coalesce(work_status, '-') || ':' || coalesce(diffusion_status, '-') || ':' || coalesce(manifest_hash, '-') || ':' || coalesce(md5(manifest::text), '-') || ':' || coalesce(manifest_built_at::text, '-') || ':' || coalesce(approved_manifest_hash, '-') || ':' || coalesce(replaced_by_publication_id, '-') || ':' || coalesce(replaced_by, '-') || ':' || coalesce(replaced_at::text, '-'), ',' ORDER BY id)), 'vide') FROM studio_publications" "SELECT coalesce(md5(string_agg(id || ':' || action || ':' || created_at || ':' || coalesce(manifest_hash, '-') || ':' || coalesce(work_status, '-') || ':' || coalesce(diffusion_status, '-') || ':' || coalesce(related_publication_id, '-'), ',' ORDER BY id)), 'vide') FROM studio_publication_events" "SELECT coalesce(md5(string_agg(id || ':' || study_id || ':' || version || ':' || md5(requirements::text) || ':' || coalesce(motif, '-') || ':' || coalesce(payload_hash, '-') || ':' || created_at, ',' ORDER BY id)), 'vide') FROM studio_requirement_sets" "SELECT coalesce(md5(string_agg(id || ':' || revision_id || ':' || coalesce(set_version::text, '-') || ':' || execution || ':' || coalesce(conclusion, '-') || ':' || md5(result::text) || ':' || document_hash || ':' || created_at, ',' ORDER BY id)), 'vide') FROM studio_requirement_checks" "SELECT coalesce(md5(string_agg(id || ':' || variant_id || ':' || revision_id || ':' || seq || ':' || target_kind || ':' || target_id || ':' || quantity || ':' || coalesce(value::text, '-') || ':' || unit || ':' || coalesce(derived_value::text, '-') || ':' || md5(target_state::text) || ':' || md5(motif) || ':' || coalesce(payload_hash, '-') || ':' || created_at, ',' ORDER BY id)), 'vide') FROM studio_quantity_adjustments"; do
  a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$q")"
  b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$q")"
  if [ "$a" != "$b" ]; then echo "❌ empreinte Studio différente : $q"; exit 1; fi
done
t="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "SELECT count(*) FROM pg_trigger WHERE tgname IN ('studio_revisions_no_update', 'studio_observation_events_no_update', 'studio_publication_events_no_update', 'studio_publication_events_no_delete', 'studio_publications_no_delete', 'studio_requirement_sets_no_update', 'studio_requirement_checks_no_update', 'studio_quantity_adjustments_no_update') AND tgenabled <> 'D'")"
if [ "$t" != "8" ]; then echo "❌ déclencheurs d'immuabilité Studio absents après restauration ($t / 8)"; exit 1; fi
echo "✓ Studio : révisions, variantes, commentaires, observations, publications identiques ; déclencheurs d'immuabilité présents"
# Gestion des comptes (#253) : journal d'audit identique et toujours append-only après restauration.
a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "SELECT coalesce(md5(string_agg(id || ':' || action || ':' || coalesce(actor_id, '-') || ':' || md5(metadata::text) || ':' || created_at, ',' ORDER BY id)), 'vide') FROM admin.audit_log")"
b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "SELECT coalesce(md5(string_agg(id || ':' || action || ':' || coalesce(actor_id, '-') || ':' || md5(metadata::text) || ':' || created_at, ',' ORDER BY id)), 'vide') FROM admin.audit_log")"
if [ "$a" != "$b" ]; then echo "❌ journal d'audit différent après restauration"; exit 1; fi
t="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "SELECT count(*) FROM pg_trigger WHERE tgname IN ('audit_log_no_update', 'audit_log_no_delete') AND tgenabled <> 'D'")"
if [ "$t" != "2" ]; then echo "❌ déclencheurs append-only du journal d'audit absents après restauration ($t / 2)"; exit 1; fi
echo "✓ comptes : journal d'audit identique, déclencheurs append-only présents"
# GeoData (GEO-599) : chaque table geodata_* restaurée à l'identique, lignes et contenu (empreinte de chaque ligne, octets
# des fichiers archivés et géométries compris), et ses déclencheurs (versions publiées immuables, ajout seul) présents
# et actifs. Liste lue dans la base source : une nouvelle table GeoData est vérifiée sans retoucher ce script.
GD_TABLES="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "SELECT string_agg(table_name, ' ' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name LIKE 'geodata\_%'")"
n=0
for t in $GD_TABLES; do
  q="SELECT count(*) || ':' || coalesce(md5(string_agg(md5(x::text), ',' ORDER BY md5(x::text))), 'vide') FROM $t x"
  a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$q")"
  b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$q")"
  if [ "$a" != "$b" ]; then echo "❌ GeoData $t : ${a%%:*} lignes dans $SRC, ${b%%:*} dans $DST, ou contenu différent"; exit 1; fi
  n=$((n + 1))
done
TRIG="SELECT count(*) || ':' || coalesce(md5(string_agg(tgrelid::regclass || '.' || tgname, ',' ORDER BY tgrelid::regclass::text, tgname)), 'vide') FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D' AND tgrelid::regclass::text LIKE 'geodata\_%'"
a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$TRIG")"
b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$TRIG")"
if [ "$a" != "$b" ]; then echo "❌ déclencheurs GeoData différents après restauration ($a dans $SRC, $b dans $DST)"; exit 1; fi
echo "✓ GeoData : $n tables identiques (lignes et contenu), ${a%%:*} déclencheurs d'immuabilité ou d'ajout seul actifs"
# D-7 : droits identiques après restauration (rôle × table × privilège, propriétaires des tables).
PRIV="SELECT coalesce(md5(string_agg(r || ':' || t || ':' || p || ':' || has_table_privilege(r, t, p) || ':' || o, ',' ORDER BY r, t, p)), 'vide') FROM (SELECT n.nspname || '.' || c.relname AS t, pg_get_userbyid(c.relowner) AS o FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public', 'auth', 'admin') AND c.relkind = 'r') x CROSS JOIN (SELECT rolname AS r FROM pg_roles WHERE rolname IN ('fadi_app', 'fadi_retention', 'fadi_backup')) y CROSS JOIN (VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) z(p)"
a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$PRIV")"
b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$PRIV")"
if [ "$a" != "$b" ]; then echo "❌ droits D-7 différents après restauration"; exit 1; fi
echo "✓ D-7 : propriétaires et droits des rôles fadi_* identiques après restauration"
# Comparaison ligne à ligne de chaque projet Studio (outil R.1-03) quand Node est disponible.
if command -v node > /dev/null 2>&1 && [ -f "$(dirname "$0")/validation/studio-compare-restore.mjs" ]; then
  PORT_PG="${PGPORT:-5432}"
  node "$(dirname "$0")/validation/studio-compare-restore.mjs" --all \
    --a "postgresql://$USER:${PGPASSWORD:-}@$HOST:$PORT_PG/$SRC" --b "postgresql://$USER:${PGPASSWORD:-}@$HOST:$PORT_PG/$DST" \
    --out "$DIR/studio-compare-restore.md"
fi
echo "✅ restauration vérifiée ($FILE → $DST)"
