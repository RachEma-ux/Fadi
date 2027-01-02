/**
 * Partie de `geom` dans `zone`, en SQL. À employer dès que `geom` peut être une ligne : GEOS 3.9.0 (image postgis/postgis:16-3.4, CI et
 * serveur) rend vide l'intersection d'une ligne exactement nord-sud ou est-ouest placée en entier dans un polygone. Une ligne
 * entièrement dans la zone est donc gardée, avec les mêmes nœuds que ceux de `ST_Intersection`. Les deux arguments sont du SQL écrit
 * dans le code, jamais une valeur reçue.
 */
export const sqlIntersection = (geom: string, zone: string) =>
  `CASE WHEN ST_Dimension(${geom}) = 1 AND ST_Covers(${zone}, ${geom}) THEN ST_UnaryUnion(${geom}) ELSE ST_Intersection(${geom}, ${zone}) END`;
