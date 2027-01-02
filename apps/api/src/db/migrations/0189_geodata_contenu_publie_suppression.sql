-- GWS-343 : le contenu d'une version publiée ou retirée ne s'efface plus par une suppression directe. Les déclencheurs
-- d'init.sql (geodata_contenu_fige) couvrent INSERT et UPDATE ; la version elle-même est déjà gardée.
--
-- Restent permis : effacer une version en préparation, et les cascades. Quand une version (d'un espace privé effacé avec
-- son compte) ou une couche en préparation part, ses lignes suivent : le parent n'existe plus au moment du contrôle.
-- Un contrôle par instruction, pas par ligne : une version compte des centaines de milliers de valeurs.
--
-- Même garde pour le détour : rattacher une ligne d'une version publiée à une version en préparation, pour l'effacer
-- ensuite. Le déclencheur existant ne regarde que le nouveau parent.
--
-- Expand seul : aucune ligne lue ni modifiée. Aucun code n'efface ces lignes aujourd'hui. Noms nouveaux : init.sql
-- réappliqué ne les défait pas. Retour arrière : l'ancien code fonctionne sans changement.
CREATE OR REPLACE FUNCTION geodata_contenu_publie_garder_suppression() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  publie boolean;
BEGIN
  IF TG_TABLE_NAME = 'geodata_valeurs' THEN
    SELECT EXISTS (SELECT 1 FROM (SELECT DISTINCT indicateur_id FROM anciennes) a
      JOIN public.geodata_indicateurs i ON i.id = a.indicateur_id
      JOIN public.geodata_couches c ON c.id = i.couche_id
      JOIN public.geodata_versions v ON v.id = c.version_id WHERE v.etat <> 'preparation') INTO publie;
  ELSIF TG_TABLE_NAME IN ('geodata_objets', 'geodata_indicateurs', 'geodata_rasters') THEN
    SELECT EXISTS (SELECT 1 FROM (SELECT DISTINCT couche_id FROM anciennes) a
      JOIN public.geodata_couches c ON c.id = a.couche_id
      JOIN public.geodata_versions v ON v.id = c.version_id WHERE v.etat <> 'preparation') INTO publie;
  ELSE
    SELECT EXISTS (SELECT 1 FROM (SELECT DISTINCT version_id FROM anciennes) a
      JOIN public.geodata_versions v ON v.id = a.version_id WHERE v.etat <> 'preparation') INTO publie;
  END IF;
  IF publie THEN RAISE EXCEPTION 'geodata_contenu_fige'; END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER geodata_couches_no_delete AFTER DELETE ON geodata_couches
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_objets_no_delete AFTER DELETE ON geodata_objets
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_indicateurs_no_delete AFTER DELETE ON geodata_indicateurs
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_valeurs_no_delete AFTER DELETE ON geodata_valeurs
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_rasters_no_delete AFTER DELETE ON geodata_rasters
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_douars_no_delete AFTER DELETE ON geodata_douars
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_concepts_no_delete AFTER DELETE ON geodata_concepts
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_tableaux_bord_no_delete AFTER DELETE ON geodata_tableaux_bord
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();
CREATE TRIGGER geodata_prix_agregats_no_delete AFTER DELETE ON geodata_prix_agregats_publies
  REFERENCING OLD TABLE AS anciennes FOR EACH STATEMENT EXECUTE FUNCTION geodata_contenu_publie_garder_suppression();

-- Ancien parent introuvable : etat_ancien est NULL, la comparaison aussi, et le rattachement passe. C'est voulu : comme à
-- la suppression, une ligne dont le parent est déjà parti (cascade) n'appartient plus à une version publiée.
CREATE OR REPLACE FUNCTION geodata_contenu_publie_garder_parent() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  etat_ancien text;
BEGIN
  IF TG_TABLE_NAME = 'geodata_valeurs' THEN
    SELECT v.etat INTO etat_ancien FROM public.geodata_indicateurs i JOIN public.geodata_couches c ON c.id = i.couche_id
      JOIN public.geodata_versions v ON v.id = c.version_id WHERE i.id = OLD.indicateur_id;
  ELSIF TG_TABLE_NAME IN ('geodata_objets', 'geodata_indicateurs', 'geodata_rasters') THEN
    SELECT v.etat INTO etat_ancien FROM public.geodata_couches c JOIN public.geodata_versions v ON v.id = c.version_id WHERE c.id = OLD.couche_id;
  ELSE
    SELECT v.etat INTO etat_ancien FROM public.geodata_versions v WHERE v.id = OLD.version_id;
  END IF;
  IF etat_ancien <> 'preparation' THEN RAISE EXCEPTION 'geodata_contenu_fige'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER geodata_couches_parent_fige BEFORE UPDATE OF version_id ON geodata_couches
  FOR EACH ROW WHEN (OLD.version_id IS DISTINCT FROM NEW.version_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_objets_parent_fige BEFORE UPDATE OF couche_id ON geodata_objets
  FOR EACH ROW WHEN (OLD.couche_id IS DISTINCT FROM NEW.couche_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_indicateurs_parent_fige BEFORE UPDATE OF couche_id ON geodata_indicateurs
  FOR EACH ROW WHEN (OLD.couche_id IS DISTINCT FROM NEW.couche_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_valeurs_parent_fige BEFORE UPDATE OF indicateur_id ON geodata_valeurs
  FOR EACH ROW WHEN (OLD.indicateur_id IS DISTINCT FROM NEW.indicateur_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_rasters_parent_fige BEFORE UPDATE OF couche_id ON geodata_rasters
  FOR EACH ROW WHEN (OLD.couche_id IS DISTINCT FROM NEW.couche_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_douars_parent_fige BEFORE UPDATE OF version_id ON geodata_douars
  FOR EACH ROW WHEN (OLD.version_id IS DISTINCT FROM NEW.version_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_concepts_parent_fige BEFORE UPDATE OF version_id ON geodata_concepts
  FOR EACH ROW WHEN (OLD.version_id IS DISTINCT FROM NEW.version_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_tableaux_bord_parent_fige BEFORE UPDATE OF version_id ON geodata_tableaux_bord
  FOR EACH ROW WHEN (OLD.version_id IS DISTINCT FROM NEW.version_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
CREATE TRIGGER geodata_prix_agregats_parent_fige BEFORE UPDATE OF version_id ON geodata_prix_agregats_publies
  FOR EACH ROW WHEN (OLD.version_id IS DISTINCT FROM NEW.version_id) EXECUTE FUNCTION geodata_contenu_publie_garder_parent();
