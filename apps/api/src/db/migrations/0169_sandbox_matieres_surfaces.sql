-- FAB-176 : rugosité et relief d'une matière de la bibliothèque, employés par la présentation 3D.
-- Interface ≠ base de données (D-GD-29) : aucune valeur ici. Elles viennent du fichier CSV sourcé et de ses images, archivées
-- telles quelles dans `sandbox_bibliotheque_fichiers`. Même taille réelle, même source et même licence que la texture de la
-- matière. Une valeur absente est « non évaluée ». Une version rangée ne change jamais. Table livrée vide.
-- Retour arrière : l'image précédente ignore cette table (expand pur) ; ses matières se présentent mates.

CREATE TABLE IF NOT EXISTS sandbox_bibliotheque_matieres_surfaces (
  id text NOT NULL,
  version integer NOT NULL,
  rugosite double precision CONSTRAINT sandbox_bibliotheque_matieres_surfaces_rugosite_ck CHECK (rugosite >= 0 AND rugosite <= 1),
  sens_relief text CONSTRAINT sandbox_bibliotheque_matieres_surfaces_sens_ck CHECK (sens_relief IN ('opengl', 'directx')),
  lue_le date,
  CONSTRAINT sandbox_bibliotheque_matieres_surfaces_pkey PRIMARY KEY (id, version),
  CONSTRAINT sandbox_bibliotheque_matieres_surfaces_matiere_fk FOREIGN KEY (id, version) REFERENCES sandbox_bibliotheque_matieres (id, version) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sandbox_bibliotheque_matieres_surfaces_images (
  id text NOT NULL,
  version integer NOT NULL,
  role text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_role_ck CHECK (role IN ('rugosite', 'relief', 'creux')),
  image_id text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_image_fk REFERENCES sandbox_bibliotheque_fichiers (id) ON DELETE RESTRICT,
  largeur_px integer NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_largeur_ck CHECK (largeur_px BETWEEN 1 AND 8192),
  hauteur_px integer NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_hauteur_ck CHECK (hauteur_px BETWEEN 1 AND 8192),
  type text NOT NULL CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_type_ck CHECK (type IN ('image/png', 'image/jpeg')),
  CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_pkey PRIMARY KEY (id, version, role),
  CONSTRAINT sandbox_bibliotheque_matieres_surfaces_images_surface_fk FOREIGN KEY (id, version) REFERENCES sandbox_bibliotheque_matieres_surfaces (id, version) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS sandbox_bibliotheque_matieres_surfaces_images_image_idx ON sandbox_bibliotheque_matieres_surfaces_images (image_id);
