/**
 * Chemins des objets de bâtiment (famille F07, lot 0 : socle « objet le long d'un chemin » ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot01a-trace.png` et `f07-lot01b-rouvert.png`, point 45 validé le
 * 29.11.2026). Pur : ni React, ni DOM.
 *
 * Un chemin est un tracé en plan et son profil en long. Le profil est lu, jamais saisi :
 * - chemin tracé ou rive de dalle (ou de trémie) : horizontal, à l'altitude des points tracés ou du dessus de la dalle ;
 * - rive d'escalier : la ligne des nez de marche de l'escalier, lue sur l'escalier à chaque lecture (elle suit l'escalier
 *   s'il change) ; elle monte du premier nez (une contremarche au-dessus du départ) au nez de la dalle d'arrivée.
 * Le chemin sert au garde-corps (lot 1) ; la rampe (lot 3), l'escalier (lot 4) et le profil régénérable (lot 7) le
 * reprendront. Aucune valeur n'est inventée : un escalier dont la hauteur n'est pas évaluée rend le chemin illisible.
 */
import { dallesDuModele } from "./dalles.js";
import { calculEscalier, escaliersDuModele, longueurVolee, niveauFini, type Escalier } from "./escaliers.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { lireRampe, rampesDuModele, riveRampe } from "./rampes.js";
import type { Vec3 } from "./vecteur.js";

export const SOURCES_CHEMIN = ["trace", "rive", "escalier", "rampe"] as const;
export type GenreSourceChemin = (typeof SOURCES_CHEMIN)[number];
export type CoteEscalier = "gauche" | "droite";

/** Source d'un chemin, gardée avec l'objet : ce que l'objet relit pour se régénérer. */
export type SourceChemin =
  /** Points cliqués (et longueurs tapées), tous à la même altitude. */
  | { readonly genre: "trace"; readonly points: readonly Vec3[] }
  /** Rives de dalle ou de trémie suivies d'un coin à l'autre, au dessus de la dalle. */
  | { readonly genre: "rive"; readonly points: readonly Vec3[] }
  /** Rive libre d'un escalier (côté gauche ou droit en montant). */
  | { readonly genre: "escalier"; readonly escalier: Id; readonly cote: CoteEscalier }
  /** Rive d'une rampe (côté gauche ou droit en montant ; F07, lot 3), relue sur la rampe à chaque lecture. */
  | { readonly genre: "rampe"; readonly rampe: Id; readonly cote: CoteEscalier };

/** Chemin lu : points en 3D (au niveau de la rive ou des nez de marche), profil, longueurs. */
export interface CheminLu {
  readonly points: readonly Vec3[];
  readonly profil: "horizontal" | "pente";
  /** Longueur en plan. */
  readonly longueurPlan: number;
  /** Longueur le long du profil. */
  readonly longueur: number;
}

/** Rive d'une dalle ou d'une de ses trémies, au dessus de la dalle. */
export interface Rive {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly dalle: Id;
  /** `null` : contour extérieur ; sinon rang de la trémie. */
  readonly tremie: number | null;
}

const EPS = 1e-6;
const plan = (a: Vec3, b: Vec3) => Math.hypot(b.x - a.x, b.y - a.y);
export const memePoint = (a: Vec3, b: Vec3, tol = EPS) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) <= tol;

/** Longueur en plan d'une polyligne. */
export function longueurEnPlan(points: readonly Vec3[]): number {
  let s = 0;
  for (let i = 1; i < points.length; i++) s += plan(points[i - 1]!, points[i]!);
  return s;
}

/** Longueur le long d'une polyligne en 3D. */
export function longueurEnLong(points: readonly Vec3[]): number {
  let s = 0;
  for (let i = 1; i < points.length; i++) s += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y, points[i]!.z - points[i - 1]!.z);
  return s;
}

/** Points d'un tracé horizontal valable : au moins deux, distincts deux à deux voisins, tous à la même altitude. */
export function traceValable(points: readonly Vec3[]): boolean {
  if (points.length < 2 || points.length > 1000) return false;
  if (!points.every((p) => [p.x, p.y, p.z].every(Number.isFinite))) return false;
  const z = points[0]!.z;
  return points.every((p, i) => Math.abs(p.z - z) <= EPS && (i === 0 || plan(points[i - 1]!, p) > 1e-3));
}

