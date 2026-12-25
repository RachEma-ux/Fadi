-- Studio 05, Comparer : la révision 2 de la mesure d'une variante peut lire le contour gardé avec l'étude (0133). Elle
-- s'enregistre à côté de la révision 1, sans rien réécrire. NOT VALID : les lignes existantes satisfont déjà le contrôle.
ALTER TABLE studio05_resultats DROP CONSTRAINT studio05_resultats_methode_ck;
ALTER TABLE studio05_resultats ADD CONSTRAINT studio05_resultats_methode_ck CHECK ((
  (methode = 'emprise-couche-sur-perimetre/1' AND variante_id IS NULL AND variante_revision IS NULL)
  OR (methode IN ('emprise-couche-sur-variante/1', 'emprise-couche-sur-variante/2') AND variante_id <> zone_id AND variante_revision > 0)
) IS TRUE) NOT VALID;
