import { polygoneMetrique, qualifierRatio, toleranceAire, type AiresRatio } from "./ratio-spatial.js";

/**
 * Part d'une variante couverte par une couche (ASP, Comparer, étape 2). La variante est une zone GeoData contenue dans
 * le périmètre d'étude, commun à toutes les variantes. La couverture dit quelle part de ce périmètre la source renseigne,
 * d'après l'emprise déclarée à la publication (0129) ; sans déclaration elle reste nulle, « non évaluée ».
 */
export const definitionRatioVariante = {
  id: "emprise-couche-sur-variante", version: 1, unite: "%",
  usage: "mesure descriptive de couverture polygonale d'une variante",
  valeur: "100 × numérateur / dénominateur, conservée sans arrondi ; le numérateur est borné entre 0 et le dénominateur, dans la tolérance d'aire",
  numerateur: "aire de l'union des intersections des polygones de la couche avec la variante ; une superposition compte une fois",
  denominateur: "aire de la variante, trous déduits",
  exclusions: "hors variante, trous et contacts de bord",
  geometries: "polygones et multipolygones WGS 84 valides, entre 86 degrés sud et nord et larges de moins de 180 degrés ; rien n'est réparé",
  repere: "aires en EPSG:6933 (projection équivalente), celles de polygones dont les côtés sont droits dans cette projection ; contenance et couverture jugées en longitude et latitude, côtés droits en degrés",
  methode: "PostGIS, projection, intersection puis union pour les aires ; différence avec un contour élargi pour la contenance",
  source: "une seule couche, à la version et à l'empreinte exactes de la demande",
  contenance: "la variante est refusée quand son aire au-delà du périmètre d'étude élargi de 1,8e-7 degré dépasse la tolérance d'aire",
  couverture: "part du périmètre d'étude, et non de la variante, dans l'emprise déclarée à la publication : non évaluée sans déclaration ; 1 si l'aire du périmètre hors de l'emprise élargie de 1,8e-7 degré reste dans la tolérance d'aire ; sinon aire renseignée / aire du périmètre, toujours inférieure à 1",
  traitementLacunes: "dans la variante, une surface sans polygone est « non classée » et compte dans le dénominateur ; seule une couverture égale à 1 permet de comparer",
  tolerance: "aires : le plus grand de 0,000001 m² et de 16 epsilon machine × aire de référence, celle du périmètre pour la contenance et la couverture",
  precision: "100 × 0,0079 m × longueur du contour de la variante sur l'ellipsoïde, trous compris / aire de la variante, en points",
  egalite: "la précision de chaque mesure est ramenée à l'amplitude du repère de normalisation, puis pondérée comme le score ; deux scores dont l'écart reste dans leurs précisions réunies ne sont pas départagés. Cette relation n'est pas transitive : si A et B, puis B et C, ne sont pas départagées, A peut dépasser C nettement. Le rang est donc 1 plus le nombre de variantes nettement meilleures ; deux variantes nettement distinctes n'ont jamais le même rang : si A dépasse nettement C, toute variante nettement meilleure que A l'est aussi que C, et A s'y ajoute, donc C a toujours un rang plus loin",
  nonEvalue: "zone absente ou révisée, droit ou version non admis, géométrie invalide de la zone, de la variante ou d'un objet de la couche dont le rectangle englobant touche celui de la variante, même sans contact réel, variante hors du périmètre, aire nulle ou incohérente ; couverture non déclarée ou inférieure à 1 pour comparer",
  limites: [
    "un dépassement du périmètre ou une lacune de moins de 2 cm environ (1,8e-7 degré) n'est pas détecté",
    "un côté levé droit dans une projection métrique et long de plus de 400 m environ peut faire refuser à tort une variante au bord du périmètre, jamais la faire admettre à tort",
    "un côté long n'a pas le même tracé droit en degrés et en EPSG:6933 ; pour une variante de plusieurs kilomètres, l'écart sur la valeur est estimé à 0,01 point (estimation non mesurée) et peut dépasser la précision annoncée",
    "la précision ne porte que sur l'arrondi des sommets de la variante, pas sur l'exactitude de la source",
  ],
  territoire: "variante contenue dans le périmètre d'étude, hors pôles et franchissement de l’antiméridien",
  periode: "période déclarée de la version de couche",
  // Un sommet enregistré à 7 décimales de degré est déplacé d'au plus 0,5e-7 par axe, soit 0,71e-7 en diagonale. Deux
  // limites communes arrondies chacune de leur côté s'écartent donc d'au plus 1,42e-7 degré (1,6 cm). La valeur retenue,
  // 2 cm en latitude, laisse la place à la courbure d'un côté levé dans une projection métrique (0,2 cm pour 400 m).
  ecartBordDegres: 1.8e-7,
  // Le même arrondi déplace chaque sommet de la variante de 0,71e-7 degré, soit 0,79 cm au plus.
  arrondiSommetM: 0.0079,
} as const;

