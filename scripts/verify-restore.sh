#!/bin/sh
# Vérifie la procédure de restauration de bout en bout : sauvegarde de la base source, restauration dans une base
# neuve, comparaison du nombre de lignes des tables métier et d'une empreinte de contenu, puis sonde de l'API sur
# la base restaurée. Exécuté par la CI (`.github/workflows/ci.yml`, job restore) et utilisable à la main.
# Usage : verify-restore.sh <hôte> <utilisateur> <base source> <base de contrôle>  (PGPASSWORD dans l'environnement)
set -eu
HOST="$1"; USER="$2"; SRC="$3"; DST="$4"
DIR="$(mktemp -d)"
# Sauvegarde jouée avec les droits de fadi_backup, le rôle du service `backup` : ce qu'il ne peut pas lire arrête tout ici.
# Une base d'un seul rôle (développement) est sauvegardée par l'utilisateur donné.
ROLE_SAUVEGARDE="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "SELECT rolname FROM pg_roles WHERE rolname = 'fadi_backup'")"
PGOPTIONS="${ROLE_SAUVEGARDE:+-c role=$ROLE_SAUVEGARDE}" sh "$(dirname "$0")/backup.sh" "$HOST" "$USER" "$SRC" "$DIR"
echo "✓ sauvegarde écrite avec les droits de ${ROLE_SAUVEGARDE:-$USER}"
FILE="$(ls "$DIR"/fadi-*.dump | head -1)"
psql -h "$HOST" -U "$USER" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$DST\";" -c "CREATE DATABASE \"$DST\";"
sh "$(dirname "$0")/restore.sh" "$HOST" "$USER" "$DST" "$FILE"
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
# Lecture réelle sous fadi_app, puis essai contraire : le contrôle de `restore.sh` doit refuser une base dont il a perdu les droits.
psql -h "$HOST" -U "$USER" -d "$DST" -v ON_ERROR_STOP=1 -qtA -c "SET ROLE fadi_app; SELECT count(*) FROM projects; SELECT count(*) FROM auth.invitations" > /dev/null
psql -h "$HOST" -U "$USER" -d "$DST" -v ON_ERROR_STOP=1 -q -c "REVOKE SELECT ON public.projects FROM fadi_app"
if sh "$(dirname "$0")/restore.sh" --controler-droits "$HOST" "$USER" "$DST" > /dev/null 2>&1; then echo "❌ droits perdus non vus après restauration"; exit 1; fi
psql -h "$HOST" -U "$USER" -d "$DST" -v ON_ERROR_STOP=1 -q -c "GRANT SELECT ON public.projects TO fadi_app"
sh "$(dirname "$0")/restore.sh" --controler-droits "$HOST" "$USER" "$DST"
# GEO-599, suite de la relecture : fonctions (texte entier et réglages, dont le chemin de recherche) et index identiques
# après restauration, puis après une migration qui trouve le socle changé, comme la reprise de docs/deploiement.md quand
# init.sql diffère de son empreinte. Rejoué en entier, le socle rendait à 36 fonctions leur forme d'avant 0004 et
# recréait 4 index retirés par des migrations : la migration ne rejoue plus que propriétaires et droits (blocDroits).
SCHEMA="SELECT count(*) || ':' || coalesce(md5(string_agg(x, ',' ORDER BY x)), 'vide') FROM (
  SELECT 'f ' || p.oid::regprocedure || ' ' || md5(pg_get_functiondef(p.oid)) || ' ' || coalesce(array_to_string(p.proconfig, ';'), '-') AS x
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname IN ('public', 'auth', 'admin') AND p.prokind IN ('f', 'p')
     AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  UNION ALL
  SELECT 'i ' || schemaname || '.' || indexname || ' ' || md5(indexdef) FROM pg_indexes i
   WHERE schemaname IN ('public', 'auth', 'admin')
     AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = (quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass AND d.deptype = 'e')) s"
a="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$SCHEMA")"
b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$SCHEMA")"
if [ "$a" != "$b" ]; then echo "❌ fonctions ou index différents après restauration ($a dans $SRC, $b dans $DST)"; exit 1; fi
echo "✓ fonctions et index : ${a%%:*} identiques après restauration"
MIGRATE="$(dirname "$0")/../apps/api/src/db/migrate.ts"
if command -v npx > /dev/null 2>&1 && npx --no-install tsx --version > /dev/null 2>&1; then
  psql -h "$HOST" -U "$USER" -d "$DST" -v ON_ERROR_STOP=1 -q -c "UPDATE schema_migrations SET checksum = repeat('0', 64) WHERE version = '0000'"
  # Les deux adresses visent la copie : DATABASE_MIGRATION_URL prime dans migrate.ts ; laissée à l'environnement, elle
  # ferait migrer la base d'origine.
  COPIE="postgresql://$USER:${PGPASSWORD:-}@$HOST:${PGPORT:-5432}/$DST"
  DATABASE_URL="$COPIE" DATABASE_MIGRATION_URL="$COPIE" npx --no-install tsx "$MIGRATE" > "$DIR/migration.log" 2>&1 || { tail -5 "$DIR/migration.log"; echo "❌ migration après restauration en échec"; exit 1; }
  grep -q "propriétaires et droits D-7 rejoués" "$DIR/migration.log" || { echo "❌ la migration n'a pas trouvé le socle changé"; exit 1; }
  b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$SCHEMA")"
  if [ "$a" != "$b" ]; then echo "❌ fonctions ou index changés par la migration après restauration ($a dans $SRC, $b dans $DST)"; exit 1; fi
  b="$(psql -h "$HOST" -U "$USER" -d "$DST" -tAc "$PRIV")"
  a2="$(psql -h "$HOST" -U "$USER" -d "$SRC" -tAc "$PRIV")"
  if [ "$a2" != "$b" ]; then echo "❌ droits D-7 changés par la migration après restauration"; exit 1; fi
  echo "✓ migration après restauration (socle changé) : droits rejoués, fonctions, index et droits identiques"
else
  echo "migration après restauration : non jouée (tsx indisponible)"
fi
# Comparaison ligne à ligne de chaque projet Studio (outil R.1-03) quand Node est disponible.
if command -v node > /dev/null 2>&1 && [ -f "$(dirname "$0")/validation/studio-compare-restore.mjs" ]; then
  PORT_PG="${PGPORT:-5432}"
  node "$(dirname "$0")/validation/studio-compare-restore.mjs" --all \
    --a "postgresql://$USER:${PGPASSWORD:-}@$HOST:$PORT_PG/$SRC" --b "postgresql://$USER:${PGPASSWORD:-}@$HOST:$PORT_PG/$DST" \
    --out "$DIR/studio-compare-restore.md"
fi
echo "✅ restauration vérifiée ($FILE → $DST)"
