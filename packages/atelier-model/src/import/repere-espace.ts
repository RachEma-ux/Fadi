import type { Occurrence, Propriete } from "../modele.js";

/**
 * Repère des contours d'un espace déclaré. Le format natif donne ces contours dans un repère distinct de celui du plan,
 * sans dire ce qui relie les deux : leur place sur le plan n'est pas évaluée. L'absence de cette propriété ne dit rien.
 */
const CLE = "repere:relie-au-plan";

export const repereNonRelie = (): Record<string, Propriete> => ({ [CLE]: { valeur: false, provenance: "import", statut: "declaree" } });

/** `false` : la source ne relie pas ce repère au plan ; `null` : rien n'est dit. */
export const repereRelieAuPlan = (o: Pick<Occurrence, "proprietes">): false | null => (o.proprietes[CLE]?.valeur === false ? false : null);
