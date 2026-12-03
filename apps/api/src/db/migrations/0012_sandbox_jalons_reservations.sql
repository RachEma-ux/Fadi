-- DDL additif F19 repris sans modification de la base historique (BD-2).

CREATE TABLE IF NOT EXISTS sandbox_planches_versions (
  proprietaire_id text NOT NULL,
  planche_id text NOT NULL,
  infos jsonb NOT NULL,
  registre jsonb NOT NULL,
  modifie_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proprietaire_id, planche_id),
  FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches (proprietaire_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sandbox_planches_jalons (
  proprietaire_id text NOT NULL,
  planche_id text NOT NULL,
  jalon_id text NOT NULL CHECK (jalon_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  contenu text NOT NULL,
  taille integer NOT NULL CHECK (taille >= 0),
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proprietaire_id, planche_id, jalon_id),
  FOREIGN KEY (proprietaire_id, planche_id) REFERENCES sandbox_planches (proprietaire_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sandbox_sessions_dessin_reservations (
  session_id text NOT NULL REFERENCES sandbox_sessions_dessin (id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('objet', 'balise')),
  cible text NOT NULL CHECK (cible ~ '^[A-Za-z0-9_-]{1,64}$'),
  auteur_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, genre, cible)
);
