/** F10.C2.2 : entités graphiques de feuille, en mm papier et sans lien vers le modèle. */
import { hauteurIso3098 } from "./echelles.js";
import type { P2 } from "./plan-vectoriel.js";

export const HABILLAGES_FEUILLE_MAX = 200;
export const POINTS_HABILLAGE_MAX = 100;
export const HABILLAGE_TEXTE_MAX = 160;
export type DessinHabillageFeuille =
  | { readonly genre: "texte"; readonly point: P2; readonly texte: string; readonly hauteur: number }
  | { readonly genre: "ligne"; readonly points: readonly [P2, P2]; readonly plume: number }
  | { readonly genre: "polyligne"; readonly points: readonly P2[]; readonly plume: number };
export type HabillageFeuille = DessinHabillageFeuille & { readonly id: string };

const objet = (v: unknown): v is Record<string,unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const point = (v: unknown): v is P2 => objet(v) && Object.keys(v).length === 2 && fini(v.x) && fini(v.y) && v.x >= 0 && v.y >= 0 && v.x <= 5100 && v.y <= 5100;
export function estHabillageFeuille(v: unknown): v is HabillageFeuille {
  if (!objet(v) || typeof v.id !== "string" || !/^hb[1-9][0-9]{0,6}$/.test(v.id)) return false;
  if (v.genre === "texte") return Object.keys(v).length === 5 && point(v.point) && typeof v.texte === "string" &&
    v.texte.trim().length > 0 && v.texte.length <= HABILLAGE_TEXTE_MAX && !/[\n\r\t]/.test(v.texte) && hauteurIso3098(v.hauteur);
  if (v.genre !== "ligne" && v.genre !== "polyligne") return false;
  if (Object.keys(v).length !== 4 || !fini(v.plume) || v.plume < 0.05 || v.plume > 2 || !Array.isArray(v.points)) return false;
  if (v.genre === "ligne" ? v.points.length !== 2 : (v.points.length < 3 || v.points.length > POINTS_HABILLAGE_MAX)) return false;
  const points = v.points;
  if (!points.every(point)) return false;
  return points.slice(1).every((p, i) => {
    const a = points[i]!;
    return Math.hypot(p.x - a.x, p.y - a.y) > 0.01;
  });
}
export function estListeHabillagesFeuille(v: unknown): v is readonly HabillageFeuille[] {
  return Array.isArray(v) && v.length <= HABILLAGES_FEUILLE_MAX && v.every(estHabillageFeuille) && new Set(v.map(x=>x.id)).size === v.length;
}
