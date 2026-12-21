-- GDE-b D3 : valider séparément les deux contraintes posées NOT VALID par 0082.
ALTER TABLE geodata_diagrammes
  VALIDATE CONSTRAINT geodata_diagrammes_feuille_check,
  VALIDATE CONSTRAINT geodata_diagrammes_check;
