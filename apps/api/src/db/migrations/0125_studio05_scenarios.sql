-- ASP-L11 : rattachement explicite d'un segment physique d'une source Sandbox (00) ou Dessin (01) à une révision
-- enregistrée d'une étude Studio 05. Le reçu fige la révision de l'étude, le producteur, la source, son incarnation
-- (planche seulement : une planche recréée sous le même identifiant est une autre source) et sa révision, l'auteur de
-- la source, l'objet, et le segment dans son repère et son unité natifs ; la source n'est jamais modifiée.
CREATE TABLE studio05_scenarios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  etude_id bigint NOT NULL,
  revision_etude integer NOT NULL,
  producteur text NOT NULL,
  source_id text NOT NULL,
  incarnation_source uuid,
  revision_source text NOT NULL,
  auteur_source text, -- NULL : compte de l'auteur anonymisé
  objet_id text NOT NULL,
  segment jsonb NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT studio05_scenarios_revision_fk
    FOREIGN KEY (etude_id, revision_etude) REFERENCES studio05_etudes_versions(etude_id, revision) ON DELETE CASCADE,
  CONSTRAINT studio05_scenarios_source_uq UNIQUE NULLS NOT DISTINCT
    (etude_id, revision_etude, producteur, source_id, incarnation_source, revision_source, objet_id),
  CONSTRAINT studio05_scenarios_bornes_ck CHECK (
    length(source_id) BETWEEN 1 AND 200 AND length(revision_source) BETWEEN 1 AND 200
    AND (auteur_source IS NULL OR length(auteur_source) BETWEEN 1 AND 200) AND length(objet_id) BETWEEN 1 AND 200
  ),
  CONSTRAINT studio05_scenarios_source_ck CHECK ((
    (producteur = '00' AND incarnation_source IS NOT NULL AND revision_source ~ '^[1-9][0-9]{0,9}$')
    OR (producteur = '01' AND incarnation_source IS NULL)
  ) IS TRUE),
  -- Deux points finis et distincts, en mètres, dans le repère du producteur, sans aucune autre clé.
  CONSTRAINT studio05_scenarios_segment_ck CHECK ((
    jsonb_typeof(segment) = 'object'
    AND segment - ARRAY['id', 'repere', 'unite', 'debut', 'fin'] = '{}'::jsonb
    AND jsonb_typeof(segment->'id') = 'string'
    AND segment->>'id' = objet_id
    AND segment->>'unite' = 'm'
    AND jsonb_typeof(segment->'debut') = 'object'
    AND jsonb_typeof(segment->'fin') = 'object'
    AND jsonb_typeof(segment->'debut'->'x') = 'number'
    AND jsonb_typeof(segment->'debut'->'y') = 'number'
    AND jsonb_typeof(segment->'fin'->'x') = 'number'
    AND jsonb_typeof(segment->'fin'->'y') = 'number'
    AND segment->'debut' <> segment->'fin'
    AND (
      (producteur = '00' AND segment->>'repere' = 'local-3d'
        AND jsonb_typeof(segment->'debut'->'z') = 'number'
        AND jsonb_typeof(segment->'fin'->'z') = 'number'
        AND (segment->'debut') - ARRAY['x', 'y', 'z'] = '{}'::jsonb
        AND (segment->'fin') - ARRAY['x', 'y', 'z'] = '{}'::jsonb)
      OR (producteur = '01' AND segment->>'repere' = 'local-2d'
        AND (segment->'debut') - ARRAY['x', 'y'] = '{}'::jsonb
        AND (segment->'fin') - ARRAY['x', 'y'] = '{}'::jsonb)
    )
  ) IS TRUE)
);

-- Un reçu est immuable tant que son étude existe ; la suppression de l'étude l'emporte. Une seule modification est
-- admise : l'effacement de l'identifiant de l'auteur de la source, quand son compte est anonymisé.
CREATE FUNCTION studio05_garder_scenario() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM studio05_etudes WHERE id = OLD.etude_id) THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.auteur_source IS NOT NULL AND NEW.auteur_source IS NULL
    AND to_jsonb(NEW) - 'auteur_source' = to_jsonb(OLD) - 'auteur_source' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'studio05_scenario_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_scenario_garde
  BEFORE UPDATE OR DELETE ON studio05_scenarios
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_scenario();
