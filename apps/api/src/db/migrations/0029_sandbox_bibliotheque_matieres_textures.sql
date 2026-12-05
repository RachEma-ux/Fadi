-- F12 « Matières, textures », lot 5a (validation 111 du 5.12.2026) : texture d'une matière de la bibliothèque.
-- Interface ≠ base de données (D-GD-29) : aucune texture ici. L'administrateur importe le fichier CSV sourcé avec ses
-- images (`POST /admin/addons/bibliotheque-matieres`) ; chaque image est archivée telle quelle dans
-- `sandbox_bibliotheque_fichiers` (une ligne par empreinte), et la texture d'une matière rangée ici avec sa taille réelle
-- (m), sa licence (obligatoire : images sous licence libre seulement, décision du 29.11) et son auteur. Une version
-- rangée ne change jamais. Table livrée vide.
-- Retour arrière : l'image précédente ignore cette table (expand pur) ; ses matières se lisent unies.

CREATE TABLE IF NOT EXISTS sandbox_bibliotheque_matieres_textures (
  id text NOT NULL,
  version integer NOT NULL,
  image_id text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_image_fk REFERENCES sandbox_bibliotheque_fichiers (id) ON DELETE RESTRICT,
  largeur double precision NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_largeur_ck CHECK (largeur > 0),
  hauteur double precision NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_hauteur_ck CHECK (hauteur > 0),
  licence text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_licence_ck CHECK (length(btrim(licence)) BETWEEN 1 AND 200),
  auteur text CONSTRAINT sandbox_bibliotheque_matieres_textures_auteur_ck CHECK (auteur IS NULL OR length(btrim(auteur)) BETWEEN 1 AND 200),
  largeur_px integer NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_largeur_px_ck CHECK (largeur_px BETWEEN 1 AND 4096),
  hauteur_px integer NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_hauteur_px_ck CHECK (hauteur_px BETWEEN 1 AND 4096),
  type text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_textures_type_ck CHECK (type IN ('image/png', 'image/jpeg')),
  CONSTRAINT sandbox_bibliotheque_matieres_textures_pkey PRIMARY KEY (id, version),
  CONSTRAINT sandbox_bibliotheque_matieres_textures_matiere_fk FOREIGN KEY (id, version) REFERENCES sandbox_bibliotheque_matieres (id, version) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS sandbox_bibliotheque_matieres_textures_image_idx ON sandbox_bibliotheque_matieres_textures (image_id);
