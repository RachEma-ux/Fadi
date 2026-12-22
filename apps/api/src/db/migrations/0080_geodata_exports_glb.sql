-- L11 : le ticket d’export existant porte aussi la pose GLB de la révision.
-- Une pose rassemblée a un espacement nul. Les formats 2D gardent NULL.
ALTER TABLE geodata_exports_diagramme
  ADD COLUMN espacement_m double precision,
  DROP CONSTRAINT geodata_exports_diagramme_format_check,
  ADD CONSTRAINT geodata_exports_diagramme_format_check CHECK (format IN ('svg', 'pdf', 'dxf', 'glb')) NOT VALID,
  ADD CONSTRAINT geodata_exports_diagramme_pose_glb_check CHECK (
    (format = 'glb' AND calque IS NULL AND espacement_m IS NOT NULL
      AND espacement_m >= 0 AND espacement_m < 'Infinity'::double precision)
    OR (format <> 'glb' AND espacement_m IS NULL)
  ) NOT VALID;
