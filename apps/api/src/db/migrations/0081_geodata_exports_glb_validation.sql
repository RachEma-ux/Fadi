-- L11 : valider séparément les contraintes de la migration 0080.
ALTER TABLE geodata_exports_diagramme
  VALIDATE CONSTRAINT geodata_exports_diagramme_format_check,
  VALIDATE CONSTRAINT geodata_exports_diagramme_pose_glb_check;
