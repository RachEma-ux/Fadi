-- GeoData, styles gardés par compte (GEO-050, GEO-051) et miniature d'une vue enregistrée (GEO-128).
--   1. Un style garde l'apparence seule (couleur, opacité, trait, hachures), jamais une couche, une version ni une valeur.
--      Forme contrôlée et reconstruite par le modèle (`lireStyleEnregistre`) avant l'écriture ; révision pour les 409.
--   2. `partage_le` NULL : style privé (cas de toute ligne neuve). Seul l'auteur le renseigne, par un geste explicite.
--      `retire_le` : partage retiré par un administrateur GeoData ; ce style ne se partage plus, son auteur le garde.
--   3. Miniature : petite image JPEG dessinée par le navigateur, lue par son propriétaire seulement. NULL : pas d'image.
-- Table livrée vide : Fadi ne fournit aucun style. Retour arrière : l'image précédente ignore la table et la colonne.
CREATE TABLE IF NOT EXISTS geodata_styles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id text NOT NULL CONSTRAINT geodata_styles_compte_fk REFERENCES users (id) ON DELETE CASCADE,
  nom text NOT NULL CONSTRAINT geodata_styles_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 80),
  style jsonb NOT NULL CONSTRAINT geodata_styles_style_ck CHECK (jsonb_typeof(style) = 'object' AND (style ->> 'schemaVersion') = '1'),
  revision integer NOT NULL DEFAULT 1 CONSTRAINT geodata_styles_revision_ck CHECK (revision >= 1),
  partage_le timestamptz,
  retire_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_styles_retrait_ck CHECK (retire_le IS NULL OR partage_le IS NULL)
);
CREATE INDEX IF NOT EXISTS geodata_styles_compte_idx ON geodata_styles (compte_id, modifie_le DESC);
CREATE INDEX IF NOT EXISTS geodata_styles_partage_idx ON geodata_styles (modifie_le DESC) WHERE partage_le IS NOT NULL;

ALTER TABLE geodata_cartes ADD COLUMN IF NOT EXISTS miniature bytea;
ALTER TABLE geodata_cartes
  ADD CONSTRAINT geodata_cartes_miniature_ck CHECK (miniature IS NULL OR octet_length(miniature) BETWEEN 100 AND 45000) NOT VALID;
