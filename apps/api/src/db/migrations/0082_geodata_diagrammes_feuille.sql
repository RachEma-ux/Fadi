-- GDE-b D3 (relecture) : la feuille de plan devient une colonne et chaque révision porte exactement deux traces.
-- 0076 est déjà appliquée : le delta vient ici. Contraintes posées NOT VALID (aucun parcours sous verrou),
-- validées par 0083. La colonne est nullable sans défaut : aucune réécriture de la table.
ALTER TABLE geodata_diagrammes
  ADD COLUMN feuille jsonb NULL,
  ADD CONSTRAINT geodata_diagrammes_feuille_check
    CHECK (feuille IS NULL OR jsonb_typeof(feuille) = 'object') NOT VALID,
  DROP CONSTRAINT geodata_diagrammes_check,
  ADD CONSTRAINT geodata_diagrammes_check
    CHECK ((definition->>'id' = id AND definition->>'revision' = revision::text
      AND definition->>'format' = 'geospatial-diagram/1'
      AND definition#>>'{demande,zone,zoneId}' = zone_id
      AND CASE WHEN jsonb_typeof(traces) = 'array' THEN jsonb_array_length(traces) = 2 ELSE false END) IS TRUE) NOT VALID;
