-- GeoData « Source universelle », lot SU-6b (#687) : champs environnementaux versionnés et récits analytiques en base.
--   1. `geodata_champs` : une ligne par couche de champ × révision (immuable : une révision chargée n'est jamais
--      réécrite ; un contenu différent sous la même révision est refusé par le chargement). Le niveau scientifique
--      (E0–E3) est DÉDUIT par le modèle pur (`niveauScientifique`) au chargement, jamais déclaré par le fichier.
--   2. `geodata_recits` : une ligne par récit × révision, même règle.
-- DONNÉES (D-GD-29) : chargées par la chaîne d'import depuis `champs/*.json` du dossier des sources livrées, archivés
-- tels quels (`geodata_fichiers`, rôle `champ`). Une couche n'est retenue que si chacune de ses entrées cite une version
-- PUBLIÉE, publique et non synthétique dont les droits autorisent consultation, calcul et usage commercial (décision
-- SU-6b) ; sinon elle est refusée et dite dans le bilan. Aucune ligne ici : tables livrées vides.
-- Les rôles de fichiers existants (dont `registre` 0023 et `colorgram` 0028) sont repris : l'ordre d'application des
-- migrations ne retire aucun rôle.
-- Retour arrière : l'image précédente ignore ces tables et le rôle `champ` (expand pur) ; rien à défaire.

ALTER TABLE geodata_fichiers
  DROP CONSTRAINT IF EXISTS geodata_fichiers_role_check,
  ADD CONSTRAINT geodata_fichiers_role_check
  CHECK (role IN ('fiche', 'donnees', 'correspondance', 'extrait', 'declaration', 'reference', 'decoupage', 'prix', 'import-prix', 'registre', 'colorgram', 'champ')) NOT VALID;

CREATE TABLE IF NOT EXISTS geodata_champs (
  id text NOT NULL CONSTRAINT geodata_champs_id_ck CHECK (id ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  revision text NOT NULL CONSTRAINT geodata_champs_revision_ck CHECK (revision ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  sorte text NOT NULL CONSTRAINT geodata_champs_sorte_ck CHECK (sorte IN ('scalaire', 'vectoriel')),
  unite text NOT NULL CONSTRAINT geodata_champs_unite_ck CHECK (length(unite) BETWEEN 1 AND 40),
  crs text NOT NULL CONSTRAINT geodata_champs_crs_ck CHECK (length(crs) BETWEEN 1 AND 40),
  niveau text NOT NULL CONSTRAINT geodata_champs_niveau_ck CHECK (niveau IN ('E0', 'E1', 'E2', 'E3')),
  instants text[] NOT NULL,
  couche jsonb NOT NULL CONSTRAINT geodata_champs_couche_ck CHECK (jsonb_typeof(couche) = 'object'),
  fichier_chemin text NOT NULL CONSTRAINT geodata_champs_fichier_fk REFERENCES geodata_fichiers (chemin),
  empreinte text NOT NULL CONSTRAINT geodata_champs_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  charge_le timestamptz NOT NULL DEFAULT now(),
  retire_le timestamptz,
  CONSTRAINT geodata_champs_pkey PRIMARY KEY (id, revision)
);
CREATE INDEX IF NOT EXISTS geodata_champs_fichier_idx ON geodata_champs (fichier_chemin);

CREATE TABLE IF NOT EXISTS geodata_recits (
  id text NOT NULL CONSTRAINT geodata_recits_id_ck CHECK (id ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  revision text NOT NULL CONSTRAINT geodata_recits_revision_ck CHECK (revision ~ '^[A-Za-z0-9_.:-]{1,100}$'),
  titre text NOT NULL CONSTRAINT geodata_recits_titre_ck CHECK (length(titre) BETWEEN 1 AND 200),
  recit jsonb NOT NULL CONSTRAINT geodata_recits_recit_ck CHECK (jsonb_typeof(recit) = 'object'),
  fichier_chemin text NOT NULL CONSTRAINT geodata_recits_fichier_fk REFERENCES geodata_fichiers (chemin),
  empreinte text NOT NULL CONSTRAINT geodata_recits_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  charge_le timestamptz NOT NULL DEFAULT now(),
  retire_le timestamptz,
  CONSTRAINT geodata_recits_pkey PRIMARY KEY (id, revision)
);
CREATE INDEX IF NOT EXISTS geodata_recits_fichier_idx ON geodata_recits (fichier_chemin);

-- Une seule révision courante (non retirée) par couche et par récit ; les révisions remplacées restent lisibles.
CREATE UNIQUE INDEX IF NOT EXISTS geodata_champs_courante_uq ON geodata_champs (id) WHERE retire_le IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS geodata_recits_courant_uq ON geodata_recits (id) WHERE retire_le IS NULL;
