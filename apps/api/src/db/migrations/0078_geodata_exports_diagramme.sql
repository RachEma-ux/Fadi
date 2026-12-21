-- GDE-L05 (migration 0078, plage GDE) : verdicts d'export d'une révision enregistrée de diagramme.
-- Un verdict porte sur un couple diagramme / révision (geodata_diagrammes, privé à son auteur), un format et une portée
-- (tout le diagramme ou un seul calque). Aucun fichier n'est stocké : la remise relit les droits, régénère le fichier
-- et compare son empreinte SHA-256 à celle du verdict. `geodata_exports` ne convient pas : elle exige une carte.
-- Le rendu, le fond cartographique et les coordonnées ne sont jamais écrits ici.
CREATE TABLE geodata_exports_diagramme (
  id text PRIMARY KEY,
  espace_id text NOT NULL,
  demandeur_id text NOT NULL,
  diagramme_id text NOT NULL,
  diagramme_revision integer NOT NULL CHECK (diagramme_revision > 0),
  format text NOT NULL CHECK (format IN ('svg', 'pdf', 'dxf')),
  calque text,
  etat text NOT NULL CHECK (etat IN ('autorise', 'refuse')),
  refus jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(refus) = 'array'),
  attributions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(attributions) = 'array'),
  empreinte text CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  cree_le timestamptz NOT NULL,
  expire_le timestamptz NOT NULL,
  CHECK ((etat = 'autorise') = (empreinte IS NOT NULL)),
  CHECK (expire_le > cree_le),
  CONSTRAINT geodata_exports_diagramme_revision_fk FOREIGN KEY (espace_id, demandeur_id, diagramme_id, diagramme_revision)
    REFERENCES geodata_diagrammes (espace_id, auteur_id, id, revision) ON DELETE CASCADE
);
CREATE INDEX geodata_exports_diagramme_liste ON geodata_exports_diagramme (espace_id, demandeur_id, diagramme_id, cree_le DESC);
