-- F20, lot 0 : huit commandes ou outils récents par compte, sans changer le schéma de départ gelé.
ALTER TABLE public.sandbox_tool_preferences
  ADD COLUMN IF NOT EXISTS recent jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.sandbox_tool_preferences
  DROP CONSTRAINT IF EXISTS sandbox_tool_preferences_recent_check,
  ADD CONSTRAINT sandbox_tool_preferences_recent_check
  CHECK (jsonb_typeof(recent) = 'array' AND jsonb_array_length(recent) <= 8) NOT VALID;
