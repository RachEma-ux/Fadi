-- ASP, Comparer, lot A : contours des variantes conservés avec une comparaison enregistrée. GeoData ne garde que la géométrie courante
-- d'une zone ; la copie permet de redessiner l'ancienne révision. Une seule par étude, zone et révision.
-- La copie vit moins longtemps que l'étude et que la zone : elle part avec l'une ou l'autre, et dès l'archivage de la zone.
-- Aucune reprise des comparaisons déjà enregistrées. Retour arrière : l'ancien code ne lit pas cette table.
CREATE TABLE studio05_contours (
  etude_id bigint NOT NULL REFERENCES studio05_etudes(id) ON DELETE CASCADE,
  zone_id text NOT NULL REFERENCES geodata_zones(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  geom geometry(Geometry, 4326) NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etude_id, zone_id, revision)
);

CREATE INDEX studio05_contours_zone_id_idx ON studio05_contours(zone_id);

CREATE FUNCTION studio05_garder_contour() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'studio05_contour_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_contour_garde
  BEFORE UPDATE ON studio05_contours
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_contour();

-- Zone archivée : ses copies sont effacées de toutes les études. GeoData ne connaît pas Studio 05 ; ce déclencheur seul les relie.
CREATE FUNCTION studio05_effacer_contours() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM studio05_contours WHERE zone_id = NEW.id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER studio05_contours_zone_archivee
  AFTER UPDATE OF etat ON geodata_zones
  FOR EACH ROW WHEN (NEW.etat = 'archivee' AND OLD.etat IS DISTINCT FROM NEW.etat)
  EXECUTE FUNCTION studio05_effacer_contours();
