-- ASP-L11 : rattachement explicite d'un segment physique d'une source Sandbox (00) ou Dessin (01) à une révision
-- enregistrée d'une étude Studio 05. Le reçu fige la révision de l'étude, le producteur, la source et sa révision,
-- l'auteur de la source, l'objet, et le segment dans son repère et son unité natifs ; la source n'est jamais modifiée.
CREATE TABLE studio05_scenarios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  etude_id bigint NOT NULL,
  revision_etude integer NOT NULL CHECK (revision_etude > 0),
  producteur text NOT NULL CHECK (producteur IN ('00', '01')),
  source_id text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 200),
  revision_source text NOT NULL CHECK (length(revision_source) BETWEEN 1 AND 200),
  auteur_source text NOT NULL,
  objet_id text NOT NULL CHECK (length(objet_id) BETWEEN 1 AND 200),
  segment jsonb NOT NULL CHECK (jsonb_typeof(segment) = 'object'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (etude_id, revision_etude) REFERENCES studio05_etudes_versions(etude_id, revision) ON DELETE CASCADE,
  UNIQUE (etude_id, revision_etude, producteur, source_id, revision_source, objet_id)
);

-- Un reçu est immuable tant que son étude existe ; la purge du compte le supprime avec l'étude.
CREATE FUNCTION studio05_garder_scenario() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM studio05_etudes WHERE id = OLD.etude_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'studio05_scenario_immuable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER studio05_scenario_garde
  BEFORE UPDATE OR DELETE ON studio05_scenarios
  FOR EACH ROW EXECUTE FUNCTION studio05_garder_scenario();
