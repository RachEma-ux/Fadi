-- DDL additif F16, lot 4 (BD-2) : deux tables nouvelles, sans effet sur les données existantes.
-- Retour arrière : le code précédent ne lit pas ces tables ; les supprimer exigerait une contraction ultérieure.

-- Tables de classification de la Planche (famille F16, lot 4, point 83 validé le 30.11.2026) : aucune table dans le code ;
-- chaque table (nom + édition) vient d'un fichier sourcé importé par l'administrateur, archivé tel quel avec elle ; une
-- table rangée ne change plus (nouvelle édition = nouvelle table).
CREATE TABLE IF NOT EXISTS sandbox_classification_tables (
  id text PRIMARY KEY,
  nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 100),
  edition text NOT NULL CHECK (length(btrim(edition)) BETWEEN 1 AND 40),
  source text NOT NULL CHECK (length(btrim(source)) BETWEEN 1 AND 500),
  fichier_nom text NOT NULL CHECK (length(fichier_nom) BETWEEN 1 AND 80),
  taille integer NOT NULL CHECK (taille >= 0),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  contenu bytea NOT NULL,
  importe_par text REFERENCES users (id) ON DELETE SET NULL,
  importe_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sandbox_classification_tables_nom_edition_uq ON sandbox_classification_tables (lower(nom), lower(edition));

CREATE TABLE IF NOT EXISTS sandbox_classification_codes (
  table_id text NOT NULL REFERENCES sandbox_classification_tables (id) ON DELETE RESTRICT,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  libelle text NOT NULL CHECK (length(btrim(libelle)) BETWEEN 1 AND 200),
  parent text,
  rang integer NOT NULL CHECK (rang >= 0),
  PRIMARY KEY (table_id, code)
);
