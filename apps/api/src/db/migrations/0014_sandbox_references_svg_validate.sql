-- F15, lot 1 : vérifier les références déjà archivées après le remplacement du CHECK.
ALTER TABLE public.sandbox_references_fichiers
  VALIDATE CONSTRAINT sandbox_references_fichiers_format_check;
