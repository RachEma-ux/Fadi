import { METHODE_SEUIL_VARIANTE } from "@parcours/domain-model";
import { requete, type Executeur } from "./acces.js";
import { definitionRatioVariante, polygoneGeographique } from "./ratio-variante.js";

/**
 * Contrainte dure sur une variante (ASP, Comparer, étape 6) : un seuil saisi par la personne sur la part mesurée par
 * `emprise-couche-sur-variante`. La mesure et sa définition ne changent pas ; seule la façon de trancher est écrite ici.
 */
export const definitionContrainteVariante = {
  id: METHODE_SEUIL_VARIANTE.id, version: 1, unite: "%",
  mesure: `${definitionRatioVariante.id}, révision ${definitionRatioVariante.version}`,
  controle: "seuil saisi par la personne, « au plus » ou « au moins » ; aucun seuil n'est fourni",
  comparaison: "la mesure est respectée ou non quand son écart au seuil dépasse sa précision ; sinon la contrainte est non évaluée",
  recouvrementNul: "la part vaut exactement 0 % quand la variante et tous les morceaux de la couche sont distants de plus de 1,8e-7 degré : l'arrondi des sommets ne peut pas cacher un recouvrement",
  recouvrementTotal: "la part vaut exactement 100 % quand la variante est contenue dans l'union des morceaux de la couche, à plus de 1,8e-7 degré de son bord, trous et interstices compris",
  contact: "une variante qui touche la couche ou son bord, ou qui en est plus proche, garde sa précision : un seuil de 0 % ou de 100 % reste alors non évalué",
  repere: "distances et inclusion jugées en longitude et latitude, côtés droits en degrés",
  effet: "une contrainte non respectée écarte la variante ; une contrainte non évaluée suspend son classement",
  limites: [
    "la distance tient compte de l'arrondi des sommets, pas de l'exactitude de la source",
    "une contrainte respectée ne dit rien de la conformité au règlement",
  ],
  ecartBordDegres: definitionRatioVariante.ecartBordDegres,
} as const;

const ECART = definitionContrainteVariante.ecartBordDegres;

// $1 espace, $2-$3 variante et révision, $4 couche. L'enveloppe est élargie pour voir les morceaux voisins sans contact.
export const sqlBordVariante = `
WITH variante AS MATERIALIZED (
  SELECT ${polygoneGeographique("geom")} AS g
  FROM geodata_zones WHERE id=$2 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$3
), voisins AS MATERIALIZED (
  SELECT ${polygoneGeographique("o.geom")} AS g
  FROM geodata_objets o JOIN variante v ON o.geom && ST_Expand(v.g, ${2 * ECART}) WHERE o.couche_id=$4
), couche AS (
  SELECT count(*) FILTER (WHERE n.g IS NULL)::integer AS refuses, min(ST_Distance(n.g, v.g)) AS distance, ST_Union(n.g) AS g
  FROM voisins n CROSS JOIN variante v
)
SELECT c.refuses, c.distance, coalesce(ST_Covers(c.g, v.g), false) AS contenue, ST_Distance(ST_Boundary(c.g), v.g) AS "distanceBord"
FROM variante v CROSS JOIN couche c WHERE v.g IS NOT NULL`;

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
): Promise<0 | 100 | null> {
  if (valeur > precision && valeur < 100 - precision) return null;
  const [bord] = await requete<BordVariante>(sqlBordVariante, [espaceId, variante.id, variante.revision, coucheId], ex);
  const part = partCertaine(bord);
  // La mesure et la géométrie doivent s'accorder ; sinon la mesure garde sa précision.
  return part !== null && Math.abs(part - valeur) <= precision ? part : null;
}
