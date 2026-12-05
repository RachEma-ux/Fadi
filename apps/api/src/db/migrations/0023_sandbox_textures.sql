-- F12 « Matières, textures », lot 4 (maquette F12.4 validée par Roch le 5.12.2026) : textures des matières de la Planche.
-- Une matière cite son image par l'empreinte SHA-256 de l'original ; l'original est rangé ici tel quel, une seule fois
-- par empreinte (base ou stockage objet, BD-9.1 : une ligne porte soit `content`, soit `objet_cle`). Ses dérivés
-- (vignette, 1K, 2K, 4K ; WebP et KTX2) sont des tâches du Compute Engine : une ligne par niveau et par format, d'abord
-- « a-produire », puis « pret » quand un producteur a déposé un fichier contrôlé. Aucune image n'est fournie par Fadi.
-- Retour arrière : l'image précédente ignore ces tables (expand pur) ; rien à défaire.

CREATE TABLE IF NOT EXISTS sandbox_textures (
  id text PRIMARY KEY CONSTRAINT sandbox_textures_id_ck CHECK (id ~ '^[0-9a-f]{64}$'),
  nom text NOT NULL CONSTRAINT sandbox_textures_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  mime text NOT NULL CONSTRAINT sandbox_textures_mime_ck CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  size integer NOT NULL CONSTRAINT sandbox_textures_size_ck CHECK (size BETWEEN 1 AND 33554432),
  largeur_px integer NOT NULL CONSTRAINT sandbox_textures_largeur_ck CHECK (largeur_px BETWEEN 1 AND 8192),
  hauteur_px integer NOT NULL CONSTRAINT sandbox_textures_hauteur_ck CHECK (hauteur_px BETWEEN 1 AND 8192),
  content bytea,
  objet_cle text,
  depose_par text NOT NULL,
  depose_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sandbox_textures_contenu_ck CHECK ((content IS NULL) <> (objet_cle IS NULL))
);

CREATE TABLE IF NOT EXISTS sandbox_textures_derives (
  id text PRIMARY KEY,
  texture_id text NOT NULL CONSTRAINT sandbox_textures_derives_texture_fk REFERENCES sandbox_textures (id) ON DELETE RESTRICT,
  niveau text NOT NULL CONSTRAINT sandbox_textures_derives_niveau_ck CHECK (niveau IN ('vignette', '1k', '2k', '4k')),
  format text NOT NULL CONSTRAINT sandbox_textures_derives_format_ck CHECK (format IN ('webp', 'ktx2')),
  largeur_px integer NOT NULL CONSTRAINT sandbox_textures_derives_largeur_ck CHECK (largeur_px BETWEEN 1 AND 4096),
  hauteur_px integer NOT NULL CONSTRAINT sandbox_textures_derives_hauteur_ck CHECK (hauteur_px BETWEEN 1 AND 4096),
  etat text NOT NULL DEFAULT 'a-produire' CONSTRAINT sandbox_textures_derives_etat_ck CHECK (etat IN ('a-produire', 'pret')),
  producteur text CONSTRAINT sandbox_textures_derives_producteur_ck CHECK (producteur IS NULL OR length(btrim(producteur)) BETWEEN 1 AND 80),
  mime text NOT NULL,
  size integer,
  empreinte text CONSTRAINT sandbox_textures_derives_empreinte_ck CHECK (empreinte IS NULL OR empreinte ~ '^[0-9a-f]{64}$'),
  content bytea,
  objet_cle text,
  maj_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sandbox_textures_derives_id_ck CHECK (id = texture_id || ':' || niveau || ':' || format),
  CONSTRAINT sandbox_textures_derives_pret_ck CHECK (
    (etat = 'a-produire' AND content IS NULL AND objet_cle IS NULL AND size IS NULL)
    OR (etat = 'pret' AND (content IS NULL) <> (objet_cle IS NULL) AND size IS NOT NULL AND empreinte IS NOT NULL AND producteur IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS sandbox_textures_derives_texture_idx ON sandbox_textures_derives (texture_id);
CREATE INDEX IF NOT EXISTS sandbox_textures_derives_attente_idx ON sandbox_textures_derives (format, maj_le) WHERE etat = 'a-produire';
