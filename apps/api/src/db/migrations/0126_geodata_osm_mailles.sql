-- GEO-OSM : cache des mailles OpenStreetMap lues à l'emprise (voirie et bâti voisin) et journal des requêtes vers le
-- fournisseur Overpass réglé. Une maille est une case fixe de 0,01° (« i_j ») ; elle est lue entière ou « non évaluée »
-- avec son motif, jamais vide par défaut. Les objets d'une maille lue sont gardés tels que la source les écrit (GeoJSON,
-- propriétés déclarées). Le journal compte les requêtes du jour pour le budget ; aucune donnée de compte ni de site n'y
-- est écrite. Tables neuves : aucun verrou sur une table existante.
CREATE TABLE geodata_osm_mailles (
  couche text NOT NULL CHECK (couche IN ('voirie', 'bati')),
  maille text NOT NULL CHECK (maille ~ '^-?[0-9]{1,5}_-?[0-9]{1,4}$'),
  etat text NOT NULL CHECK (etat IN ('lue', 'non-evaluee')),
  motif text,
  base_osm timestamptz,
  lue_le timestamptz,
  tentee_le timestamptz NOT NULL DEFAULT now(),
  nb_objets integer NOT NULL DEFAULT 0 CHECK (nb_objets >= 0),
  ecartes integer NOT NULL DEFAULT 0 CHECK (ecartes >= 0),
  objets jsonb NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY (couche, maille),
  CONSTRAINT geodata_osm_mailles_motif CHECK ((etat = 'lue' AND lue_le IS NOT NULL) OR (etat = 'non-evaluee' AND motif IS NOT NULL))
);

CREATE TABLE geodata_osm_requetes (
  id bigserial PRIMARY KEY,
  faite_le timestamptz NOT NULL DEFAULT now(),
  couche text NOT NULL CHECK (couche IN ('voirie', 'bati')),
  statut integer
);
CREATE INDEX geodata_osm_requetes_faite_le_idx ON geodata_osm_requetes (faite_le);
