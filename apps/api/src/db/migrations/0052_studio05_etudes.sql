-- ASP-L02 : données d'études autonomes, sans projet ni registre GeoData parallèle.
CREATE TABLE studio05_etudes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  creation_id uuid NOT NULL,
  archivee boolean NOT NULL DEFAULT false,
  UNIQUE (utilisateur_id, creation_id)
);

CREATE INDEX studio05_etudes_utilisateur_idx ON studio05_etudes(utilisateur_id, id);

CREATE TABLE studio05_etudes_versions (
  etude_id bigint NOT NULL REFERENCES studio05_etudes(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  requete_id uuid NOT NULL,
  configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  enregistre_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etude_id, revision),
  UNIQUE (etude_id, requete_id)
);

-- Une association à la version du registre canonique, sans copie de la source.
CREATE TABLE studio05_etudes_sources (
  etude_id bigint NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  version_id text NOT NULL REFERENCES geodata_versions(id),
  empreinte text NOT NULL,
  PRIMARY KEY (etude_id, revision, version_id),
  UNIQUE (etude_id, revision, position),
  FOREIGN KEY (etude_id, revision) REFERENCES studio05_etudes_versions(etude_id, revision) ON DELETE CASCADE
);

CREATE INDEX studio05_etudes_sources_version_idx ON studio05_etudes_sources(version_id);

-- Survit à la restauration des droits du rôle applicatif.
CREATE FUNCTION studio05_refuser_modification_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Une révision d''étude Studio 05 et ses références sont immuables.';
END;
$$;

CREATE TRIGGER studio05_version_immuable
  BEFORE UPDATE ON studio05_etudes_versions
  FOR EACH ROW EXECUTE FUNCTION studio05_refuser_modification_revision();

CREATE TRIGGER studio05_source_immuable
  BEFORE UPDATE ON studio05_etudes_sources
  FOR EACH ROW EXECUTE FUNCTION studio05_refuser_modification_revision();
