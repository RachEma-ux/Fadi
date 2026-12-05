-- F12 « Matières, textures », lot 2 (validation #93 du 4.12.2026) : bibliothèque de matières de la Planche.
-- Interface ≠ base de données (D-GD-29) : aucune matière ici. L'administrateur importe un fichier CSV sourcé
-- (`POST /admin/addons/bibliotheque-matieres`) ; le fichier est archivé tel quel dans `sandbox_bibliotheque_fichiers`
-- (table de la bibliothèque d'éléments, une ligne par empreinte) et chaque matière rangée ici avec sa version et sa source.
-- Une version rangée ne change jamais. Table livrée vide.
-- Retour arrière : l'image précédente ignore cette table (expand pur) ; rien à défaire.

CREATE TABLE IF NOT EXISTS sandbox_bibliotheque_matieres (
  id text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_id_ck CHECK (id ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
  version integer NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_version_ck CHECK (version BETWEEN 1 AND 1000000),
  nom text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 80),
  categorie text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_categorie_ck CHECK (length(btrim(categorie)) BETWEEN 1 AND 40),
  couleur text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_couleur_ck CHECK (couleur ~ '^#[0-9a-f]{6}$'),
  opacite double precision CONSTRAINT sandbox_bibliotheque_matieres_opacite_ck CHECK (opacite IS NULL OR (opacite >= 0.05 AND opacite < 1)),
  epaisseur double precision CONSTRAINT sandbox_bibliotheque_matieres_epaisseur_ck CHECK (epaisseur IS NULL OR epaisseur > 0),
  source text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_source_ck CHECK (length(btrim(source)) BETWEEN 1 AND 500),
  fichier_id text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_fichier_fk REFERENCES sandbox_bibliotheque_fichiers (id) ON DELETE RESTRICT,
  ajoute_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sandbox_bibliotheque_matieres_pkey PRIMARY KEY (id, version)
);

CREATE INDEX IF NOT EXISTS sandbox_bibliotheque_matieres_fichier_idx ON sandbox_bibliotheque_matieres (fichier_id);
