-- GEO-OSM : cache des mailles OpenStreetMap lues à l'emprise (voirie et bâti voisin) et journal des requêtes vers le
-- fournisseur Overpass réglé. Une maille est une case fixe de 0,01° (« i_j ») ; elle est lue entière ou « non évaluée »
-- avec son motif, jamais vide par défaut. Les objets d'une maille lue sont gardés tels que la source les écrit (GeoJSON,
-- propriétés déclarées). Le journal compte les requêtes du jour pour le budget ; aucune donnée de compte ni de site n'y
-- est écrite. Tables neuves : aucun verrou sur une table existante.
--
-- Conservation (purge horaire `geodata_osm_retention_job`, `lib/geodata/osm-retention.ts`, par lots de 5 000) :
--  - journal : 30 jours (D-BD-11, durée des données techniques). Le budget ne lit que le jour courant ; 30 jours gardent
--    la trace de la consommation du fournisseur. En ajout seul : aucune modification, et aucune suppression d'une ligne
--    de moins de 30 jours (déclencheur ; aucun REVOKE, il serait perdu à la restauration, modèle 0011).
--  - cache : 90 jours après la dernière tentative (trois fois la validité de 30 jours d'une maille lue) ; au-delà, la
--    maille n'est plus servie même en secours et sa relecture la recrée.
CREATE TABLE geodata_osm_mailles (
  couche text NOT NULL,
  maille text NOT NULL,
  etat text NOT NULL,
  motif text,
  base_osm timestamptz,
  lue_le timestamptz,
  tentee_le timestamptz NOT NULL DEFAULT now(),
  nb_objets integer NOT NULL DEFAULT 0,
  ecartes integer NOT NULL DEFAULT 0,
  objets jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT geodata_osm_mailles_pkey PRIMARY KEY (couche, maille),
  CONSTRAINT geodata_osm_mailles_couche_ck CHECK (couche IN ('voirie', 'bati')),
  CONSTRAINT geodata_osm_mailles_maille_ck CHECK (maille ~ '^-?[0-9]{1,5}_-?[0-9]{1,4}$'),
  CONSTRAINT geodata_osm_mailles_etat_ck CHECK (etat IN ('lue', 'non-evaluee')),
  CONSTRAINT geodata_osm_mailles_nb_objets_ck CHECK (nb_objets >= 0),
  CONSTRAINT geodata_osm_mailles_ecartes_ck CHECK (ecartes >= 0),
  CONSTRAINT geodata_osm_mailles_motif_ck CHECK (
    (etat = 'lue' AND lue_le IS NOT NULL) OR (etat = 'non-evaluee' AND motif IS NOT NULL))
);
CREATE INDEX geodata_osm_mailles_tentee_le_idx ON geodata_osm_mailles (tentee_le);

CREATE TABLE geodata_osm_requetes (
  id bigint GENERATED ALWAYS AS IDENTITY,
  faite_le timestamptz NOT NULL DEFAULT now(),
  couche text NOT NULL,
  statut integer,
  CONSTRAINT geodata_osm_requetes_pkey PRIMARY KEY (id),
  CONSTRAINT geodata_osm_requetes_couche_ck CHECK (couche IN ('voirie', 'bati'))
);
CREATE INDEX geodata_osm_requetes_faite_le_idx ON geodata_osm_requetes (faite_le);

CREATE FUNCTION geodata_osm_requetes_immuable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.faite_le < now() - interval '30 days' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'geodata_osm_requete_immuable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER geodata_osm_requetes_no_update BEFORE UPDATE OR DELETE ON geodata_osm_requetes
  FOR EACH ROW EXECUTE FUNCTION geodata_osm_requetes_immuable();
