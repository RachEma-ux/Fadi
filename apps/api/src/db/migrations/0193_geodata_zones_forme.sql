-- A04 : forme déclarée d'une zone d'étude (cercle : centre et rayon ; rectangle : centre et côtés). Le contour en est tiré
-- à l'enregistrement ; la forme garde les dimensions saisies, qu'un polygone ne permet pas de relire avec certitude.
-- NULL : zone dessinée, importée ou créée avant cette migration. Rien n'est déduit des contours existants.
--
-- Déclencheur plutôt que code : si le contour change sans que la forme change (ancienne version de l'application pendant
-- un déploiement, contour remplacé), la forme ne décrit plus la zone et s'efface.
--
-- Expand seul : colonne facultative sans défaut, aucune réécriture, aucune reprise. Retour arrière : l'ancien code l'ignore.
ALTER TABLE geodata_zones ADD COLUMN forme jsonb;
ALTER TABLE geodata_zones
  ADD CONSTRAINT geodata_zones_forme_ck CHECK (forme IS NULL OR (nature = 'zone' AND coalesce(forme ->> 'type', '') IN ('cercle', 'rectangle'))) NOT VALID;

CREATE FUNCTION geodata_zones_effacer_forme_perimee() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  NEW.forme := NULL;
  RETURN NEW;
END;
$$;

-- Comparaison octet par octet : pg_restore relit cette condition sans search_path, où l'opérateur « = » de PostGIS est ambigu.
CREATE TRIGGER geodata_zones_forme_suivie
  BEFORE UPDATE ON geodata_zones
  FOR EACH ROW WHEN (NEW.forme IS NOT NULL AND NEW.forme IS NOT DISTINCT FROM OLD.forme AND OLD.geom::bytea IS DISTINCT FROM NEW.geom::bytea)
  EXECUTE FUNCTION geodata_zones_effacer_forme_perimee();
