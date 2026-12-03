-- DDL additif F19 sorti de la base gelée (BD-2) : mêmes clés, contraintes et comportements.
-- F19, jalons sur le compte (suite du lot 1, 30.11.2026) : ce qui suit une Planche du compte en plus de son dessin.
-- Informations (niveau de référence, origine d'une variante, original d'un brouillon) et registre des versions, réunis
-- sans rien perdre quand deux appareils posent des jalons ; contenus figés des jalons rangés une fois, contrôlés par
-- leur empreinte SHA-256, jamais réécrits. Retirés avec leur Planche. Additive.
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

);
-- F19, lot 4 (point 79 validé le 30 novembre 2026) : réservations d'une session de dessin — un groupe ou composant de la
-- racine (`objet`) ou une balise ; une opération d'un autre participant qui touche une entrée réservée est refusée.
-- Une réservation tombe au départ ou au retrait de son auteur et à l'arrêt de la session ; l'hôte peut la retirer.
CREATE TABLE IF NOT EXISTS sandbox_sessions_dessin_reservations (
  session_id text NOT NULL REFERENCES sandbox_sessions_dessin (id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('objet', 'balise')),
  cible text NOT NULL CHECK (cible ~ '^[A-Za-z0-9_-]{1,64}$'),
  auteur_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, genre, cible)
