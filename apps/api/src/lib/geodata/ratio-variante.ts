import { polygoneMetrique, qualifierRatio, toleranceAire, type AiresRatio } from "./ratio-spatial.js";

/**
 * Part d'une variante couverte par une couche (ASP, Comparer, étape 2). La variante est une zone GeoData contenue dans
 * le périmètre d'étude, commun à toutes les variantes. La couverture dit quelle part de ce périmètre la source renseigne,
 * d'après l'emprise déclarée à la publication (0129) ; sans déclaration elle reste nulle, « non évaluée ».
 */
export const definitionRatioVariante = {
  id: "emprise-couche-sur-variante", version: 1, unite: "%",
  usage: "mesure descriptive de couverture polygonale d'une variante",
  exclusions: "hors variante, trous et contacts de bord",
  territoire: "variante contenue dans le périmètre d'étude, hors pôles et franchissement de l’antiméridien",
  periode: "période déclarée de la version de couche",
  // Un sommet enregistré à 7 décimales de degré est déplacé d'au plus 0,5e-7 par axe, soit 0,71e-7 en diagonale. Deux
  // limites communes arrondies chacune de leur côté s'écartent donc d'au plus 1,42e-7 degré (1,6 cm). La valeur retenue,
  // 2 cm en latitude, laisse la place à la courbure d'un côté levé dans une projection métrique (0,2 cm pour 400 m).
  ecartBordDegres: 1.8e-7,
} as const;

/** Polygone admis à la mesure, gardé en longitude et latitude : ses côtés y sont droits, comme dans GeoData. */
const polygoneGeographique = (g: string) => `CASE WHEN (${polygoneMetrique(g)}) IS NOT NULL THEN ${g} END`;
/** Aire de `a` au-delà du bord de `b` : un écart de l'ordre de l'arrondi des sommets ne compte pas. */
const aireAuDela = (a: string, b: string) =>
  `ST_Area(ST_Transform(ST_Difference(${a}, ST_Buffer(${b}, ${definitionRatioVariante.ecartBordDegres})), 6933))`;

// $1 espace, $2-$3 périmètre et révision, $4-$5 variante et révision, $6 couche. Rien n'est réparé.
export const sqlRatioVariante = `
WITH perimetre AS MATERIALIZED (
  SELECT ${polygoneGeographique("geom")} AS degres, ${polygoneMetrique("geom")} AS metrique
  FROM geodata_zones WHERE id=$2 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$3
), variante AS MATERIALIZED (
  SELECT geom, ${polygoneGeographique("geom")} AS degres, ${polygoneMetrique("geom")} AS metrique
  FROM geodata_zones WHERE id=$4 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$5
), source AS MATERIALIZED (
  SELECT ${polygoneGeographique("v.emprise_couverte")} AS degres, ${polygoneMetrique("v.emprise_couverte")} AS metrique, v.emprise_couverte IS NOT NULL AS declaree
  FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id WHERE c.id=$6
), candidats AS MATERIALIZED (
  SELECT ${polygoneMetrique("o.geom")} AS g
  FROM geodata_objets o JOIN variante z ON o.geom && z.geom WHERE o.couche_id=$6
), mesures AS (
  SELECT count(*) FILTER (WHERE c.g IS NULL)::integer AS refuses,
    ST_Area(ST_Union(ST_Intersection(c.g, z.metrique))) AS couverte
  FROM candidats c CROSS JOIN variante z
)
SELECT ST_Area(v.metrique) AS denominateur, coalesce(m.couverte, 0) AS couverte, m.refuses,
  ST_Area(p.metrique) AS perimetre, ${aireAuDela("v.degres", "p.degres")} AS "horsPerimetre",
  s.declaree AS "empriseDeclaree", ST_Area(ST_Intersection(s.metrique, p.metrique)) AS renseignee,
  ${aireAuDela("p.degres", "ST_Intersection(s.degres, p.degres)")} AS lacune
FROM perimetre p CROSS JOIN variante v CROSS JOIN source s CROSS JOIN mesures m`;

export interface AiresVariante extends AiresRatio {
  perimetre: number | null;
  /** Part de la variante au-delà du bord du périmètre et de l'arrondi des sommets. */
  horsPerimetre: number | null;
  empriseDeclaree: boolean;
  renseignee: number | null;
  /** Part du périmètre que l'emprise déclarée laisse vide, au-delà de l'arrondi des sommets. */
  lacune: number | null;
}

const finie = (v: number | null): v is number => v !== null && Number.isFinite(v);

/** Proportion du périmètre renseignée par la source : null sans déclaration, jamais 0 ni 1 par défaut. */
function couvertureDuPerimetre({ empriseDeclaree, renseignee, lacune }: AiresVariante, perimetre: number) {
  if (!empriseDeclaree) return { ok: true, couverture: null } as const;
  const tolerance = toleranceAire(perimetre);
  if (!finie(renseignee) || !finie(lacune) || lacune < 0 || renseignee < -tolerance || renseignee > perimetre + tolerance) return { ok: false } as const;
  // Une lacune réelle, même infime, ne s'arrondit jamais à une couverture complète.
  const couverture = lacune <= tolerance ? 1 : Math.min(Math.max(0, renseignee / perimetre), 1 - Number.EPSILON);
  return { ok: true, couverture } as const;
}

export function qualifierRatioVariante(aires: AiresVariante) {
  const { perimetre, horsPerimetre } = aires;
  if (!finie(perimetre) || perimetre <= 0) return { etat: "indisponible", motif: "perimetre" } as const;
  const ratio = qualifierRatio(aires);
  if (ratio.etat !== "mesure") return ratio;
  if (!finie(horsPerimetre)) return { etat: "indisponible", motif: "incoherence" } as const;
  if (horsPerimetre > toleranceAire(perimetre)) return { etat: "indisponible", motif: "hors_perimetre" } as const;
  const lue = couvertureDuPerimetre(aires, perimetre);
  if (!lue.ok) return { etat: "indisponible", motif: "incoherence" } as const;
  return { ...ratio, couverture: lue.couverture } as const;
}
