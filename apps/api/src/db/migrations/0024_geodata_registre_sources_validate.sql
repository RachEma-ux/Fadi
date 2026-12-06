-- GeoData SU-1 : valider le rôle « registre » des fichiers archivés sans prolonger le verrou de la migration 0023.
ALTER TABLE geodata_fichiers
  VALIDATE CONSTRAINT geodata_fichiers_role_check;
