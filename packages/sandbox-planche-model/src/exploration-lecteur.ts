/**
 * Exploration libre depuis une présentation (PLA-368). Pur : ni DOM ni Three.js. Elle part de la caméra que le récit vient
 * de poser et n'emploie que la scène déjà lue. Vue d'un bâtiment ou d'un étage : la caméra tourne autour de ce que le plan
 * regarde. Plan d'un local ou de l'entrée : le visiteur reste où le récit l'a mis et regarde autour de lui, sans traverser de mur.
 */
import type { NaturePlanVol } from "./plan-de-vol.js";
import type { Vec3 } from "./vecteur.js";

export interface Exploration {
  readonly mode: "autour" | "surPlace";
  /** Point autour duquel la caméra tourne ; en « surPlace », l'œil du visiteur. */
  readonly pivot: Vec3;
  /** Direction du regard (radians) : cap dans le plan horizontal, site au-dessus de l'horizon. */
  readonly cap: number;
  readonly site: number;
  readonly distance: number;
  /** Champ de vision vertical (degrés). */
  readonly champ: number;
  readonly depart: { readonly pivot: Vec3; readonly distance: number; readonly champ: number; readonly bas: number };
}

const SITE_MAX = (85 * Math.PI) / 180;
const borner = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** La caméra ne descend pas sous le plus bas des deux points du plan : ni dans le sol, ni sous l'étage regardé. */
function auDessusDuSol(e: Exploration): Exploration {
  if (e.mode === "surPlace") return e;
  const plafond = Math.asin(borner((e.pivot.z - e.depart.bas) / e.distance, -1, 1));
  return { ...e, site: borner(e.site, -SITE_MAX, Math.min(SITE_MAX, plafond)) };
}

export function ouvrirExploration(camera: { readonly position: Vec3; readonly cible: Vec3 }, nature: NaturePlanVol, champ: number): Exploration {
  const { position: p, cible: c } = camera;
  const d = { x: c.x - p.x, y: c.y - p.y, z: c.z - p.z };
  const distance = Math.max(1e-3, Math.hypot(d.x, d.y, d.z));
  const mode = nature === "local" || nature === "entree" ? "surPlace" : "autour";
  const pivot = mode === "surPlace" ? p : c;
  return {
    mode, pivot, distance, champ,
    cap: Math.atan2(d.y, d.x),
    site: borner(Math.asin(borner(d.z / distance, -1, 1)), -SITE_MAX, SITE_MAX),
    depart: { pivot, distance, champ, bas: Math.min(p.z, c.z) },
  };
}

/** `cap` et `site` en radians. */
export function tournerExploration(e: Exploration, cap: number, site: number): Exploration {
  return auDessusDuSol({ ...e, cap: e.cap + cap, site: borner(e.site + site, -SITE_MAX, SITE_MAX) });
}

/** `facteur` < 1 : plus près. Autour : du tiers au triple de la distance de départ. Sur place : la vue se resserre ou s'ouvre. */
export function approcherExploration(e: Exploration, facteur: number): Exploration {
  if (e.mode === "surPlace") return { ...e, champ: borner(e.champ * facteur, 20, Math.max(75, e.depart.champ)) };
  return auDessusDuSol({ ...e, distance: borner(e.distance * facteur, e.depart.distance / 3, e.depart.distance * 3) });
}

/** Déplacement à plat, en mètres, à droite et en avant du regard ; il reste à une distance de départ du point regardé. */
export function deplacerExploration(e: Exploration, droite: number, avant: number): Exploration {
  if (e.mode === "surPlace") return e;
  const x = e.pivot.x + Math.sin(e.cap) * droite + Math.cos(e.cap) * avant - e.depart.pivot.x;
  const y = e.pivot.y - Math.cos(e.cap) * droite + Math.sin(e.cap) * avant - e.depart.pivot.y;
  const k = Math.min(1, e.depart.distance / Math.max(1e-9, Math.hypot(x, y)));
  return { ...e, pivot: { x: e.depart.pivot.x + x * k, y: e.depart.pivot.y + y * k, z: e.pivot.z } };
}

export function cameraExploration(e: Exploration): { readonly position: Vec3; readonly cible: Vec3 } {
  const r = Math.cos(e.site) * e.distance;
  const d = { x: Math.cos(e.cap) * r, y: Math.sin(e.cap) * r, z: Math.sin(e.site) * e.distance };
  const p = e.pivot;
  return e.mode === "surPlace"
    ? { position: p, cible: { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z } }
    : { position: { x: p.x - d.x, y: p.y - d.y, z: p.z - d.z }, cible: p };
}

/** Pas d'une touche : flèches = tourner, plus et moins = approcher ou reculer ; `null` si la touche n'est pas de l'exploration. */
export function toucheExploration(e: Exploration, cle: string): Exploration | null {
  const pas = Math.PI / 24;
  switch (cle) {
    case "ArrowLeft": return tournerExploration(e, pas, 0);
    case "ArrowRight": return tournerExploration(e, -pas, 0);
    case "ArrowUp": return tournerExploration(e, 0, pas);
    case "ArrowDown": return tournerExploration(e, 0, -pas);
    case "+": case "=": return approcherExploration(e, 1 / 1.15);
    case "-": return approcherExploration(e, 1.15);
    default: return null;
  }
}