/**
 * Ligne des nez de marche d'un escalier, sur le côté donné (gauche ou droit en montant, au bord de la volée) : du premier
 * nez (abscisse 0, une contremarche au-dessus du départ) au nez de la dalle d'arrivée (abscisse L, hauteur à franchir).
 * `null` si la hauteur de l'escalier n'est pas évaluée.
 */
export function lignePenteEscalier(m: Modele, e: Escalier, cote: CoteEscalier): [Vec3, Vec3] | null {
  const c = calculEscalier(m, e);
  const z0 = niveauFini(m.annotations?.niveaux?.[e.depart]);
  if (!c || z0 === null) return null;
  const L = longueurVolee(e);
  const u = { x: (e.b.x - e.a.x) / L, y: (e.b.y - e.a.y) / L };
  // Gauche en montant : normale à gauche de la direction de montée.
  const n = cote === "gauche" ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x };
  const w = e.largeur / 2;
  const p = (s: number, z: number): Vec3 => ({ x: e.a.x + u.x * s + n.x * w, y: e.a.y + u.y * s + n.y * w, z });
  return [p(0, z0 + c.contremarche), p(L, z0 + c.hauteur)];
}

/** Lit un chemin : les points et le profil, ou `null` (escalier absent ou non évalué, tracé non valable). */
export function lireChemin(m: Modele, s: SourceChemin): CheminLu | null {
  if (s.genre === "rampe") {
    const r = m.annotations?.rampes?.[s.rampe];
    if (!r || !m.racine.occurrences[r.occurrence]) return null;
    const k = lireRampe(m, r);
    if (!k) return null;
    const pts = riveRampe(k, r.largeur, s.cote);
    return { points: pts, profil: "pente", longueurPlan: longueurEnPlan(pts), longueur: longueurEnLong(pts) };
  }
  if (s.genre === "escalier") {
    const e = m.annotations?.escaliers?.[s.escalier];
    if (!e || !m.racine.occurrences[e.occurrence]) return null;
    const l = lignePenteEscalier(m, e, s.cote);
    if (!l) return null;
    return { points: l, profil: "pente", longueurPlan: plan(l[0], l[1]), longueur: longueurEnLong(l) };
  }
  if (!traceValable(s.points)) return null;
  const L = longueurEnPlan(s.points);
  return { points: s.points, profil: "horizontal", longueurPlan: L, longueur: L };
}

/** Rives des dalles du modèle (contours et trémies), au dessus de chaque dalle. */
export function rivesDesDalles(m: Modele): Rive[] {
  const rives: Rive[] = [];
  for (const d of dallesDuModele(m)) {
    const boucles: [readonly Vec3[], number | null][] = [[d.contour, null], ...d.tremies.map((t, i): [readonly Vec3[], number] => [t, i])];
    for (const [b, tremie] of boucles) for (let i = 0; i < b.length; i++) rives.push({ a: b[i]!, b: b[(i + 1) % b.length]!, dalle: d.id, tremie });
  }
  return rives;
}

/** Distance en plan d'un point à un segment. */
function distanceSegment(p: { x: number; y: number }, a: Vec3, b: Vec3): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * Rive visée près d'un point : la plus proche en plan, à moins de `tolerance`, parmi celles dont l'altitude est la plus
 * proche du point (une dalle au-dessus d'une autre ne vole pas la rive de celle qu'on vise).
 */
export function riveVisee(m: Modele, point: Vec3, tolerance: number): Rive | null {
  let meilleure: Rive | null = null;
  let cle: [number, number] = [Infinity, Infinity];
  for (const r of rivesDesDalles(m)) {
    const d = distanceSegment(point, r.a, r.b);
    if (d > tolerance) continue;
    const k: [number, number] = [Math.round(Math.abs(r.a.z - point.z) * 1000), d];
    if (k[0] < cle[0] || (k[0] === cle[0] && k[1] < cle[1])) {
      meilleure = r;
      cle = k;
    }
  }
  return meilleure;
}

/**
 * Ajoute une rive à une chaîne de rives suivies : la première donne ses deux coins ; les suivantes doivent toucher un bout
 * de la chaîne (elle s'allonge de ce côté), à la même altitude. `null` si la rive ne touche pas la chaîne ou y est déjà.
 */
