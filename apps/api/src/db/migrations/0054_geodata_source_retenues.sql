-- GeoData Source, SRC-4a : sélection de références versionnées, vide à la livraison (D-GD-29).
-- Le serveur résout l'espace personnel du compte et contrôle les références conservées. Aucun artefact ni jeu de
-- données n'est copié. La clé primaire indexe aussi la clé étrangère utilisée lors de la suppression d'un espace.
-- Retour arrière applicatif : l'image précédente ignore cette nouvelle table. Le schéma et les données qu'elle
-- utilise restent compatibles ; la table peut rester en place sans migration descendante.

CREATE TABLE geodata_source_retenues (
  espace_id text PRIMARY KEY,
  revision integer NOT NULL DEFAULT 1,
  selection jsonb NOT NULL,
  modifie_le timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT geodata_source_retenues_espace_id_fk FOREIGN KEY (espace_id) REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  CONSTRAINT geodata_source_retenues_revision_ck CHECK (revision >= 1),
  CONSTRAINT geodata_source_retenues_selection_ck CHECK (jsonb_typeof(selection) = 'array')
);
