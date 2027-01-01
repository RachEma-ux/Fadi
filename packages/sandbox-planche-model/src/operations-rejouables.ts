/**
 * F20.1 — descriptions de gestes, locales au pas d'historique.
 * Aucun identifiant géométrique ni coordonnée absolue. Les seuls identifiants
 * admis sont ceux du catalogue de matières et des balises. Pas de moteur de rejeu.
 */
import type { Reseau } from "./geometrie-libre.js";
import { cross, len, sub, type Vec3 } from "./vecteur.js";

export type AncrageTrace = { readonly genre: "depart-fourni" }
  | { readonly genre: "centre-selection"; readonly decalage: Vec3 };

export type OperationRejouable =
  | { readonly genre: "deplacer"; readonly delta: Vec3 }
  | { readonly genre: "copier"; readonly delta: Vec3; readonly reseau: Reseau }
  | { readonly genre: "tourner"; readonly pivotRelatif: Vec3; readonly axe: Vec3; readonly angle: number; readonly copie: boolean; readonly reseau?: Reseau }
  | { readonly genre: "echelle"; readonly ancreRelative: Vec3; readonly facteurs: Vec3; /** `objet` : facteurs et ancrage lus sur les axes propres de l'objet, l'ancrage depuis le centre de sa boîte. */ readonly axes: "contexte" | "piece" | "objet" }
  | { readonly genre: "pousser-tirer"; readonly distance: number; readonly mode: "normal" | "sans-fond" | "etirer"; readonly nouvelleFace: boolean; readonly lier: boolean; readonly faces: "une" | "selection" }
  | { readonly genre: "peindre"; readonly materiau: string | null; readonly cible: "face" | "objet" | "faces-connectees" }
  | { readonly genre: "baliser"; readonly balise: string }
  | { readonly genre: "ligne"; readonly delta: Vec3; readonly ancrage: AncrageTrace }
  | { readonly genre: "rectangle"; readonly ancrage: AncrageTrace; readonly cote1: Vec3; readonly cote2: Vec3 }
  | { readonly genre: "effacer"; readonly cible: "trait" | "selection" };

export type TraceOperation = OperationRejouable | null;

const vecteurFini = (p: Vec3): boolean => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const copiable = (r: Reseau | undefined): boolean => !r || ("copies" in r
  ? Number.isInteger(r.copies) && r.copies >= 1
  : Number.isInteger(r.divisions) && r.divisions >= 1);

/** Les axes et deltas se lisent dans le repère documenté par le geste ; un pivot se mesure depuis le centre de la sélection. */
export function pivotRelatif(point: Vec3, centre: Vec3 | null | undefined): Vec3 | null {
  if (!centre || !vecteurFini(centre) || !vecteurFini(point)) return null;
  const delta = sub(point, centre);
  return vecteurFini(delta) ? delta : null;
}

/** En l’absence de sélection géométrique, un tracé demande un point de départ au lieu de mémoriser sa position mondiale. */
export function ancrageTrace(point: Vec3, centre: Vec3 | null): AncrageTrace {
  const decalage = pivotRelatif(point, centre);
  return decalage ? { genre: "centre-selection", decalage } : { genre: "depart-fourni" };
}
const ancrageFini = (a: AncrageTrace): boolean => a.genre === "depart-fourni" || vecteurFini(a.decalage);

export function operationRejouable(o: OperationRejouable): TraceOperation {
  switch (o.genre) {
    case "deplacer": return vecteurFini(o.delta) && len(o.delta) > 0 ? o : null;
    case "ligne": return ancrageFini(o.ancrage) && vecteurFini(o.delta) && len(o.delta) > 0 ? o : null;
    case "copier": return vecteurFini(o.delta) && len(o.delta) > 0 && copiable(o.reseau) ? o : null;
    case "tourner": return vecteurFini(o.pivotRelatif) && vecteurFini(o.axe) && len(o.axe) > 0 &&
      Number.isFinite(o.angle) && o.angle !== 0 && copiable(o.reseau) ? o : null;
    case "echelle": return vecteurFini(o.ancreRelative) && vecteurFini(o.facteurs) &&
      [o.facteurs.x, o.facteurs.y, o.facteurs.z].every((v) => v !== 0) ? o : null;
    case "pousser-tirer": return Number.isFinite(o.distance) && o.distance !== 0 ? o : null;
    case "rectangle": return ancrageFini(o.ancrage) && vecteurFini(o.cote1) && vecteurFini(o.cote2) && len(cross(o.cote1, o.cote2)) > 0 ? o : null;
    case "peindre": return o.materiau === null || o.materiau.trim() !== "" ? o : null;
    case "baliser": return o.balise.trim() !== "" ? o : null;
    case "effacer": return o;
  }
}
