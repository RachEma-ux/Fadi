-- C2 D6. Index PDF émis immuable. Le numéro de migration doit être arbitré avant intégration.
CREATE TABLE sandbox_feuille_editions (
  ordre bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proprietaire_id text NOT NULL,
  planche_id text NOT NULL,
  feuille_id text NOT NULL,
  indice text NOT NULL CHECK (char_length(indice) BETWEEN 1 AND 10),
  tentative text NOT NULL,
  version_planche integer NOT NULL,
  organisation_id text REFERENCES organizations(id) ON DELETE CASCADE,
  jeton text NOT NULL UNIQUE,
  jeton_courant text NOT NULL,
  nom text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  instantane jsonb NOT NULL,
  pdf bytea NOT NULL CHECK (octet_length(pdf) BETWEEN 1 AND 5242880),
  cree_le timestamptz NOT NULL DEFAULT now(),
  revoque_le timestamptz,
  FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches (proprietaire_id, id) ON DELETE CASCADE,
  UNIQUE (proprietaire_id, planche_id, feuille_id, indice),
  UNIQUE (proprietaire_id, planche_id, feuille_id, tentative)
);
CREATE INDEX sandbox_feuille_editions_courant_idx ON sandbox_feuille_editions (jeton_courant, ordre DESC);

CREATE TABLE sandbox_feuille_visas (
  edition_ordre bigint NOT NULL REFERENCES sandbox_feuille_editions (ordre) ON DELETE CASCADE,
  auteur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('vise', 'a-revoir')),
  note text NOT NULL CHECK (char_length(note) <= 1000),
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_ordre, auteur_id)
);

-- Les droits ne sont jamais copiés dans un reçu : lecture et visa les recontrôlent sur la même requête.
CREATE VIEW sandbox_feuille_editions_lecteurs AS
  SELECT e.ordre, e.proprietaire_id AS lecteur
    FROM sandbox_feuille_editions e
  UNION ALL
  SELECT e.ordre, p.user_id AS lecteur
    FROM sandbox_feuille_editions e
    JOIN organizations o ON o.id = e.organisation_id AND o.status = 'active'
    JOIN organization_memberships m ON m.organization_id = o.id AND m.status = 'active'
    JOIN people p ON p.id = m.person_id AND p.user_id <> e.proprietaire_id
    WHERE EXISTS (
      SELECT 1 FROM organization_memberships mp JOIN people pp ON pp.id = mp.person_id
      WHERE mp.organization_id = o.id AND mp.status = 'active' AND pp.user_id = e.proprietaire_id
    );

-- Le rôle d'exécution ne réécrit ni PDF, ni empreinte, ni visa. Le retrait de la Planche reste une cascade SQL.
DO $droits$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fadi_app') THEN
    REVOKE UPDATE, DELETE ON sandbox_feuille_editions, sandbox_feuille_visas FROM fadi_app;
    GRANT UPDATE (revoque_le) ON sandbox_feuille_editions TO fadi_app;
  END IF;
END;
$droits$;
