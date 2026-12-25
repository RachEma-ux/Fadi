-- SRC-173 (SRC-4e, SD-2 a) : lien attesté entre une version de couche et une version de relief.
--
-- Un lien est écrit seulement par un responsable de publication, avec un motif. Il n'est jamais déduit d'un titre, d'un
-- code ni d'une emprise. Il fige l'empreinte du fichier d'altitude relié : un fichier recalculé demande un nouveau lien.
-- Un lien se retire une seule fois, avec un motif, et sa ligne reste : l'historique se lit dans la table.
--
-- La fermeture d'un lien (version retirée ou remplacée, droit perdu, fichier différent) n'est pas écrite ici : elle est
-- évaluée à chaque lecture depuis l'état courant des deux versions, elle ne peut donc ni manquer ni être en retard.
--
-- Expand seul : table nouvelle, aucune table existante modifiée. Retour arrière : l'ancien code l'ignore.
CREATE TABLE geodata_versions_reliefs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  version_id text NOT NULL REFERENCES geodata_versions (id),
  terrain_version_id text NOT NULL REFERENCES geodata_terrain_versions (id),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  motif text NOT NULL CHECK (length(btrim(motif)) >= 10),
  relie_par text REFERENCES users (id) ON DELETE SET NULL,
  relie_le timestamptz NOT NULL DEFAULT now(),
  retire_par text REFERENCES users (id) ON DELETE SET NULL,
  retire_le timestamptz,
  motif_retrait text CHECK (length(btrim(motif_retrait)) >= 10),
  CONSTRAINT geodata_versions_reliefs_retrait_ck CHECK ((retire_le IS NULL) = (motif_retrait IS NULL)),
  CONSTRAINT geodata_versions_reliefs_retire_par_ck CHECK (retire_par IS NULL OR retire_le IS NOT NULL)
);
-- Un seul lien en vigueur par version de couche ; l'historique se lit par version, du plus récent au plus ancien.
CREATE UNIQUE INDEX geodata_versions_reliefs_actif_uq ON geodata_versions_reliefs (version_id) WHERE retire_le IS NULL;
CREATE INDEX geodata_versions_reliefs_version_idx ON geodata_versions_reliefs (version_id, id DESC);
CREATE INDEX geodata_versions_reliefs_terrain_idx ON geodata_versions_reliefs (terrain_version_id);

-- Une ligne ne change que deux fois : son retrait, et l'oubli de l'auteur quand son compte est supprimé.
CREATE FUNCTION geodata_garder_version_relief() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'geodata_version_relief_non_effacable' USING ERRCODE = '23514'; END IF;
  IF (NEW.id, NEW.version_id, NEW.terrain_version_id, NEW.empreinte, NEW.motif, NEW.relie_le)
       IS DISTINCT FROM (OLD.id, OLD.version_id, OLD.terrain_version_id, OLD.empreinte, OLD.motif, OLD.relie_le)
     OR (NEW.relie_par IS DISTINCT FROM OLD.relie_par AND NEW.relie_par IS NOT NULL)
     OR (OLD.retire_le IS NOT NULL AND (
       (NEW.retire_le, NEW.motif_retrait) IS DISTINCT FROM (OLD.retire_le, OLD.motif_retrait)
       OR (NEW.retire_par IS DISTINCT FROM OLD.retire_par AND NEW.retire_par IS NOT NULL))) THEN
    RAISE EXCEPTION 'geodata_version_relief_fige' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER geodata_versions_reliefs_gardes BEFORE UPDATE OR DELETE ON geodata_versions_reliefs
  FOR EACH ROW EXECUTE FUNCTION geodata_garder_version_relief();
