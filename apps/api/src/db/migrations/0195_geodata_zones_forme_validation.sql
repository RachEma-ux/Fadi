-- A04 : valider avec un verrou léger la contrainte installée par la migration 0193.
ALTER TABLE geodata_zones VALIDATE CONSTRAINT geodata_zones_forme_ck;
