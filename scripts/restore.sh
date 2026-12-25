#!/bin/sh
# Restauration d'une sauvegarde Fadi dans une base (vide ou existante : les tables sont recréées), avec ses propriétaires
# et ses droits : l'application se connecte en fadi_app, une base restaurée sans eux lui est fermée.
# Usage : restore.sh <hôte> <utilisateur> <base> <fichier.dump> [<fichier des rôles.sql>]   (PGPASSWORD dans l'environnement)
#         restore.sh --url <url de la base> <fichier.dump> [<fichier des rôles.sql>]
#         restore.sh --controler-droits <hôte> <utilisateur> <base>                          (contrôle seul, rien n'est écrit)
# L'utilisateur est le super-utilisateur du serveur. Le fichier des rôles est celui que `backup.sh` écrit à côté du dump
# (fadi-roles-<horodatage>.sql, sans aucun mot de passe) ; il est pris là s'il n'est pas donné, et n'est nécessaire que si
# les rôles n'existent pas encore sur ce serveur. Les mots de passe se posent ensuite, par la migration.
# RESTORE_JOBS : tables restaurées en parallèle (1 par défaut).
# Procédure complète (arrêt de l'application, vérification) : docs/deploiement.md.
set -eu
die() { echo "❌ $*" >&2; exit 1; }
sql() { psql -d "$CIBLE" -XqtA -v ON_ERROR_STOP=1 "$@"; }

# Propriétaires et droits des rôles fadi_* (D-7). Une base d'un seul rôle (développement) n'a rien à contrôler. Seul le
# journal des migrations (admin.schema_applications) reste fermé à fadi_app.
controler_droits() {
  manque="$(sql -c "
    WITH t AS (SELECT c.oid, n.nspname || '.' || c.relname AS nom, pg_get_userbyid(c.relowner) AS proprietaire
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'auth', 'admin') AND c.relkind = 'r'
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e'))
    SELECT string_agg(m, ' ; ') FROM (
      SELECT 'aucune table' AS m WHERE NOT EXISTS (SELECT 1 FROM t)
      UNION ALL SELECT count(*) || ' tables hors de fadi_owner, dont ' || min(nom) FROM t WHERE proprietaire <> 'fadi_owner' HAVING count(*) > 0
      UNION ALL SELECT count(*) || ' tables fermées à fadi_app, dont ' || min(nom) FROM t WHERE nom <> 'admin.schema_applications' AND NOT has_table_privilege('fadi_app', oid, 'SELECT') HAVING count(*) > 0
      UNION ALL SELECT 'schéma ' || s || ' fermé à fadi_app' FROM unnest(ARRAY['public', 'auth', 'admin']) s WHERE NOT has_schema_privilege('fadi_app', s, 'USAGE')
      UNION ALL SELECT 'fadi_owner ne peut pas créer dans public : la migration échouerait' WHERE NOT has_schema_privilege('fadi_owner', 'public', 'CREATE')) x")"
  [ -z "$manque" ] || die "droits perdus : $manque"
  echo "✓ propriétaires et droits présents (fadi_owner, fadi_app)"
}

if [ "${1:-}" = --controler-droits ]; then
  CIBLE="host=$2 user=$3 dbname=$4"; controler_droits; exit 0
fi
if [ "${1:-}" = --url ]; then CIBLE="$2"; shift 2; else CIBLE="host=$1 user=$2 dbname=$3"; shift 3; fi
FILE="$1"
[ -r "$FILE" ] || die "sauvegarde illisible : $FILE"
nom="$(basename "$FILE" .dump)"
ROLES="${2:-$(dirname "$FILE")/fadi-roles-${nom#fadi-}.sql}"
[ -z "${2:-}" ] || [ -s "$ROLES" ] || die "fichier des rôles absent ou vide : $ROLES"

liste="$(pg_restore --list "$FILE")" || die "sauvegarde illisible par pg_restore : $FILE"
droits=0; case "$liste" in *" fadi_owner"*) droits=1 ;; esac

# 1. Rôles, avant toute écriture dans la base : propriétaires et droits du dump les désignent.
if [ "$droits" = 1 ]; then
  if [ -s "$ROLES" ]; then
    # Aucun mot de passe n'est attendu ici, et la ligne fautive n'est pas affichée.
    ! grep -qi password "$ROLES" || die "le fichier des rôles contient un mot de passe : refusé ($ROLES)"
    ! grep -qvE '^(CREATE ROLE fadi_[a-z_]+;|ALTER ROLE fadi_[a-z_]+ .*;|GRANT fadi_[a-z_]+ TO fadi_[a-z_]+.*;)$' "$ROLES" || die "instruction inattendue dans le fichier des rôles ($ROLES)"
    # Un rôle déjà présent est gardé, avec son mot de passe.
    sed -E "s/^CREATE ROLE (fadi_[a-z_]+);\$/SELECT 'CREATE ROLE \\1' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '\\1') \\\\gexec/" "$ROLES" | sql -f - || die "rôles non chargés"
    echo "✓ rôles présents ($(basename "$ROLES"))"
  fi
  absents="$(sql -c "SELECT string_agg(r, ', ') FROM unnest(ARRAY['fadi_owner', 'fadi_app', 'fadi_migrator', 'fadi_retention', 'fadi_backup']) r WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r)")"
  [ -z "$absents" ] || die "rôles absents de ce serveur : $absents. Donner le fichier fadi-roles-<horodatage>.sql de la sauvegarde ; rien n'est restauré"
fi

# 2. PostGIS : l'extension doit exister dans la base cible (super-utilisateur) ; si elle y est déjà, rien n'est fait.
sql -c "SET client_min_messages = warning; CREATE EXTENSION IF NOT EXISTS postgis" || echo "postgis : extension non créée par ce rôle (déjà présente ?)"

# 3. Contenu, propriétaires et droits.
pg_restore -d "$CIBLE" --clean --if-exists --exit-on-error -j "${RESTORE_JOBS:-1}" "$FILE"
[ "$droits" = 0 ] || controler_droits
echo "restauration terminée depuis $FILE"
