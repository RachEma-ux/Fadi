-- F15.3 : archiver le fichier STEP reçu dans la table des références Planche.
-- La contrainte conserve les formats existants et ajoute uniquement le STEP canonique.
ALTER TABLE public.sandbox_references_fichiers
  DROP CONSTRAINT IF EXISTS sandbox_references_fichiers_format_check,
  ADD CONSTRAINT sandbox_references_fichiers_format_check
  CHECK (format IN ('obj', 'stl', 'ifc', 'pdf', 'ifczip', 'gltf', 'glb', 'ply', '3mf', 'dae', '3ds', 'fbx', 'kml', 'kmz', 'prj', 'las', 'laz', 'xyz', 'pts', 'svg', 'step')) NOT VALID;
