/**
 * Contrôle unique à l'ouverture d'une copie qui sort du compte de son auteur (lien de consultation, présentation publiée) :
 * la position n'y est servie que si `positionAccordee` le dit, droit relu à chaque ouverture.
 */
import { pool } from "../db/client.js";
import { projetsOuverts, projetsSupprimesPar, projetsTraces, type PointDuProjet } from "./position-projet.js";

/** Ce que l'auteur a demandé et que le serveur a relevé à la création : sa Planche, ses projets, le lieu montré. */
export interface DroitDePosition { readonly planche: string; readonly projets: readonly string[]; readonly points: readonly PointDuProjet[] }

export const tousOuverts = async (compte: string, projets: readonly string[]): Promise<boolean> => {
  const ouverts = await projetsOuverts(compte, projets);
  return projets.every((p) => ouverts.has(p));
};

/**
 * L'auteur a-t-il encore le droit d'export sur les projets relevés à la création et sur tous ceux que la trace donne
 * aujourd'hui ? Détacher la Planche, ou la rattacher ailleurs, ne le rend pas. `null`, ou un relevé vide : jamais.
 */
export async function positionAccordee(auteur: string, droit: DroitDePosition | null): Promise<boolean> {
  if (!droit?.projets.length) return false;
  if ((await pool.query("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [auteur, droit.planche])).rowCount !== 1) return false;
  const supprimes = await projetsSupprimesPar(auteur, droit.projets);
  return tousOuverts(auteur, [...new Set([...droit.projets.filter((p) => !supprimes.has(p)), ...await projetsTraces(auteur, droit.planche, droit.points)])]);
}
