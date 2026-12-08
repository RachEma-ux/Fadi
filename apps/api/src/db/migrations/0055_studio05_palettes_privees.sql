CREATE TABLE studio05_palettes_privees (
  utilisateur_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  nom text NOT NULL CHECK (char_length(nom) BETWEEN 1 AND 60),
  couleurs jsonb NOT NULL CHECK (jsonb_typeof(couleurs) = 'object'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilisateur_id, id)
);
