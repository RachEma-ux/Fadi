-- ASP, Comparer, étape 2 : résultats mesurés sur une variante. La zone de la ligne reste le périmètre d'étude ; la
-- variante est une seconde zone GeoData, désignée par sa révision exacte. Les résultats déjà enregistrés n'en ont pas.
ALTER TABLE studio05_resultats ADD COLUMN variante_id text;
ALTER TABLE studio05_resultats ADD COLUMN variante_revision integer;
-- L'ancien contrôle n'admettait qu'une méthode. NOT VALID : les lignes existantes satisfont déjà la première branche.
ALTER TABLE studio05_resultats DROP CONSTRAINT studio05_resultats_methode_check;
ALTER TABLE studio05_resultats ADD CONSTRAINT studio05_resultats_methode_ck CHECK ((
  (methode = 'emprise-couche-sur-perimetre/1' AND variante_id IS NULL AND variante_revision IS NULL)
  OR (methode = 'emprise-couche-sur-variante/1' AND variante_id <> zone_id AND variante_revision > 0)
) IS TRUE) NOT VALID;
