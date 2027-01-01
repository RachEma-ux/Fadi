-- GWS-556 : végétation et eau lues à l'emprise par le même connecteur OpenStreetMap que la voirie et le bâti (0126), avec
-- la même fiche, le même cache par espace et le même quota. Seules les listes de couches admises changent.
--
-- Les deux contraintes s'élargissent : toute ligne déjà écrite les respecte, elles sont donc posées NOT VALID (verrou
-- bref, aucun parcours) ; la validation, sans effet sur les lignes nouvelles, viendrait dans une migration suivante.
ALTER TABLE geodata_osm_mailles
  DROP CONSTRAINT geodata_osm_mailles_couche_ck,
  ADD CONSTRAINT geodata_osm_mailles_couche_ck CHECK (couche IN ('voirie', 'bati', 'vegetation', 'eau')) NOT VALID;

ALTER TABLE geodata_osm_requetes
  DROP CONSTRAINT geodata_osm_requetes_couche_ck,
  ADD CONSTRAINT geodata_osm_requetes_couche_ck CHECK (couche IN ('voirie', 'bati', 'vegetation', 'eau')) NOT VALID;
