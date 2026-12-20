/**
 * Agent spatial IA, lot A15.1 (extension 12 du 3D Engine ; décisions D1 à D4 du coordinateur, 20 décembre 2026) :
 * emprises de la version enregistrée d'une Planche pour l'outil MCP `planche_emprises`, en lecture seule.
 *
 * Rend la boîte du dessin (`boiteDuDessin`) et celles des objets de la racine (`boiteOccurrence`), en mètres, dans les
 * coordonnées locales de la Planche, arrondies au micromètre (1e-6 m) comme les emprises Studio. Aucune valeur n'est inventée : un objet inconnu est « introuvable », un objet sans
 * géométrie est « vide », jamais une boîte nulle. Même budget que les quantités de l'agent (`metrePourAgent`) : au-delà,
 * rien n'est évalué. Pur : ni réseau, ni base, ni horloge.
 */
import { boiteOccurrence, type Modele } from "./geometrie-libre.js";
import { metrePourAgent } from "./metres.js";
import { boiteDuDessin } from "./plan-de-vol.js";
import { v3, type Vec3 } from "./vecteur.js";

/** Objets rendus au plus par appel (liste demandée, ou objets de la racine dans l'ordre des identifiants). */
export const MAX_OBJETS_EMPRISES = 200;

export interface EmpriseAgent {
  readonly min: Vec3;
  readonly max: Vec3;
  /** Dimensions x, y, z de la boîte (max − min), en mètres. */
  readonly dimensions: Vec3;
}

export type ObjetEmpriseAgent =
  | { readonly id: string; readonly etat: "evalue"; readonly nom: string | null; readonly definition: string; readonly masque: boolean; readonly emprise: EmpriseAgent }
  | { readonly id: string; readonly etat: "vide"; readonly nom: string | null; readonly definition: string; readonly masque: boolean }
  | { readonly id: string; readonly etat: "introuvable" };

export type EmprisesAgent =
  | { readonly etat: "evalue"; readonly dessin: EmpriseAgent | null; readonly objets: readonly ObjetEmpriseAgent[]; readonly objetsOmis: number }
  | { readonly etat: "non_evalue"; readonly motif: "budget_metres_depasse" | "profondeur_metres_depassee" };

/** Arrondi au micromètre, comme les emprises Studio (`atelier-model/src/studio/agents/emprises.ts`). */
const arrondi = (v: number) => Math.round(v * 1e6) / 1e6;
const emprise = (b: { readonly min: Vec3; readonly max: Vec3 }): EmpriseAgent => {
  const min = v3(arrondi(b.min.x), arrondi(b.min.y), arrondi(b.min.z));
  const max = v3(arrondi(b.max.x), arrondi(b.max.y), arrondi(b.max.z));
  return { min, max, dimensions: v3(arrondi(max.x - min.x), arrondi(max.y - min.y), arrondi(max.z - min.z)) };
};

/**
 * Emprises pour l'agent. `objets` absent : les objets de la racine, au plus `MAX_OBJETS_EMPRISES`, le reste compté dans
 * `objetsOmis`. `objets` donné : ces identifiants seulement, dans l'ordre reçu, doublons retirés.
 */
export function emprisesPourAgent(m: Modele, objets?: readonly string[]): EmprisesAgent {
  const budget = metrePourAgent(m);
  if (!budget.ok) return { etat: "non_evalue", motif: budget.motif };
  const racine = m.racine.occurrences;
  const tous = objets ? [...new Set(objets)] : Object.keys(racine).sort();
  const retenus = tous.slice(0, MAX_OBJETS_EMPRISES);
  const lignes = retenus.map((id): ObjetEmpriseAgent => {
    const o = Object.hasOwn(racine, id) ? racine[id] : undefined;
    if (!o) return { id, etat: "introuvable" };
    const commun = { id, nom: o.nom ?? null, definition: o.definition, masque: o.masquee === true };
    const b = boiteOccurrence(m, id, [id]);
    return b ? { ...commun, etat: "evalue", emprise: emprise(b) } : { ...commun, etat: "vide" };
  });
  const d = boiteDuDessin(m);
  return { etat: "evalue", dessin: d ? emprise(d) : null, objets: lignes, objetsOmis: tous.length - retenus.length };
}
