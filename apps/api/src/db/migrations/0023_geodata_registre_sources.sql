-- GeoData « Source universelle », lot SU-1 : registre universel des sources et sa taxonomie (domaines, familles,
-- sous-familles), en tables normalisées. Interface ≠ base de données (D-GD-29) : aucune ligne ici. Le fichier
-- `registre/registre-universel-v2.json` des sources livrées est archivé tel quel (`geodata_fichiers`, rôle `registre`)
-- puis chargé par la chaîne d'import (`geodata-reference --archiver`), idempotent par empreinte SHA-256.
-- Registre documentaire : aucune source n'y est activée (`autorisation_exploitation` vaut toujours false, CHECK).
-- Une ligne absente d'un registre rechargé est marquée retirée (`retire_le`), jamais effacée.
-- Retour arrière : l'image précédente ignore ces tables et le rôle `registre` (expand pur) ; rien à défaire.

ALTER TABLE geodata_fichiers
  DROP CONSTRAINT IF EXISTS geodata_fichiers_role_check,
  ADD CONSTRAINT geodata_fichiers_role_check
  CHECK (role IN ('fiche', 'donnees', 'correspondance', 'extrait', 'declaration', 'reference', 'decoupage', 'prix', 'import-prix', 'registre')) NOT VALID;

-- Chargements du registre : un par empreinte de fichier ; le chargement courant est le plus récent.
CREATE TABLE IF NOT EXISTS geodata_registre_chargements (
  empreinte text PRIMARY KEY CONSTRAINT geodata_registre_chargements_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  fichier_chemin text NOT NULL CONSTRAINT geodata_registre_chargements_fichier_fk REFERENCES geodata_fichiers (chemin),
  schema text NOT NULL,
  date_registre text,
  statut_registre text,
  taxonomie_reference text,
  comptages jsonb NOT NULL,
  charge_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS geodata_registre_chargements_fichier_idx ON geodata_registre_chargements (fichier_chemin);

-- Légende des niveaux de preuve (D, R, C, V, X… tels que le registre les définit).
CREATE TABLE IF NOT EXISTS geodata_registre_niveaux_preuve (
  code text PRIMARY KEY CONSTRAINT geodata_registre_niveaux_preuve_code_ck CHECK (code ~ '^[A-Z]$'),
  libelle text NOT NULL,
  ordre integer NOT NULL CONSTRAINT geodata_registre_niveaux_preuve_ordre_ck CHECK (ordre >= 1),
  empreinte_registre text NOT NULL,
  retire_le timestamptz
);

CREATE TABLE IF NOT EXISTS geodata_registre_domaines (
  code text PRIMARY KEY CONSTRAINT geodata_registre_domaines_code_ck CHECK (code ~ '^[A-Z]$'),
  nom text NOT NULL,
  ordre integer NOT NULL CONSTRAINT geodata_registre_domaines_ordre_ck CHECK (ordre >= 1),
  empreinte_registre text NOT NULL,
  retire_le timestamptz
);

CREATE TABLE IF NOT EXISTS geodata_registre_familles (
  code text PRIMARY KEY CONSTRAINT geodata_registre_familles_code_ck CHECK (code ~ '^[A-Z][0-9]{2}$'),
  domaine text NOT NULL CONSTRAINT geodata_registre_familles_domaine_fk REFERENCES geodata_registre_domaines (code),
  nom text NOT NULL,
  ordre integer NOT NULL CONSTRAINT geodata_registre_familles_ordre_ck CHECK (ordre >= 1),
  empreinte_registre text NOT NULL,
  retire_le timestamptz,
  CONSTRAINT geodata_registre_familles_prefixe_ck CHECK (left(code, 1) = domaine)
);
CREATE INDEX IF NOT EXISTS geodata_registre_familles_domaine_idx ON geodata_registre_familles (domaine);

CREATE TABLE IF NOT EXISTS geodata_registre_sous_familles (
  code text PRIMARY KEY CONSTRAINT geodata_registre_sous_familles_code_ck CHECK (code ~ '^[A-Z][0-9]{2}\.[0-9]{2}$'),
  famille text NOT NULL CONSTRAINT geodata_registre_sous_familles_famille_fk REFERENCES geodata_registre_familles (code),
  nom text NOT NULL,
  ordre integer NOT NULL CONSTRAINT geodata_registre_sous_familles_ordre_ck CHECK (ordre >= 1),
  exemples text,
  limite_specifique text,
  qualification text,
  disponibilite text,
  action text,
  empreinte_registre text NOT NULL,
  retire_le timestamptz,
  CONSTRAINT geodata_registre_sous_familles_prefixe_ck CHECK (left(code, 3) = famille)
);
CREATE INDEX IF NOT EXISTS geodata_registre_sous_familles_famille_idx ON geodata_registre_sous_familles (famille);

CREATE TABLE IF NOT EXISTS geodata_registre_sources (
  id text PRIMARY KEY CONSTRAINT geodata_registre_sources_id_ck CHECK (length(btrim(id)) BETWEEN 1 AND 120),
  ordre integer NOT NULL CONSTRAINT geodata_registre_sources_ordre_ck CHECK (ordre >= 1),
  producteur text NOT NULL,
  jeu_ou_service text NOT NULL,
  territoire_declare text NOT NULL,
  url_documentaire text,
  niveau_preuve text NOT NULL CONSTRAINT geodata_registre_sources_preuve_fk REFERENCES geodata_registre_niveaux_preuve (code),
  preuve text NOT NULL,
  acces text NOT NULL,
  formats text NOT NULL,
  licence_indicative text NOT NULL,
  limites text NOT NULL,
  statut text NOT NULL,
  verification_connecteur text NOT NULL,
  couverture_effective text NOT NULL,
  stockage_effectif text NOT NULL,
  -- Un droit par usage (`USAGES` de geodata-model) ; un usage absent du fichier vaut « inconnu » (bloquant).
  droits jsonb NOT NULL CONSTRAINT geodata_registre_sources_droits_ck CHECK (jsonb_typeof(droits) = 'object'),
  politique_candidate text[] NOT NULL,
  autorisation_exploitation boolean NOT NULL DEFAULT false CONSTRAINT geodata_registre_sources_inactive_ck CHECK (autorisation_exploitation = false),
  -- L'objet source tel qu'il est dans le fichier (champs complémentaires compris).
  brut jsonb NOT NULL,
  texte_recherche text NOT NULL,
  empreinte_registre text NOT NULL,
  charge_le timestamptz NOT NULL DEFAULT now(),
  retire_le timestamptz
);
CREATE INDEX IF NOT EXISTS geodata_registre_sources_preuve_idx ON geodata_registre_sources (niveau_preuve);

-- Liens source ↔ sous-famille, dans l'ordre des pistes du registre.
CREATE TABLE IF NOT EXISTS geodata_registre_liens (
  sous_famille text NOT NULL CONSTRAINT geodata_registre_liens_sous_famille_fk REFERENCES geodata_registre_sous_familles (code),
  source_id text NOT NULL CONSTRAINT geodata_registre_liens_source_fk REFERENCES geodata_registre_sources (id),
  ordre integer NOT NULL CONSTRAINT geodata_registre_liens_ordre_ck CHECK (ordre >= 1),
  empreinte_registre text NOT NULL,
  retire_le timestamptz,
  CONSTRAINT geodata_registre_liens_pkey PRIMARY KEY (sous_famille, source_id)
);
CREATE INDEX IF NOT EXISTS geodata_registre_liens_source_idx ON geodata_registre_liens (source_id);