export function chainerRive(points: readonly Vec3[], r: Pick<Rive, "a" | "b">): Vec3[] | null {
  if (points.length === 0) return [r.a, r.b];
  const debut = points[0]!;
  const fin = points[points.length - 1]!;
  const deja = (p: Vec3, q: Vec3) => points.some((x, i) => i > 0 && ((memePoint(points[i - 1]!, p) && memePoint(x, q)) || (memePoint(points[i - 1]!, q) && memePoint(x, p))));
  if (deja(r.a, r.b)) return null;
  const ferme = points.length > 2 && memePoint(debut, fin);
  if (ferme) return null;
  if (memePoint(fin, r.a)) return [...points, r.b];
  if (memePoint(fin, r.b)) return [...points, r.a];
  if (memePoint(debut, r.b)) return [r.a, ...points];
  if (memePoint(debut, r.a)) return [r.b, ...points];
  return null;
}

/**
 * Escalier et côté visés près d'un point : le bord de volée le plus proche en plan, à moins de `tolerance`. Entre des
 * bords confondus en plan (escaliers superposés d'un étage à l'autre), l'altitude départage : le bord dont la ligne de
 * pente passe le plus près du point en hauteur.
 */
export function riveEscalierVisee(m: Modele, point: Vec3, tolerance: number): { readonly escalier: Id; readonly cote: CoteEscalier } | null {
  let meilleur: { escalier: Id; cote: CoteEscalier } | null = null;
  let cle: [number, number] = [Infinity, Infinity];
  for (const e of escaliersDuModele(m)) {
    for (const cote of ["gauche", "droite"] as const) {
      const L = longueurVolee(e);
      if (!(L > 0)) continue;
      const u = { x: (e.b.x - e.a.x) / L, y: (e.b.y - e.a.y) / L };
      const n = cote === "gauche" ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x };
      const w = e.largeur / 2;
      const a = { x: e.a.x + n.x * w, y: e.a.y + n.y * w, z: 0 };
      const b = { x: e.b.x + n.x * w, y: e.b.y + n.y * w, z: 0 };
      const d = distanceSegment(point, a, b);
      if (d > tolerance) continue;
      const dz = ecartAltitude(lignePenteEscalier(m, e, cote), point);
      // Plan d'abord (au millimètre près), puis hauteur.
      const k: [number, number] = [Math.round(d * 1000), dz];
      if (k[0] < cle[0] || (k[0] === cle[0] && k[1] < cle[1])) {
        cle = k;
        meilleur = { escalier: e.id, cote };
      }
    }
  }
  return meilleur;
}

/**
 * Rampe et côté visés près d'un point (F07, lot 3) : le bord le plus proche en plan, à moins de `tolerance` ; entre des
 * bords confondus en plan, l'altitude départage.
 */
export function riveRampeVisee(m: Modele, point: Vec3, tolerance: number): { readonly rampe: Id; readonly cote: CoteEscalier } | null {
  let meilleur: { rampe: Id; cote: CoteEscalier } | null = null;
  let cle: [number, number] = [Infinity, Infinity];
  for (const r of rampesDuModele(m)) {
    const k = lireRampe(m, r);
    if (!k) continue;
    for (const cote of ["gauche", "droite"] as const) {
      const pts = riveRampe(k, r.largeur, cote);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        const d = distanceSegment(point, a, b);
        if (d > tolerance) continue;
        const k2: [number, number] = [Math.round(d * 1000), ecartAltitude([a, b], point)];
        if (k2[0] < cle[0] || (k2[0] === cle[0] && k2[1] < cle[1])) {
          cle = k2;
          meilleur = { rampe: r.id, cote };
        }
      }
    }
  }
  return meilleur;
}

/** Écart en hauteur entre un point et une ligne de pente, à l'aplomb du point (projeté sur la ligne en plan) ; sans ligne évaluée : infini. */
function ecartAltitude(ligne: [Vec3, Vec3] | null, p: Vec3): number {
  if (!ligne) return Infinity;
  const [a, b] = ligne;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.abs(p.z - (a.z + (b.z - a.z) * t));
}

/** Source de chemin reçue (document, delta) : jamais crue sur parole. */
export function estSourceChemin(v: unknown): v is SourceChemin {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  if (s["genre"] === "escalier") return typeof s["escalier"] === "string" && (s["cote"] === "gauche" || s["cote"] === "droite");
  if (s["genre"] === "rampe") return typeof s["rampe"] === "string" && (s["cote"] === "gauche" || s["cote"] === "droite");
  if (s["genre"] !== "trace" && s["genre"] !== "rive") return false;
  const pts = s["points"];
  return Array.isArray(pts) && pts.every((p) => typeof p === "object" && p !== null && [(p as Vec3).x, (p as Vec3).y, (p as Vec3).z].every((x) => typeof x === "number" && Number.isFinite(x))) && traceValable(pts as Vec3[]);
}
