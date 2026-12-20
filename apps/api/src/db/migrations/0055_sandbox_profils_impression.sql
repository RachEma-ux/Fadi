-- F22.2 : plateaux d'impression du compte. Le dessin n'embarque pas ces données personnelles.
CREATE TABLE sandbox_profils_impression (
  proprietaire_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  profils jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT sandbox_profils_impression_borne CHECK (
    jsonb_typeof(profils) = 'object'
    AND jsonb_array_length(jsonb_path_query_array(profils, '$.*')) <= 20
  )
);
