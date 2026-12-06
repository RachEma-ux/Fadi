-- GeoData « Colorgram » natif, lot CG-C (contrat d'intégration V1, décisions du 5 décembre 2026, #692) : persistance de
-- la présentation, sans toucher aux données, à la composition des cartes ni à la coloration analytique D-GD-55.
--   1. Brouillon de session par compte × carte (session sérialisée, validée par `validateColorgramSession` du modèle pur
--      avant toute écriture) avec révision : écriture atomique sous révision attendue, 409 en conflit (multi-onglets).
--   2. Palettes privées nommées et favoris privés, par compte (aucun vote, aucun compteur public).
--   3. Catalogue des paramètres d'ambiance et des palettes de démonstration : DONNÉES (D-GD-29) chargées par la chaîne
--      d'import depuis `colorgram/*.json` du dossier des sources livrées, archivé tel quel (`geodata_fichiers`, rôle
--      `colorgram`). Aucune ligne ici : tables livrées vides.
--   4. Style appliqué enregistré avec la carte : colonne additive `geodata_cartes.colorgram` (NULL = ancienne carte,
--      défauts natifs versionnés ; aucune reprise). La colonne `composition` n'est pas modifiée.
-- Aucune clé fournisseur, aucun fond, aucune donnée géographique dans ces tables : le serveur ne range que la forme
-- reconstruite par le modèle (liste blanche des champs).
-- Le rôle `registre` (SU-1, migration 0023) est repris dans la liste des rôles de fichiers : l'ordre d'application des
-- deux migrations ne retire ainsi aucun rôle à l'autre.
-- Retour arrière : l'image précédente ignore ces tables, la colonne et le rôle `colorgram` (expand pur) ; rien à défaire.

ALTER TABLE geodata_fichiers
  DROP CONSTRAINT IF EXISTS geodata_fichiers_role_check,
  ADD CONSTRAINT geodata_fichiers_role_check
  CHECK (role IN ('fiche', 'donnees', 'correspondance', 'extrait', 'declaration', 'reference', 'decoupage', 'prix', 'import-prix', 'registre', 'colorgram')) NOT VALID;

-- 1. Brouillon : une ligne par compte et par carte (identifiant d'une carte enregistrée ou identifiant temporaire d'une
-- carte non enregistrée). Aucune clé vers `geodata_cartes` : le brouillon n'écrase jamais une carte enregistrée.
CREATE TABLE IF NOT EXISTS geodata_colorgram_brouillons (
  compte_id text NOT NULL CONSTRAINT geodata_colorgram_brouillons_compte_fk REFERENCES users (id) ON DELETE CASCADE,
  carte_cle text NOT NULL CONSTRAINT geodata_colorgram_brouillons_carte_ck CHECK (carte_cle ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  session jsonb NOT NULL CONSTRAINT geodata_colorgram_brouillons_session_ck CHECK (jsonb_typeof(session) = 'object' AND (session ->> 'schemaVersion') = '1'),
  revision integer NOT NULL DEFAULT 1 CONSTRAINT geodata_colorgram_brouillons_revision_ck CHECK (revision >= 1),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_colorgram_brouillons_pkey PRIMARY KEY (compte_id, carte_cle)
);

-- 2. Palettes privées nommées (« Enregistrer la palette »).
CREATE TABLE IF NOT EXISTS geodata_colorgram_palettes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compte_id text NOT NULL CONSTRAINT geodata_colorgram_palettes_compte_fk REFERENCES users (id) ON DELETE CASCADE,
  nom text NOT NULL CONSTRAINT geodata_colorgram_palettes_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 80),
  palette jsonb NOT NULL CONSTRAINT geodata_colorgram_palettes_palette_ck CHECK (jsonb_typeof(palette) = 'object' AND (palette ->> 'schemaVersion') = '1'),
  revision integer NOT NULL DEFAULT 1 CONSTRAINT geodata_colorgram_palettes_revision_ck CHECK (revision >= 1),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS geodata_colorgram_palettes_compte_idx ON geodata_colorgram_palettes (compte_id, modifie_le DESC);

