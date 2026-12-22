-- Assistant intégré, migration 0067 attribuée par le visa #7877827649. Index sur la table créée dans ce fichier uniquement.
-- Aucune configuration, aucun secret, aucune donnée de démonstration amorcés.
CREATE TABLE sandbox_assistant_reglages (
  singleton boolean PRIMARY KEY CHECK (singleton),
  revision uuid NOT NULL,
  service_id text NOT NULL CHECK (service_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  plafond_centimes integer NOT NULL CHECK (plafond_centimes >= 0),
  devise text NOT NULL CHECK (devise ~ '^[A-Z]{3}$'),
  retention_minutes integer NOT NULL CHECK (retention_minutes BETWEEN 1 AND 5256000)
);

CREATE TABLE sandbox_assistant_projets (
  projet_id text PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  revision uuid NOT NULL,
  interdit boolean NOT NULL
);

-- Un aperçu au plus par compte/Planche. Aucun texte ni résultat persisté ; révision, session et contenu sont liés
-- à l'autorisation éphémère par une empreinte. L'identifiant opaque n'est gardé que sous forme d'empreinte.
CREATE TABLE sandbox_assistant_consentements (
  proprietaire_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  planche_id text NOT NULL,
  projet_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  identite text NOT NULL UNIQUE CHECK (identite ~ '^[0-9a-f]{64}$'),
  session_id text NOT NULL CHECK (session_id ~ '^[0-9a-f]{64}$'),
  engagement text NOT NULL CHECK (engagement ~ '^[0-9a-f]{64}$'),
  expire_le timestamptz NOT NULL,
  PRIMARY KEY (proprietaire_id, planche_id),
  FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches(proprietaire_id, id) ON DELETE CASCADE
);
CREATE INDEX sandbox_assistant_consentements_expire_idx ON sandbox_assistant_consentements (expire_le);
CREATE INDEX sandbox_assistant_consentements_projet_idx ON sandbox_assistant_consentements (projet_id);
