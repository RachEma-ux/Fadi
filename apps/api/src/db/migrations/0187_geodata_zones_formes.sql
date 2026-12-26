-- PLA-517 : forme d'une zone avant son changement, gardée quand un diagramme la cite. Sans elle, une composition
-- enregistrée sur l'ancienne forme ne peut plus être montrée telle qu'elle était.
--
-- Une ligne vaut pour les révisions `revision_debut` à `revision_fin` de la zone (un renommage ne change pas la forme,
-- 0183). Rien n'est gardé sans diagramme : une forme que personne ne cite disparaît comme avant.
-- La forme gardée est privée au même espace que sa zone et part avec elle (CASCADE : zone, espace ou compte supprimé).
-- Les formes remplacées avant cette migration ne sont pas reconstituées : la lecture les dit non conservées.
--
-- Déclencheur plutôt que code : toute écriture de la zone est couverte, y compris celles de l'ancienne version de
-- l'application pendant un déploiement. Un enregistrement de diagramme verrouille sa zone (FOR SHARE) : il est vu ici.
-- Dépend de 0183 (`revision_geometrie`). Expand seul ; retour arrière : l'ancien code ignore la table.
CREATE TABLE geodata_zones_formes (
  zone_id text NOT NULL REFERENCES geodata_zones(id) ON DELETE CASCADE,
  revision_debut integer NOT NULL CHECK (revision_debut > 0),
  revision_fin integer NOT NULL,
  geom geometry(Geometry, 4326) NOT NULL,
  geometrie_reparee boolean NOT NULL,
  PRIMARY KEY (zone_id, revision_debut),
  CHECK (revision_fin >= revision_debut)
);

CREATE FUNCTION geodata_zones_garder_forme() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  debut integer := coalesce(OLD.revision_geometrie, OLD.revision);
BEGIN
  INSERT INTO geodata_zones_formes (zone_id, revision_debut, revision_fin, geom, geometrie_reparee)
  SELECT OLD.id, debut, OLD.revision, OLD.geom, OLD.geometrie_reparee
  WHERE OLD.revision >= debut AND EXISTS (
    SELECT 1 FROM geodata_diagrammes d
    WHERE d.espace_id = OLD.espace_id AND d.zone_id = OLD.id
      AND CASE WHEN jsonb_typeof(d.definition #> '{demande,zone,revision}') = 'number'
        THEN (d.definition #>> '{demande,zone,revision}')::numeric BETWEEN debut AND OLD.revision ELSE false END)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

-- Comparaison octet par octet : pg_restore relit cette condition sans search_path, où l'opérateur « = » de PostGIS est ambigu.
CREATE TRIGGER geodata_zones_formes_gardees
  AFTER UPDATE ON geodata_zones
  FOR EACH ROW WHEN (OLD.geom::bytea IS DISTINCT FROM NEW.geom::bytea)
  EXECUTE FUNCTION geodata_zones_garder_forme();
