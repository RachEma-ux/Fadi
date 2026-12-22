-- Studio 05 / GeoData (22.12.2026) : seul un changement de contour d'une zone retire ce qui la cite.
-- `revision_contour` = révision de la zone à laquelle son contour a changé pour la dernière fois (création, géométrie,
-- réparation, état ou repère). Une référence à la révision R d'une zone vaut pour sa révision courante C si
-- revision_contour <= R <= C : le contour n'a pas changé depuis R (un renommage ou un texte changé ne compte pas).
-- Aucune copie de contour ni d'historique : un seul entier par zone, effacé avec elle (et avec son espace).
-- Reprise de l'existant : revision_contour = revision ; une référence à une révision passée reste « zone changée ».

ALTER TABLE geodata_zones ADD COLUMN IF NOT EXISTS revision_contour integer;

CREATE OR REPLACE FUNCTION geodata_zones_revision_contour() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.revision_contour IS NULL
     OR ST_AsEWKB(NEW.geom) IS DISTINCT FROM ST_AsEWKB(OLD.geom)
     OR NEW.geometrie_reparee IS DISTINCT FROM OLD.geometrie_reparee
     OR NEW.etat IS DISTINCT FROM OLD.etat OR NEW.crs IS DISTINCT FROM OLD.crs OR NEW.nature IS DISTINCT FROM OLD.nature
     OR NEW.revision < OLD.revision_contour THEN
    NEW.revision_contour := NEW.revision;
  ELSE
    NEW.revision_contour := OLD.revision_contour;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS geodata_zones_revision_contour ON geodata_zones;
CREATE TRIGGER geodata_zones_revision_contour BEFORE INSERT OR UPDATE ON geodata_zones
  FOR EACH ROW EXECUTE FUNCTION geodata_zones_revision_contour();

-- bd: reprise (une seule passe : zones dessinées ou importées à la main, quelques centaines par espace ; idempotent, ne
-- touche que les lignes sans revision_contour)
UPDATE geodata_zones SET revision_contour = revision WHERE revision_contour IS NULL;
