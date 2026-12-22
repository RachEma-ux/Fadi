-- Recette ASP-L11 sur une base jetable migrée (npm run db:migrate), exécutée avec psql -v ON_ERROR_STOP=1 en rôle
-- d'administration. Vérifie l'unicité du reçu, la révision d'étude existante, l'immuabilité et la purge du compte.
INSERT INTO users (id, email, password_hash) VALUES ('recette-l11', 'recette-l11@example.invalid', 'x');
INSERT INTO studio05_etudes (utilisateur_id, revision, creation_id) VALUES ('recette-l11', 1, gen_random_uuid());
INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
  SELECT id, 1, gen_random_uuid(), '{"references": []}', 0 FROM studio05_etudes WHERE utilisateur_id = 'recette-l11';

SET ROLE fadi_app;
INSERT INTO studio05_scenarios (etude_id, revision_etude, producteur, source_id, revision_source, objet_id, segment, auteur_source)
  SELECT id, 1, '00', 'planche', '2', 'e1', '{"id": "e1"}', 'recette-l11' FROM studio05_etudes WHERE utilisateur_id = 'recette-l11';
INSERT INTO studio05_scenarios (etude_id, revision_etude, producteur, source_id, revision_source, objet_id, segment, auteur_source)
  SELECT id, 1, '00', 'planche', '2', 'e1', '{"id": "e1"}', 'recette-l11' FROM studio05_etudes WHERE utilisateur_id = 'recette-l11'
  ON CONFLICT DO NOTHING;
DO $$
DECLARE etude bigint := (SELECT id FROM studio05_etudes WHERE utilisateur_id = 'recette-l11');
BEGIN
  IF (SELECT count(*) FROM studio05_scenarios WHERE etude_id = etude) <> 1 THEN RAISE EXCEPTION 'doublon de reçu'; END IF;
  BEGIN
    INSERT INTO studio05_scenarios (etude_id, revision_etude, producteur, source_id, revision_source, objet_id, segment, auteur_source)
      VALUES (etude, 3, '00', 'planche', '2', 'e1', '{}', 'recette-l11');
    RAISE EXCEPTION 'révision d’étude absente acceptée';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO studio05_scenarios (etude_id, revision_etude, producteur, source_id, revision_source, objet_id, segment, auteur_source)
      VALUES (etude, 1, '02', 'planche', '2', 'e2', '{}', 'recette-l11');
    RAISE EXCEPTION 'producteur inconnu accepté';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE studio05_scenarios SET objet_id = 'autre' WHERE etude_id = etude;
    RAISE EXCEPTION 'reçu modifié';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    DELETE FROM studio05_scenarios WHERE etude_id = etude;
    RAISE EXCEPTION 'reçu supprimé';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
RESET ROLE;

-- Purge du compte : l'étude, ses versions et ses reçus partent ensemble.
DELETE FROM users WHERE id = 'recette-l11';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM studio05_scenarios s LEFT JOIN studio05_etudes e ON e.id = s.etude_id WHERE e.id IS NULL) THEN
    RAISE EXCEPTION 'reçu orphelin après purge';
  END IF;
END $$;
SELECT 'recette ASP-L11 : unicité, révision existante, producteur, immuabilité, purge — OK', version();
