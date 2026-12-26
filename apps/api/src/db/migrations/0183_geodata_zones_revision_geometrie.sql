-- R1-063 : révision à laquelle la forme d'une zone a changé pour la dernière fois. `revision` monte à chaque enregistrement,
-- renommage compris ; cette colonne permet de ne pas prendre un changement de nom pour un changement de zone.
-- NULL : la forme n'a pas été suivie avant cette migration ; la lecture se rabat alors sur `revision`, comme aujourd'hui.
-- Au premier enregistrement suivant sans changement de forme, la révision d'avant l'enregistrement est retenue.
--
-- Déclencheur plutôt que code : toute écriture de la zone est couverte, y compris celles de l'ancienne version de
-- l'application pendant un déploiement. La comparaison est exacte : une forme réécrite à l'identique n'a pas changé, le
-- moindre écart de coordonnée compte comme un changement.
--
-- Expand seul : colonne facultative sans défaut, aucune réécriture, aucune reprise. Retour arrière : l'ancien code l'ignore.
ALTER TABLE geodata_zones ADD COLUMN revision_geometrie integer;

CREATE FUNCTION geodata_zones_suivre_geometrie() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.geom IS DISTINCT FROM OLD.geom THEN
    NEW.revision_geometrie := NEW.revision;
  ELSIF NEW.revision_geometrie IS NULL THEN
    NEW.revision_geometrie := OLD.revision;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER geodata_zones_revision_geometrie
  BEFORE UPDATE ON geodata_zones
  FOR EACH ROW EXECUTE FUNCTION geodata_zones_suivre_geometrie();
