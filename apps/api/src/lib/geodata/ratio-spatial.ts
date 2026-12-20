// Mesure descriptive d'une seule couche. Une même surface peut participer à plusieurs études indépendantes.
export const definitionRatioSpatial = {
  id: "emprise-couche-sur-perimetre", version: 1, unite: "%",
  usage: "mesure descriptive de couverture polygonale",
  categories: "tous les polygones de la seule couche sélectionnée",
  exclusions: "hors périmètre, trous et contacts de bord",
  territoire: "périmètre sélectionné, hors pôles et franchissement de l’antiméridien",
  periode: "période déclarée de la version de couche",
  sourceDefinition: "Studio 05, concept Analyse de sites §9", clauseReglementaire: null,
  numerateur: "union des polygones de la couche intersectés avec le périmètre",
  denominateur: "aire mesurée du périmètre avec ses trous",
  repere: "EPSG:6933", methode: "PostGIS, projection puis intersection et union",
  traitementLacunes: "non classées", arrondiAffichage: 2, toleranceM2: 1e-6,
} as const;

// Le prédicat d'enveloppe utilise l'index de la couche. On refuse les objets candidats invalides
// avant toute intersection GEOS. Les contacts de bord ont une aire nulle.
export const sqlRatioSpatial = `
WITH zone AS MATERIALIZED (
  SELECT geom, CASE WHEN ST_SRID(geom) = 4326 AND NOT ST_IsEmpty(geom)
  AND ST_GeometryType(geom) IN ('ST_Polygon', 'ST_MultiPolygon') AND ST_IsValid(geom)
  AND ST_XMin(geom) >= -180 AND ST_XMax(geom) <= 180
  AND ST_YMin(geom) >= -86 AND ST_YMax(geom) <= 86 AND ST_XMax(geom) - ST_XMin(geom) < 180 THEN ST_Transform(geom, 6933) END AS metrique
  FROM geodata_zones WHERE id=$1 AND espace_id=$2 AND nature='zone' AND etat='active' AND revision=$3
), candidats AS MATERIALIZED (
  SELECT CASE WHEN ST_SRID(o.geom) = 4326 AND NOT ST_IsEmpty(o.geom)
  AND ST_GeometryType(o.geom) IN ('ST_Polygon', 'ST_MultiPolygon') AND ST_IsValid(o.geom)
  AND ST_XMin(o.geom) >= -180 AND ST_XMax(o.geom) <= 180
  AND ST_YMin(o.geom) >= -86 AND ST_YMax(o.geom) <= 86 AND ST_XMax(o.geom) - ST_XMin(o.geom) < 180 THEN ST_Transform(o.geom, 6933) END AS g
  FROM geodata_objets o JOIN zone z ON o.geom && z.geom WHERE o.couche_id=$4
), mesures AS (
  SELECT count(*) FILTER (WHERE c.g IS NULL)::integer AS refuses,
    ST_Area(ST_Union(ST_Intersection(c.g, z.metrique))) AS couverte
  FROM candidats c CROSS JOIN zone z
)
SELECT ST_Area(z.metrique) AS denominateur, coalesce(m.couverte, 0) AS couverte, m.refuses
FROM zone z CROSS JOIN mesures m`;

export interface AiresRatio { denominateur: number | null; couverte: number; refuses: number }

export function qualifierRatio({ denominateur, couverte, refuses }: AiresRatio) {
  if (denominateur === null || !Number.isFinite(denominateur) || denominateur <= 0)
    return { etat: "indisponible", motif: "denominateur" } as const;
  if (refuses > 0) return { etat: "indisponible", motif: "geometries", refuses } as const;
  const tolerance = Math.max(definitionRatioSpatial.toleranceM2, denominateur * Number.EPSILON * 16);
  if (!Number.isFinite(couverte) || couverte < -tolerance || couverte > denominateur + tolerance)
    return { etat: "indisponible", motif: "incoherence" } as const;
  const numerateurM2 = Math.min(denominateur, Math.max(0, couverte));
  return { etat: "mesure", numerateurM2, denominateurM2: denominateur,
    nonClasseM2: denominateur - numerateurM2, pourcentage: 100 * (numerateurM2 / denominateur) } as const;
}
