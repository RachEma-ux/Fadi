-- ASP-L14a (Studio 05) : rattachement d'une étude de site à un projet, préalable de sa publication et de sa remise K5.
--
-- Décision de Roch (21.12.2026), reprise de Studio 06 : seule une étude rattachée à un projet se transmet au Parcours.
-- La configuration d'une étude reste sans projet (la clé `projectId` y est réservée, `lireConfigurationStudio05`) : le
-- rattachement est une colonne de l'étude, posée une fois par son propriétaire (droit d'écriture sur le projet, relu
-- par le serveur) et immuable ensuite. Pas de clé étrangère, comme pour Studio 06 : la suppression du projet n'est pas
-- bloquée ; le serveur efface les études rattachées dans la transaction qui supprime le projet, et la garde de l'étude
-- admet désormais cette suppression une fois le projet disparu (révisions, sources et publications en cascade).
ALTER TABLE studio05_etudes ADD COLUMN projet_id text;

CREATE FUNCTION studio05_garder_rattachement() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD.projet_id IS NOT NULL AND NEW.projet_id IS DISTINCT FROM OLD.projet_id THEN
    RAISE EXCEPTION 'studio05_rattachement_immuable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER studio05_rattachement_garde
  BEFORE UPDATE OF projet_id ON studio05_etudes
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_rattachement();

CREATE OR REPLACE FUNCTION studio05_garder_etude() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.utilisateur_id IS DISTINCT FROM OLD.utilisateur_id THEN
      RAISE EXCEPTION 'studio05_proprietaire_immuable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.projet_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM projects WHERE id = OLD.projet_id) THEN
    RETURN OLD;
  END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = OLD.utilisateur_id) THEN
    RAISE EXCEPTION 'studio05_etude_a_archiver' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;
