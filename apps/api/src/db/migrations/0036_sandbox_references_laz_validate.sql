-- F15, lot 5 : valider la contrainte étendue dans une migration séparée.
ALTER TABLE public.sandbox_references_fichiers
  VALIDATE CONSTRAINT sandbox_references_fichiers_format_check;
