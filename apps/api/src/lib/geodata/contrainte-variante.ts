import { requete, type Executeur } from "./acces.js";
import { definitionRatioVariante, polygoneGeographique } from "./ratio-variante.js";

/**
 * Contrainte dure sur une variante (ASP, Comparer, étape 6) : un seuil saisi par la personne sur la part mesurée par
 * `emprise-couche-sur-variante`. La mesure et sa définition ne changent pas ; seule la façon de trancher est écrite ici.
 */
export const definitionContrainteVariante = {
  // Même identifiant que `METHODE_SEUIL_VARIANTE` du modèle Studio : GeoData ne l'importe pas (test d'indépendance),
  // l'égalité est vérifiée côté Studio (`studio05-autorite-variantes.test.ts`).
  id: "seuil-emprise-couche-sur-variante", version: 1, unite: "%",
  mesure: `${definitionRatioVariante.id}, révision ${definitionRatioVariante.version}`,
  controle: "seuil saisi par la personne, « au plus » ou « au moins » ; tout autre comparateur laisse la contrainte non évaluée ; aucun seuil n'est fourni",
  comparaison: "la contrainte est respectée ou non quand l'écart entre la part mesurée et le seuil dépasse la précision de la mesure ; sinon elle est non évaluée, sauf si la part est établie",
  partEtablie: "une part établie à 0 % ou à 100 % tranche la contrainte sans tenir compte de la précision ; la valeur enregistrée reste la mesure",
  recouvrementNul: "la part est établie à 0 % quand tous les morceaux de la couche sont à plus de 1,8e-7 degré de la variante : l'arrondi des sommets ne peut pas cacher un recouvrement",
  recouvrementTotal: "la part est établie à 100 % quand la variante est contenue dans l'union des morceaux de la couche, à plus de 1,8e-7 degré de son bord, trous et interstices compris",
  conditions: "rien n'est établi si un objet de la couche dont l'enveloppe est à 3,6e-7 degré ou moins de celle de la variante n'est pas mesurable, ni si la part établie s'écarte de la mesure de plus que sa précision",
  contact: "quand la variante n'est pas contenue dans la couche mais en est à 1,8e-7 degré ou moins, ou quand elle y est contenue à 1,8e-7 degré ou moins de son bord, la part n'est pas établie : la contrainte reste non évaluée si le seuil est à portée de la précision de la mesure, et la mesure tranche sinon",
  repere: "distances et inclusion jugées en longitude et latitude, côtés droits en degrés",
  effet: "une contrainte non respectée écarte la variante ; une contrainte non évaluée suspend son classement",
  limites: [
    "la distance tient compte de l'arrondi des sommets, pas de l'exactitude de la source",
    "une contrainte respectée ne dit rien de la conformité au règlement",
  ],
  ecartBordDegres: definitionRatioVariante.ecartBordDegres,
} as const;

const ECART = definitionContrainteVariante.ecartBordDegres;
/** Écart d'enveloppes au-delà duquel un objet n'est pas un voisin (`conditions`). */
const VOISINAGE = 2 * ECART;

/** Comparateurs que la définition couvre. */
export const comparateurAdmis = (comparateur: string): boolean => comparateur === "<=" || comparateur === ">=";

// $1 espace, $2-$3 variante et révision, $4 couche. L'enveloppe est élargie pour voir les morceaux voisins sans contact.
// `&&` compare des enveloppes arrondies vers l'extérieur : il sert l'index, et les quatre bornes exactes tranchent.
// `variante` : clause FROM dont les lignes portent `geom`, comme pour la mesure.
export const composerBordVariante = (variante: string) => `
WITH variante AS MATERIALIZED (
  SELECT ${polygoneGeographique("geom")} AS g
  ${variante}
), voisins AS MATERIALIZED (
  SELECT ${polygoneGeographique("o.geom")} AS g
  FROM geodata_objets o JOIN variante v ON o.geom && ST_Expand(v.g, ${VOISINAGE})
    AND ST_XMin(o.geom) <= ST_XMax(v.g) + ${VOISINAGE} AND ST_XMax(o.geom) >= ST_XMin(v.g) - ${VOISINAGE}
    AND ST_YMin(o.geom) <= ST_YMax(v.g) + ${VOISINAGE} AND ST_YMax(o.geom) >= ST_YMin(v.g) - ${VOISINAGE}
  WHERE o.couche_id=$4
), couche AS (
  SELECT count(*) FILTER (WHERE n.g IS NULL)::integer AS refuses, min(ST_Distance(n.g, v.g)) AS distance, ST_Union(n.g) AS g
  FROM voisins n CROSS JOIN variante v
)
SELECT c.refuses, c.distance, coalesce(ST_Covers(c.g, v.g), false) AS contenue, ST_Distance(ST_Boundary(c.g), v.g) AS "distanceBord"
FROM variante v CROSS JOIN couche c WHERE v.g IS NOT NULL`;

export const sqlBordVariante = composerBordVariante(
  "FROM geodata_zones WHERE id=$2 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$3");

export interface BordVariante {
  refuses: number;
  /** Du morceau le plus proche, en degrés ; `null` si aucun n'est voisin. */
  distance: number | null;
  contenue: boolean;
  /** Au bord de l'union des morceaux, en degrés. */
  distanceBord: number | null;
}

/** 0 ou 100 quand la géométrie l'établit malgré l'arrondi des sommets, sinon `null`. */
export function partCertaine(bord: BordVariante | undefined): 0 | 100 | null {
  if (!bord || bord.refuses > 0) return null;
  if (bord.distance === null || bord.distance > ECART) return 0;
  return bord.contenue && bord.distanceBord !== null && bord.distanceBord > ECART ? 100 : null;
}

/** Part établie sans erreur d'arrondi. Seule une mesure à portée de 0 % ou de 100 % demande cette lecture. */
export async function lirePartCertaine(
  ex: Executeur, espaceId: string, variante: { id: string; revision: number }, coucheId: string,
  { valeur, precision = 0 }: { valeur: number; precision?: number | undefined },
  /** Autre lecture du contour, avec ses propres valeurs à partir de $5. */
  lecture: { sql: string; valeurs: readonly unknown[] } = { sql: sqlBordVariante, valeurs: [] },
): Promise<0 | 100 | null> {
  if (valeur > precision && valeur < 100 - precision) return null;
  const [bord] = await requete<BordVariante>(lecture.sql, [espaceId, variante.id, variante.revision, coucheId, ...lecture.valeurs], ex);
  const part = partCertaine(bord);
  return part !== null && partAccordee(part, { valeur, precision }) ? part : null;
}

/** Une part établie vaut 0 ou 100 et s'accorde avec la mesure ; sinon la mesure garde sa précision. */
export const partAccordee = (part: number, { valeur, precision = 0 }: { valeur: number; precision?: number | undefined }): boolean =>
  (part === 0 || part === 100) && Math.abs(part - valeur) <= precision;
