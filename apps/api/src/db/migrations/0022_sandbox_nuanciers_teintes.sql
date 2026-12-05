-- F12 « Matières, textures », lot 3 (validation 98 du 4.12.2026) : nuanciers de la Planche.
-- Interface ≠ base de données (D-GD-29) : aucune teinte ici. RAL, NCS et les nuanciers des fabricants appartiennent à leurs
-- éditeurs ; l'administrateur importe le fichier CSV sourcé dont il a les droits (`POST /admin/addons/nuanciers`). Le fichier
-- est archivé tel quel dans `sandbox_bibliotheque_fichiers` (une ligne par empreinte) et chaque teinte rangée ici avec sa
-- version et sa source. La couleur est un équivalent écran. Une version rangée ne change jamais. Table livrée vide.
-- Retour arrière : l'image précédente ignore cette table (expand pur) ; rien à défaire.

CREATE TABLE IF NOT EXISTS sandbox_nuanciers_teintes (
  nuancier text NOT NULL CONSTRAINT sandbox_nuanciers_teintes_nuancier_ck CHECK (length(btrim(nuancier)) BETWEEN 1 AND 80),
  code text NOT NULL CONSTRAINT sandbox_nuanciers_teintes_code_ck CHECK (length(btrim(code)) BETWEEN 1 AND 40),
  version integer NOT NULL CONSTRAINT sandbox_nuanciers_teintes_version_ck CHECK (version BETWEEN 1 AND 1000000),
  nom text NOT NULL CONSTRAINT sandbox_nuanciers_teintes_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 80),
  couleur text NOT NULL CONSTRAINT sandbox_nuanciers_teintes_couleur_ck CHECK (couleur ~ '^#[0-9a-f]{6}$'),
  source text NOT NULL CONSTRAINT sandbox_nuanciers_teintes_source_ck CHECK (length(btrim(source)) BETWEEN 1 AND 500),
  fichier_id text NOT NULL CONSTRAINT sandbox_nuanciers_teintes_fichier_fk REFERENCES sandbox_bibliotheque_fichiers (id) ON DELETE RESTRICT,
  ajoute_le timestamptz NOT NULL DEFAULT now()
);

-- Une teinte = un code d'un nuancier à une version, sans casse.
CREATE UNIQUE INDEX IF NOT EXISTS sandbox_nuanciers_teintes_cle_idx ON sandbox_nuanciers_teintes (lower(nuancier), lower(code), version);
CREATE INDEX IF NOT EXISTS sandbox_nuanciers_teintes_fichier_idx ON sandbox_nuanciers_teintes (fichier_id);
