-- F11.6b : 0060 attribué par le coordinateur ; à appliquer après 0059 (bordereaux F11.6a).
ALTER TABLE sandbox_chiffrage_bordereaux ADD CONSTRAINT sandbox_chiffrage_bordereaux_projet_revision_key UNIQUE (projet_id, revision);

CREATE TABLE sandbox_chiffrage_estimatifs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  projet_id text NOT NULL,
  bordereau_revision bigint NOT NULL,
  auteur_id text NOT NULL,
  planche_id text NOT NULL,
  planche_incarnation uuid NOT NULL,
  planche_version integer NOT NULL CHECK (planche_version > 0),
  portee text NOT NULL CHECK (portee IN ('debit', 'locaux', 'metres')),
  calcule jsonb NOT NULL CHECK (jsonb_typeof(calcule) = 'object'),
  sous_total numeric GENERATED ALWAYS AS ((calcule->'calcul'->>'sousTotal')::numeric) STORED,
  total numeric GENERATED ALWAYS AS ((calcule->'calcul'->>'total')::numeric) STORED,
  coefficient numeric GENERATED ALWAYS AS ((calcule->'calcul'->'coefficient'->>'valeur')::numeric) STORED,
  partage_le timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (projet_id, bordereau_revision)
    REFERENCES sandbox_chiffrage_bordereaux (projet_id, revision) ON DELETE CASCADE
);
CREATE INDEX sandbox_chiffrage_estimatifs_projet_id_idx ON sandbox_chiffrage_estimatifs (projet_id, id DESC);

CREATE TABLE sandbox_chiffrage_affectations (
  estimatif_id bigint NOT NULL REFERENCES sandbox_chiffrage_estimatifs (id) ON DELETE CASCADE,
  ordre integer NOT NULL CHECK (ordre BETWEEN 1 AND 300),
  ligne_source text NOT NULL,
  poste jsonb NOT NULL CHECK (jsonb_typeof(poste) = 'object'),
  quantite numeric GENERATED ALWAYS AS ((poste->>'quantite')::numeric) STORED,
  prix_unitaire numeric GENERATED ALWAYS AS ((poste->>'prixUnitaire')::numeric) STORED,
  montant numeric GENERATED ALWAYS AS ((poste->>'montant')::numeric) STORED,
  PRIMARY KEY (estimatif_id, ordre),
  UNIQUE (estimatif_id, ligne_source)
);
