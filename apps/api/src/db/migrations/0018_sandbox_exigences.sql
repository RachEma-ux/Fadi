-- DDL additif F16, lot 5 (BD-2) : une table nouvelle, sans effet sur les données existantes.
-- Retour arrière : le code précédent ne lit pas cette table ; la supprimer exigerait une contraction ultérieure.

-- Exigences BIM de la Planche (famille F16, lot 5, point 87 validé le 30.11.2026) : aucune exigence dans le code ; chaque
-- ensemble (nom + édition) vient d'un fichier sourcé importé par l'administrateur, archivé tel quel avec lui ; les
-- exigences lues (classe, jeu, propriété, table exigée) sont rangées en jsonb ; un ensemble rangé ne change plus.
CREATE TABLE IF NOT EXISTS sandbox_exigences_ensembles (
  id text PRIMARY KEY,
  nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 100),
  edition text NOT NULL CHECK (length(btrim(edition)) BETWEEN 1 AND 40),
  source text NOT NULL CHECK (length(btrim(source)) BETWEEN 1 AND 500),
  exigences jsonb NOT NULL CHECK (jsonb_typeof(exigences) = 'array'),
  fichier_nom text NOT NULL CHECK (length(fichier_nom) BETWEEN 1 AND 80),
  taille integer NOT NULL CHECK (taille >= 0),
  empreinte text NOT NULL CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  contenu bytea NOT NULL,
  importe_par text REFERENCES users (id) ON DELETE SET NULL,
  importe_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS sandbox_exigences_ensembles_nom_edition_uq ON sandbox_exigences_ensembles (lower(nom), lower(edition));
