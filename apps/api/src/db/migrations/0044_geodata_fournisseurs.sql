-- Catalogue documentaire importé depuis geodata_fichiers et préférences propres à l’espace.
CREATE TABLE geodata_fournisseurs_catalogue (
  empreinte text PRIMARY KEY,
  fichier text NOT NULL REFERENCES geodata_fichiers(chemin),
  categories jsonb NOT NULL CHECK (jsonb_typeof(categories) = 'array')
);

CREATE TABLE geodata_fournisseurs_preferences (
  espace_id text NOT NULL REFERENCES geodata_espaces(id) ON DELETE CASCADE,
  fournisseur text NOT NULL,
  actif boolean NOT NULL,
  types text[] NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  PRIMARY KEY (espace_id, fournisseur)
);