/** Polygone admis à la mesure, gardé en longitude et latitude : ses côtés y sont droits, comme dans GeoData. */
export const polygoneGeographique = (g: string) => `CASE WHEN (${polygoneMetrique(g)}) IS NOT NULL THEN ${g} END`;
/** Aire de `a` au-delà du bord de `b` : un écart de l'ordre de l'arrondi des sommets ne compte pas. */
const aireAuDela = (a: string, b: string) =>
  `ST_Area(ST_Transform(ST_Difference(${a}, ST_Buffer(${b}, ${definitionRatioVariante.ecartBordDegres})), 6933))`;

/** Variante à la révision courante de sa zone. $1 espace, $4-$5 variante et révision. */
const VARIANTE_COURANTE = "FROM geodata_zones WHERE id=$4 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$5";

// $1 espace, $2-$3 périmètre et révision, $4-$5 variante et révision, $6 couche. Rien n'est réparé.
// `variante` : clause FROM dont les lignes portent `geom`, le contour de la variante ; sa table se lit donc là où elle est écrite. Seul ce point diffère d'une révision de la méthode à l'autre.
export const composerRatioVariante = (variante: string) => `
WITH perimetre AS MATERIALIZED (
  SELECT ${polygoneGeographique("geom")} AS degres, ${polygoneMetrique("geom")} AS metrique
  FROM geodata_zones WHERE id=$2 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$3
), variante AS MATERIALIZED (
  SELECT geom, ${polygoneGeographique("geom")} AS degres, ${polygoneMetrique("geom")} AS metrique
  ${variante}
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
SELECT ST_Area(v.metrique) AS denominateur, ST_Perimeter(v.degres::geography) AS contour, coalesce(m.couverte, 0) AS couverte, m.refuses,
  ST_Area(p.metrique) AS perimetre, ${aireAuDela("v.degres", "p.degres")} AS "horsPerimetre",
  s.declaree AS "empriseDeclaree", ST_Area(ST_Intersection(s.metrique, p.metrique)) AS renseignee,
  ${aireAuDela("p.degres", "ST_Intersection(s.degres, p.degres)")} AS lacune
FROM perimetre p CROSS JOIN variante v CROSS JOIN source s CROSS JOIN mesures m`;

export const sqlRatioVariante = composerRatioVariante(VARIANTE_COURANTE);

export interface AiresVariante extends AiresRatio {
  /** Longueur du contour de la variante, trous compris, en mètres. */
  contour: number | null;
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
  const { perimetre, horsPerimetre, contour } = aires;
  if (!finie(perimetre) || perimetre <= 0) return { etat: "indisponible", motif: "perimetre" } as const;
  const ratio = qualifierRatio(aires);
  if (ratio.etat !== "mesure") return ratio;
  if (!finie(horsPerimetre) || !finie(contour) || contour <= 0) return { etat: "indisponible", motif: "incoherence" } as const;
  if (horsPerimetre > toleranceAire(perimetre)) return { etat: "indisponible", motif: "hors_perimetre" } as const;
  const lue = couvertureDuPerimetre(aires, perimetre);
  if (!lue.ok) return { etat: "indisponible", motif: "incoherence" } as const;
  // Un contour déplacé de l'arrondi change l'aire d'au plus contour × arrondi : la valeur bouge au plus d'autant de points.
  const precision = 100 * definitionRatioVariante.arrondiSommetM * contour / ratio.denominateurM2;
  return { ...ratio, precision, couverture: lue.couverture } as const;
}
