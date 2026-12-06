-- F15, lot 5 : archiver les LAZ d'origine. Liste de 0013_svg avec LAZ ajouté, base historique inchangée.
-- NOT VALID vérifie immédiatement les nouvelles lignes sans scanner les archives sous le verrou exclusif.
ALTER TABLE public.sandbox_references_fichiers
  DROP CONSTRAINT IF EXISTS sandbox_references_fichiers_format_check,
  ADD CONSTRAINT sandbox_references_fichiers_format_check
  CHECK (format IN ('obj', 'stl', 'ifc', 'pdf', 'ifczip', 'gltf', 'glb', 'ply', '3mf', 'dae', '3ds', 'kml', 'kmz', 'prj', 'las', 'xyz', 'pts', 'svg', 'laz')) NOT VALID;
