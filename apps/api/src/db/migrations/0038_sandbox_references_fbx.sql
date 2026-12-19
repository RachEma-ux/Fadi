-- F15.7 : enregistrer le fichier FBX reçu tel quel dans l’archive Planche (D-GD-29).
-- Numérotée 0038 à l’intégration (après 0035-0036 LAZ de F15.5 et 0037 de F23.3) : garde laz, ajoute fbx.
-- Préserver l'ensemble existant ; NOT VALID limite le blocage à la modification du schéma.
ALTER TABLE public.sandbox_references_fichiers
  DROP CONSTRAINT IF EXISTS sandbox_references_fichiers_format_check,
  ADD CONSTRAINT sandbox_references_fichiers_format_check
  CHECK (format IN ('obj', 'stl', 'ifc', 'pdf', 'ifczip', 'gltf', 'glb', 'ply', '3mf', 'dae', '3ds', 'fbx', 'kml', 'kmz', 'prj', 'las', 'laz', 'xyz', 'pts', 'svg')) NOT VALID;
