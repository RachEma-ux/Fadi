-- Sites de projet, revue G2 (21 décembre 2026, #884 7929567488) : traçabilité de la zone indicative reprise d'un site
-- privé GeoData. `zone_trace` garde sa source (nature KML, tracé ou sélection, identifiant et révision du site privé) et
-- signale des trous que la zone n'a pas pu porter (surface alors non évaluée). Les trous eux-mêmes restent dans `zone`
-- (Polygon à anneaux intérieurs). Colonne ajoutée sans défaut : l'ancien code l'ignore (retour arrière sans reprise).
ALTER TABLE sites_projet ADD COLUMN IF NOT EXISTS zone_trace jsonb;
