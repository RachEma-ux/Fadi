-- F15.7 : étape de validation après la migration additive précédente.
ALTER TABLE public.sandbox_references_fichiers
  VALIDATE CONSTRAINT sandbox_references_fichiers_format_check;
