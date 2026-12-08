CREATE TABLE studio05_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  etude_id bigint NOT NULL,
  revision integer NOT NULL,
  auteur text NOT NULL REFERENCES users(id),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  rapport jsonb NOT NULL,
  publie_le timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(etude_id,revision) REFERENCES studio05_etudes_versions(etude_id,revision),
  UNIQUE(etude_id,revision,empreinte)
);
CREATE TABLE studio05_envois (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication uuid NOT NULL REFERENCES studio05_publications(id),
  destinataire text NOT NULL REFERENCES users(id),
  module text NOT NULL CHECK(module IN ('06','Parcours','00/01','04')),
  transmis_le timestamptz NOT NULL DEFAULT now(),
  recu_le timestamptz,
  UNIQUE(publication,destinataire,module)
);
CREATE INDEX studio05_envois_destinataire_idx ON studio05_envois(destinataire);
CREATE FUNCTION studio05_publication_figee() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable studio05 publication'; END $$;
CREATE TRIGGER studio05_publication_figee BEFORE UPDATE OR DELETE ON studio05_publications
  FOR EACH ROW EXECUTE FUNCTION studio05_publication_figee();
