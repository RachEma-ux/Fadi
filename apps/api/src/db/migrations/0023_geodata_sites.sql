-- GeoData, lot SU-3 « Site de projet » (programme Source universelle, 5 décembre 2026) : sites privés de l'espace personnel.
-- Emprise d'un site étudié, posée par l'utilisateur (KML / KMZ lu dans le navigateur — le fichier n'est jamais reçu par le
-- serveur —, dessin, zone d'étude reprise ou emplacement repris), en WGS 84, et périmètres d'analyse DÉCLARÉS (rayon NULL
-- = non défini, jamais zéro ; aucune distance par défaut). Portée toujours privée : jamais au catalogue commun, jamais
-- exportée. Un seul site actif par espace : tant qu'il l'est, le serveur ne fait aucune lecture distante vers un
-- fournisseur (garde de confidentialité, `lib/geodata/confidentialite.ts`). Le journal ne garde jamais de coordonnée.
-- Interface ≠ base (D-GD-29) : table livrée vide, aucune géométrie ici.
-- Retour arrière : l'image précédente ignore cette table (expand pur) ; rien à défaire.

CREATE TABLE IF NOT EXISTS geodata_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  espace_id text NOT NULL CONSTRAINT geodata_sites_espace_fk REFERENCES geodata_espaces (id) ON DELETE CASCADE,
  auteur_id text CONSTRAINT geodata_sites_auteur_fk REFERENCES users (id) ON DELETE SET NULL,
  nom text NOT NULL CONSTRAINT geodata_sites_nom_ck CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  origine text NOT NULL CONSTRAINT geodata_sites_origine_ck CHECK (origine IN ('kml', 'dessin', 'selection', 'emplacement')),
  portee text NOT NULL DEFAULT 'privee' CONSTRAINT geodata_sites_portee_ck CHECK (portee = 'privee'),
  geom geometry(Geometry, 4326) NOT NULL CONSTRAINT geodata_sites_geom_ck CHECK (GeometryType(geom) IN ('POLYGON', 'MULTIPOLYGON', 'POINT')),
  perimetres jsonb NOT NULL CONSTRAINT geodata_sites_perimetres_ck CHECK (jsonb_typeof(perimetres) = 'array'),
  actif boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CONSTRAINT geodata_sites_revision_ck CHECK (revision >= 1),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS geodata_sites_espace_idx ON geodata_sites (espace_id, modifie_le DESC);
CREATE INDEX IF NOT EXISTS geodata_sites_auteur_idx ON geodata_sites (auteur_id);
-- Un seul site actif par espace (la garde lit cet index).
CREATE UNIQUE INDEX IF NOT EXISTS geodata_sites_actif_uq ON geodata_sites (espace_id) WHERE actif;
