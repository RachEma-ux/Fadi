-- GWS-521 (SU-6b, récits enregistrés par compte) : un compte écrit ses propres récits, séparés des récits livrés par la
-- chaîne d'import (`geodata_recits`, inchangée).
--   1. `geodata_recits_compte` : identité du récit et numéro de sa révision courante, dans l'espace privé du compte.
--   2. `geodata_recits_compte_revisions` : une ligne par enregistrement, jamais réécrite (déclencheur `_no_update`, pas de
--      REVOKE, perdu à la restauration — modèles 0011, 0126). La suppression reste permise : le récit et toutes ses
--      révisions partent ensemble, par le geste du compte ou avec son espace (CASCADE).
-- Le récit ne porte aucune valeur : ses étapes citent des couches par identifiant et révision. Les bornes (nombre de
-- récits, d'étapes, longueur des textes) vivent dans l'API.
-- Expand seul : tables neuves, aucune table existante touchée. Retour arrière : l'image précédente les ignore.
CREATE TABLE geodata_recits_compte (
  -- UUIDv7 créé par l'API (identifiant exposé, README des migrations).
  id uuid NOT NULL,
  espace_id text NOT NULL,
  -- Clé de la demande de création : la même demande renvoyée rend le récit déjà créé.
  demande text,
  revision integer NOT NULL DEFAULT 1,
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_recits_compte_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_recits_compte_espace_id_demande_uq UNIQUE (espace_id, demande),
  CONSTRAINT geodata_recits_compte_espace_id_fk FOREIGN KEY (espace_id) REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  CONSTRAINT geodata_recits_compte_demande_ck CHECK (demande IS NULL OR length(demande) BETWEEN 8 AND 100),
  CONSTRAINT geodata_recits_compte_revision_ck CHECK (revision >= 1)
);

CREATE TABLE geodata_recits_compte_revisions (
  recit_id uuid NOT NULL,
  revision integer NOT NULL,
  recit jsonb NOT NULL,
  empreinte text NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_recits_compte_revisions_pkey PRIMARY KEY (recit_id, revision),
  CONSTRAINT geodata_recits_compte_revisions_recit_id_fk FOREIGN KEY (recit_id) REFERENCES geodata_recits_compte (id) ON DELETE CASCADE,
  CONSTRAINT geodata_recits_compte_revisions_revision_ck CHECK (revision >= 1),
  CONSTRAINT geodata_recits_compte_revisions_recit_ck CHECK (jsonb_typeof(recit) = 'object'),
  CONSTRAINT geodata_recits_compte_revisions_empreinte_ck CHECK (empreinte ~ '^[0-9a-f]{64}$')
);

CREATE FUNCTION geodata_recits_compte_revisions_immuables() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'geodata_recits_compte_revisions_immuables' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER geodata_recits_compte_revisions_no_update BEFORE UPDATE ON geodata_recits_compte_revisions
  FOR EACH ROW EXECUTE FUNCTION geodata_recits_compte_revisions_immuables();
