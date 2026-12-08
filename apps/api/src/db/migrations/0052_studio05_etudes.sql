-- Migration additive. L’image précédente ignore ces tables.
CREATE TABLE studio05_etudes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  creation_id uuid,
  archivee boolean NOT NULL DEFAULT false,
  UNIQUE (utilisateur_id, creation_id)
);
CREATE INDEX studio05_etudes_utilisateur_idx ON studio05_etudes(utilisateur_id, id);
CREATE TABLE studio05_etudes_versions (
  etude_id bigint NOT NULL REFERENCES studio05_etudes(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision > 0),
  configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
  enregistre_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etude_id, revision)
);
CREATE TABLE studio05_catalogues_versions (
  import_ordre bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  catalogue_id text NOT NULL,
  revision text NOT NULL,
  geodata_version_id text NOT NULL REFERENCES geodata_versions(id),
  fichier_chemin text NOT NULL REFERENCES geodata_fichiers(chemin),
  catalogue jsonb NOT NULL CHECK (jsonb_typeof(catalogue) = 'object'),
  PRIMARY KEY (catalogue_id, revision)
);
CREATE INDEX studio05_catalogues_version_idx ON studio05_catalogues_versions(geodata_version_id);
CREATE INDEX studio05_catalogues_fichier_idx ON studio05_catalogues_versions(fichier_chemin);
