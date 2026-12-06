-- GeoData « Source universelle », lot SU-4 : correspondances de la matrice de disponibilité. Interface ≠ base de données
-- (D-GD-29) : aucune ligne ici. Le fichier `registre/disponibilite-correspondances.json` des sources livrées est archivé
-- tel quel (`geodata_fichiers`, rôle `registre`, déjà admis par 0023) puis chargé par la chaîne d'import
-- (`geodata-reference --archiver` ou `--registre-sources`), après le registre universel, idempotent par empreinte SHA-256.
--   - rattachements fiche qualifiée → sous-famille du registre, chacun avec sa justification ;
--   - lecture des valeurs `territoire_declare` du registre (pays, mondial, indéterminée) : une valeur absente n'est
--     jamais interprétée ; « pays » ou « mondial » ne vaut que « déclaré, non vérifié ».
-- Une ligne absente d'un fichier rechargé est marquée retirée (`retire_le`), jamais effacée.
-- Retour arrière : l'image précédente ignore ces tables (expand pur) ; rien à défaire.
-- Numérotation : 0023 / 0024 (SU-1), 0025 (SU-3) ; renuméroter avant fusion si un autre lot prend 0026.

CREATE TABLE IF NOT EXISTS geodata_disponibilite_chargements (
  empreinte text PRIMARY KEY CONSTRAINT geodata_disponibilite_chargements_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  fichier_chemin text NOT NULL CONSTRAINT geodata_disponibilite_chargements_fichier_fk REFERENCES geodata_fichiers (chemin),
  schema text NOT NULL,
  date_fichier text,
  registre_chemin text,
  -- Fiches livrées laissées sans sous-famille, avec leur motif (tel que le fichier les porte).
  non_rattachees jsonb NOT NULL CONSTRAINT geodata_disponibilite_chargements_non_rattachees_ck CHECK (jsonb_typeof(non_rattachees) = 'array'),
  comptages jsonb NOT NULL,
  charge_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS geodata_disponibilite_chargements_fichier_idx ON geodata_disponibilite_chargements (fichier_chemin);

CREATE TABLE IF NOT EXISTS geodata_disponibilite_territoires (
  valeur text PRIMARY KEY CONSTRAINT geodata_disponibilite_territoires_valeur_ck CHECK (length(btrim(valeur)) BETWEEN 1 AND 200),
  portee text NOT NULL CONSTRAINT geodata_disponibilite_territoires_portee_ck CHECK (portee IN ('pays', 'mondial', 'indeterminee')),
  pays text[] NOT NULL,
  justification text NOT NULL,
  empreinte_fichier text NOT NULL,
  retire_le timestamptz,
  CONSTRAINT geodata_disponibilite_territoires_pays_ck CHECK ((portee = 'pays') = (cardinality(pays) > 0))
);

-- Fiche qualifiée (clé de fiche, `geodata_sources.cle`) → sous-famille du registre.
CREATE TABLE IF NOT EXISTS geodata_disponibilite_fiches (
  fiche_cle text NOT NULL CONSTRAINT geodata_disponibilite_fiches_cle_ck CHECK (fiche_cle ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  sous_famille text NOT NULL CONSTRAINT geodata_disponibilite_fiches_sous_famille_fk REFERENCES geodata_registre_sous_familles (code),
  justification text NOT NULL,
  empreinte_fichier text NOT NULL,
  retire_le timestamptz,
  CONSTRAINT geodata_disponibilite_fiches_pkey PRIMARY KEY (fiche_cle, sous_famille)
);
CREATE INDEX IF NOT EXISTS geodata_disponibilite_fiches_sous_famille_idx ON geodata_disponibilite_fiches (sous_famille);
