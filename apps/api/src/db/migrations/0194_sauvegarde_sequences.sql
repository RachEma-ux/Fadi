-- Sauvegarde : `fadi_backup` lit aussi les séquences créées par les migrations. `init.sql` lui ouvre les séquences qui
-- existent à ce moment et les tables à venir, pas les séquences à venir : sur une base neuve, celles des migrations lui
-- restaient fermées et `pg_dump` s'arrêtait à la première. Retour arrière : aucun à prévoir, ce ne sont que des lectures.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fadi_backup') THEN
    GRANT SELECT ON ALL SEQUENCES IN SCHEMA public, auth, admin TO fadi_backup;
    -- Exécutée par le propriétaire du schéma : vaut pour tout ce que les migrations suivantes créeront.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public, auth, admin GRANT SELECT ON SEQUENCES TO fadi_backup;
  END IF;
END $$;
