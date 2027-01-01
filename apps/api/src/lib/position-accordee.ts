/**
 * Contrôle unique à l'ouverture d'une copie qui sort du compte de son auteur (lien de consultation, présentation publiée) :
 * la position n'y est servie que si `positionAccordee` le dit, droit relu à chaque ouverture.
 */
import { coupleEcritPresDe, type Modele, type ObjetSitue } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { lireIsole } from "./projet-contenus/lecture-isolee.js";
import { comparable, degresDuDessin, type Lieu, lieuxRetenus, type PointDuProjet, pointsDuDessin, projetsAuSite, projetsOuverts, projetsSupprimesPar, projetsTraces } from "./position-projet.js";

/** Ce que l'auteur a demandé et que le serveur a relevé à la création : sa Planche, ses projets, le nom et le dessin montrés. */
export interface DroitDePosition { readonly planche: string; readonly nom: string; readonly projets: readonly string[]; readonly dessin: Modele }

export const tousOuverts = async (compte: string, projets: readonly string[]): Promise<boolean> => {
  const ouverts = await projetsOuverts(compte, projets);
  return projets.every((p) => ouverts.has(p));
};

/** Pour chaque point, les projets ouverts à ce compte dont le site y est déclaré. */
export const projetsParPoint = (compte: string, points: readonly PointDuProjet[]): Promise<string[][]> => Promise.all(points.map((p) => projetsAuSite(compte, [p])));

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
/** `repere` : le point de base n'est pas dans un système reconnu ; `texte` : le dessin écrit des coordonnées ; `export` : il reprend un lieu fermé à l'auteur. */
export type RefusDuDessin = { readonly motif: "repere" | "export" } | { readonly motif: "texte"; readonly objets: readonly ObjetSitue[] };
/**
 * Un lieu que le serveur ne sait pas rapprocher avec certitude de celui de la Planche n'est pas montré : seuls son
 * emplacement et un point de base dans un système reconnu le sont, jamais des coordonnées écrites ou tracées.
 * `depot` : dessin de l'auteur, à la création du lien ; sa visite n'est pas encore calculée. Une visite impossible n'y est pas
 * un refus de position : la composition de la copie, juste après, la refuse avec son propre motif.
 */
export async function refusDuDessin(auteur: string, nom: string, dessin: Modele, depot = false): Promise<RefusDuDessin | null> {
  if (!await comparable(pointsDuDessin(dessin))) return { motif: "repere" };
  if (repeteUnLieu(dessin, await lieuxRetenus(auteur))) return { motif: "export" };
  const connus = await degresDuDessin(dessin);
  const lue = await lireIsole(`lieu:${auteur}`, async () => ({ genre: "consultation", nom, modele: JSON.stringify(dessin), accordee: false, depot, connus }), false);
  if (lue?.etat !== "lu") return { motif: "texte", objets: [] };
  if (depot && !lue.reponse.ok && (lue.reponse.motif === "visite-indisponible" || lue.reponse.motif === "visite-trop-grande")) return null;
  return lue.reponse.ok ? null : { motif: "texte", objets: lue.reponse.objets ?? [] };
}

/**
 * L'auteur a-t-il encore le droit d'export sur les projets relevés à la création et sur tous ceux que la trace donne
 * aujourd'hui, et chaque point du dessin est-il encore sur le site déclaré d'un projet ouvert ? Détacher la Planche, ou la
 * rattacher ailleurs, ne le rend pas. `null`, ou un relevé vide : jamais.
 */
export async function positionAccordee(auteur: string, droit: DroitDePosition | null): Promise<boolean> {
  return droit !== null && await droitsOuverts(auteur, { ...droit, points: droit.projets.length ? pointsDuDessin(droit.dessin) : [] }) && await refusDuDessin(auteur, droit.nom, droit.dessin) === null;
}
/** La part de ce contrôle qui ne lit pas le dessin, seulement les points qu'il déclare. */
export async function droitsOuverts(auteur: string, droit: Pick<DroitDePosition, "planche" | "projets"> & { readonly points: readonly PointDuProjet[] }): Promise<boolean> {
  const { points } = droit;
  if (!droit.projets.length) return false;
  if ((await pool.query("SELECT 1 FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [auteur, droit.planche])).rowCount !== 1) return false;
  if (!points.length || !(await projetsParPoint(auteur, points)).every((p) => p.length)) return false;
  const supprimes = await projetsSupprimesPar(auteur, droit.projets);
  return tousOuverts(auteur, [...new Set([...droit.projets.filter((p) => !supprimes.has(p)), ...await projetsTraces(auteur, droit.planche, points)])]);
}
