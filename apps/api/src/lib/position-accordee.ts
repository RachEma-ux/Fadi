/**
 * Contrôle unique à l'ouverture d'une copie qui sort du compte de son auteur (lien de consultation, présentation publiée) :
 * la position n'y est servie que si `positionAccordee` le dit, droit relu à chaque ouverture.
 */
import { coupleEcritPresDe, type Modele } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { lireIsole } from "./projet-contenus/lecture-isolee.js";
import { comparable, type Lieu, lieuxRetenus, pointsDuDessin, projetsOuverts, projetsSupprimesPar, projetsTraces } from "./position-projet.js";

/** Ce que l'auteur a demandé et que le serveur a relevé à la création : sa Planche, ses projets, le dessin montré. */
export interface DroitDePosition { readonly planche: string; readonly projets: readonly string[]; readonly dessin: Modele }

export const tousOuverts = async (compte: string, projets: readonly string[]): Promise<boolean> => {
  const ouverts = await projetsOuverts(compte, projets);
  return projets.every((p) => ouverts.has(p));
};

const PRES_DEGRES = 0.02, PRES_METRES = 2_000;
/** Les deux axes d'un même lieu sont-ils parmi ces nombres ? */
const deuxAxes = (nombres: readonly number[], [x, y]: readonly [number, number], marge: number) => {
  const pres = (axe: number) => nombres.findIndex((n) => Math.abs(Math.abs(n) - Math.abs(axe)) < marge);
  return pres(x) >= 0 && pres(y) >= 0 && pres(x) !== pres(y);
};
/** Un objet du dessin garde-t-il l'un de ces lieux ? Les degrés ne se cherchent que dans les données jointes : ailleurs, ce sont des mètres. */
export function repeteUnLieu(dessin: Modele, lieux: readonly Lieu[]): boolean {
  const degres = lieux.flatMap((l) => l.degres), projetes = lieux.flatMap((l) => l.projetes);
  const aVoir: { v: unknown; donnees: boolean }[] = [{ v: dessin, donnees: false }];
  while (aVoir.length) {
    const { v, donnees } = aVoir.pop()!;
    if (typeof v === "string" && donnees && coupleEcritPresDe(v, degres)) return true;
    if (typeof v !== "object" || v === null) continue;
    const nombres = Object.values(v).filter((n): n is number => typeof n === "number");
    if (nombres.length > 1 && (projetes.some((p) => deuxAxes(nombres, p, PRES_METRES)) || (donnees && degres.some((p) => deuxAxes(nombres, p, PRES_DEGRES))))) return true;
    for (const [k, x] of Object.entries(v)) if (typeof x === "object" || typeof x === "string") aVoir.push({ v: x, donnees: donnees || k === "donnees" });
  }
  return false;
}
/**
 * Ce dessin dit-il un lieu que son auteur ne peut pas ou plus montrer ? Seulement s'il a de tels lieux : ses textes et sa
 * géométrie passent alors le contrôle d'une copie sans position, et un système non reconnu suffit à refuser.
 */
export async function ditUnLieuRetenu(auteur: string, dessin: Modele): Promise<boolean> {
  const lieux = await lieuxRetenus(auteur);
  if (!lieux.length) return false;
  if (!await comparable(pointsDuDessin(dessin)) || repeteUnLieu(dessin, lieux)) return true;
  const lue = await lireIsole(`lieu:${auteur}`, async () => ({ genre: "consultation", nom: "", modele: JSON.stringify(dessin), accordee: false, depot: false, connus: lieux.flatMap((l) => l.degres) }), false);
  return lue?.etat !== "lu" || !lue.reponse.ok;
}

/**
 * L'auteur a-t-il encore le droit d'export sur les projets relevés à la création et sur tous ceux que la trace donne
 * aujourd'hui ? Détacher la Planche, ou la rattacher ailleurs, ne le rend pas. `null`, ou un relevé vide : jamais.
 */
export async function positionAccordee(auteur: string, droit: DroitDePosition | null): Promise<boolean> {
  if (!droit?.projets.length) return false;
  if ((await pool.query("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [auteur, droit.planche])).rowCount !== 1) return false;
  const supprimes = await projetsSupprimesPar(auteur, droit.projets);
  return await tousOuverts(auteur, [...new Set([...droit.projets.filter((p) => !supprimes.has(p)), ...await projetsTraces(auteur, droit.planche, pointsDuDessin(droit.dessin))])])
    && !await ditUnLieuRetenu(auteur, droit.dessin);
}
