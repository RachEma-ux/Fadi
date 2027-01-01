import type { Commande } from "../commandes/index.js";
import type { ModeleAtelier, Occurrence, OccurrenceQuelconque, Propriete } from "../modele.js";

/**
 * Repère des contours d'un espace déclaré. Le format natif donne ces contours dans un repère distinct de celui du plan,
 * sans dire ce qui relie les deux : leur place sur le plan n'est pas évaluée. L'absence de cette propriété ne dit rien.
 */
const CLE = "repere:relie-au-plan";

export const repereNonRelie = (): Record<string, Propriete> => ({ [CLE]: { valeur: false, provenance: "import", statut: "declaree" } });

/** `false` : la source ne relie pas ce repère au plan ; `true` : quelqu'un a déclaré l'espace en place ; `null` : rien n'est dit. */
export const repereRelieAuPlan = (o: Pick<Occurrence, "proprietes">): boolean | null => {
  const v = o.proprietes[CLE]?.valeur;
  return typeof v === "boolean" ? v : null;
};

/** Déclare en place sur le plan les espaces de repère non relié, ou retire cette déclaration ; les autres objets ne changent pas. */
export const declarerEnPlaceSurLePlan = (objets: readonly Pick<Occurrence, "id" | "proprietes">[], enPlace: boolean): Commande[] =>
  objets.filter((o) => repereRelieAuPlan(o) === !enPlace).map((o) => ({ type: "propriete.definir", params: { id: o.id, nom: CLE, valeur: enPlace, provenance: enPlace ? "saisie" : "import" } }));

/** Une copie n'a rien déclaré : l'espace créé par une commande repart « non relié », quelle que soit la déclaration de l'original. */
export function oublierDeclarationsCopiees(etat: ModeleAtelier, crees: readonly string[]): ModeleAtelier {
  const objets: Record<string, OccurrenceQuelconque> = {};
  for (const id of crees) {
    const o = etat.objets[id];
    if (o && repereRelieAuPlan(o)) objets[id] = { ...o, proprietes: { ...o.proprietes, ...repereNonRelie() } };
  }
  return Object.keys(objets).length ? { ...etat, objets: { ...etat.objets, ...objets } } : etat;
}