-- Favoris privés : une palette de démonstration (identifiant du catalogue) ou une palette privée du même compte.
CREATE TABLE IF NOT EXISTS geodata_colorgram_favoris (
  compte_id text NOT NULL CONSTRAINT geodata_colorgram_favoris_compte_fk REFERENCES users (id) ON DELETE CASCADE,
  genre text NOT NULL CONSTRAINT geodata_colorgram_favoris_genre_ck CHECK (genre IN ('demonstration', 'personnelle')),
  palette_id text NOT NULL CONSTRAINT geodata_colorgram_favoris_palette_ck CHECK (palette_id ~ '^[A-Za-z0-9_.-]{1,100}$'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_colorgram_favoris_pkey PRIMARY KEY (compte_id, genre, palette_id)
);

-- 3. Catalogue chargé par la chaîne d'import (fichier archivé, empreinte SHA-256). Une ligne absente d'un fichier
-- rechargé est marquée retirée (`retire_le`), jamais effacée.
CREATE TABLE IF NOT EXISTS geodata_colorgram_ambiances (
  id text PRIMARY KEY CONSTRAINT geodata_colorgram_ambiances_id_ck CHECK (id ~ '^[A-Za-z]{1,40}$'),
  teinte double precision NOT NULL CONSTRAINT geodata_colorgram_ambiances_teinte_ck CHECK (teinte >= 0 AND teinte < 360),
  saturation double precision NOT NULL CONSTRAINT geodata_colorgram_ambiances_saturation_ck CHECK (saturation BETWEEN 0 AND 100),
  luminosite double precision NOT NULL CONSTRAINT geodata_colorgram_ambiances_luminosite_ck CHECK (luminosite BETWEEN 0 AND 100),
  ordre integer NOT NULL CONSTRAINT geodata_colorgram_ambiances_ordre_ck CHECK (ordre >= 1),
  fichier_chemin text NOT NULL CONSTRAINT geodata_colorgram_ambiances_fichier_fk REFERENCES geodata_fichiers (chemin),
  empreinte text NOT NULL CONSTRAINT geodata_colorgram_ambiances_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  charge_le timestamptz NOT NULL DEFAULT now(),
  retire_le timestamptz
);
CREATE INDEX IF NOT EXISTS geodata_colorgram_ambiances_fichier_idx ON geodata_colorgram_ambiances (fichier_chemin);

CREATE TABLE IF NOT EXISTS geodata_colorgram_palettes_demo (
  id text PRIMARY KEY CONSTRAINT geodata_colorgram_palettes_demo_id_ck CHECK (id ~ '^[A-Za-z0-9_.-]{1,100}$'),
  nom text NOT NULL CONSTRAINT geodata_colorgram_palettes_demo_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 80),
  palette jsonb NOT NULL CONSTRAINT geodata_colorgram_palettes_demo_palette_ck CHECK (jsonb_typeof(palette) = 'object' AND (palette ->> 'schemaVersion') = '1'),
  publiee_le date,
  ordre integer NOT NULL CONSTRAINT geodata_colorgram_palettes_demo_ordre_ck CHECK (ordre >= 1),
  fichier_chemin text NOT NULL CONSTRAINT geodata_colorgram_palettes_demo_fichier_fk REFERENCES geodata_fichiers (chemin),
  empreinte text NOT NULL CONSTRAINT geodata_colorgram_palettes_demo_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  charge_le timestamptz NOT NULL DEFAULT now(),
  retire_le timestamptz
);
CREATE INDEX IF NOT EXISTS geodata_colorgram_palettes_demo_fichier_idx ON geodata_colorgram_palettes_demo (fichier_chemin);

-- 4. Style appliqué enregistré avec la carte (« Enregistrer la carte ») : { schemaVersion: 1, palette, style }.
ALTER TABLE geodata_cartes ADD COLUMN IF NOT EXISTS colorgram jsonb;
ALTER TABLE geodata_cartes
  ADD CONSTRAINT geodata_cartes_colorgram_ck CHECK (colorgram IS NULL OR (jsonb_typeof(colorgram) = 'object' AND (colorgram ->> 'schemaVersion') = '1')) NOT VALID;
