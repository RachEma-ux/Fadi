-- F20, lot 0 : valider la contrainte sans prolonger le verrou de la migration d'ajout.
ALTER TABLE public.sandbox_tool_preferences
  VALIDATE CONSTRAINT sandbox_tool_preferences_recent_check;
