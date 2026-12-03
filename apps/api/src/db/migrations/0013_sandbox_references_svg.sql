-- F15, lot 1 : archiver les SVG sans modifier la base historique.
-- NOT VALID garde le verrou exclusif bref ; la migration suivante valide les lignes existantes.
ALTER TABLE public.sandbox_references_fichiers
  DROP CONSTRAINT IF EXISTS sandbox_references_fichiers_format_check,
  ADD CONSTRAINT sandbox_references_fichiers_format_check
  CHECK (format IN ('obj', 'stl', 'ifc', 'pdf', 'ifczip', 'gltf', 'glb', 'ply', '3mf', 'dae', '3ds', 'kml', 'kmz', 'prj', 'las', 'xyz', 'pts', 'svg')) NOT VALID;
