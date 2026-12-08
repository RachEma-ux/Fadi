CREATE TABLE studio05_scenarios (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  etude_id bigint NOT NULL,
  revision_etude integer NOT NULL,
  producteur text NOT NULL CHECK (producteur IN ('00','01')),
  source_id text NOT NULL,
  revision_source text NOT NULL,
  auteur_source text NOT NULL,
  objet_id text NOT NULL,
  segment jsonb NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (etude_id, revision_etude) REFERENCES studio05_etudes_versions(etude_id,revision) ON DELETE CASCADE,
  UNIQUE (etude_id, revision_etude, producteur, source_id, revision_source, objet_id)
);
