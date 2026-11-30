/**
 * (C2, volet D, étape D3, lot D3a) Vues dérivées d'une fenêtre de feuille : plan d'étage par niveau (D7-F11-016),
 * hauteurs de coupe locales par zone (D7-S-003), sections ouvertes signalées (D7-F11-003), détail omis selon l'échelle
 * (D7-F11-065). Logique pure, sans DOM ; rien n'est inventé : les hauteurs par défaut sont des réglages de dessin.
 */
import type { PlanDeCoupe } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { HAUTEUR_PLAN_DEFAUT } from "./niveaux.js";
import { type P2, type PlanProjete, type PocheProjetee, type TraitProjete, type VueProjection, projeterPlan, repereVue } from "./plan-vectoriel.js";
import { dot } from "./vecteur.js";

/** Nature d'une fenêtre ; absente = scène (ou vue de dessus). Les autres natures viennent avec les lots D3b à D3d. */
export type NatureVue = "plan-etage";
export const NATURES_VUE: readonly NatureVue[] = ["plan-etage"];

/** Zone à hauteur de coupe locale (contour en mètres, plan XY du modèle). */
export interface ZoneCoupe {
  readonly contour: readonly P2[];
  /** Hauteur de coupe au-dessus du niveau (m). */
  readonly hauteur: number;
}

/** Réglages d'une fenêtre « Plan d'étage ». */
export interface PlanEtageVue {
  readonly niveau: Id;
  /** Hauteur de coupe au-dessus du niveau (m) ; absente = celle du niveau, sinon `HAUTEUR_PLAN_DEFAUT`. */
  readonly hauteur?: number;
  /** Éléments au-dessus du plan de coupe dessinés en tirets jusqu'à cette hauteur au-dessus du niveau (m). */
  readonly dessus?: number;
  readonly zones?: readonly ZoneCoupe[];
}

/** Réglage de dessin (modifiable) : éléments hauts en tirets jusqu'à 2,80 m au-dessus du niveau. */
export const DESSUS_DEFAUT = 2.8;
/** Réglage de dessin (modifiable) : détail omis sous 0,2 mm papier dans un plan d'étage. */
export const DETAIL_OMIS_DEFAUT = 0.2;
export const ZONES_COUPE_MAX = 16;
export const POINTS_ZONE_COUPE_MAX = 64;
const HAUTEUR_MAX = 50;
/** Seuil de détail omis : 0 à 5 mm papier. */
export const DETAIL_OMIS_MAX = 5;

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const hauteurValide = (h: unknown): h is number => fini(h) && h > 0 && h <= HAUTEUR_MAX;

export function estZoneCoupe(v: unknown): v is ZoneCoupe {
  if (typeof v !== "object" || v === null) return false;
  const z = v as Record<string, unknown>;
  const c = z["contour"];
  return (
    Object.keys(z).every((k) => k === "contour" || k === "hauteur") &&
    hauteurValide(z["hauteur"]) &&
    Array.isArray(c) &&
    c.length >= 3 &&
    c.length <= POINTS_ZONE_COUPE_MAX &&
    c.every((p) => typeof p === "object" && p !== null && fini((p as P2).x) && fini((p as P2).y) && Math.abs((p as P2).x) < 1e6 && Math.abs((p as P2).y) < 1e6) &&
    Math.abs(aire(c as P2[])) > 1e-6
  );
}

export function estPlanEtageVue(v: unknown): v is PlanEtageVue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const e = v as Record<string, unknown>;
  if (!Object.keys(e).every((k) => ["niveau", "hauteur", "dessus", "zones"].includes(k))) return false;
  if (typeof e["niveau"] !== "string" || !e["niveau"]) return false;
  if (e["hauteur"] !== undefined && !hauteurValide(e["hauteur"])) return false;
  if (e["dessus"] !== undefined && !hauteurValide(e["dessus"])) return false;
  const z = e["zones"];
  return z === undefined || (Array.isArray(z) && z.length <= ZONES_COUPE_MAX && z.every(estZoneCoupe));
}

export const estDetailOmis = (v: unknown): v is number => fini(v) && v >= 0 && v <= DETAIL_OMIS_MAX;

/** Niveau existant, éléments hauts au-dessus du plan de coupe : sinon le motif. */
export function verifierPlanEtage(m: Modele, e: PlanEtageVue): "niveau" | "dessus" | null {
  const n = m.annotations?.niveaux?.[e.niveau];
  if (!n) return "niveau";
  const h = hauteurCoupe(m, e);
  if (e.dessus !== undefined && e.dessus <= h) return "dessus";
  if ((e.zones ?? []).some((z) => e.dessus !== undefined && e.dessus <= z.hauteur)) return "dessus";
  return null;
}

/** Hauteur de coupe effective (m au-dessus du niveau). */
export function hauteurCoupe(m: Modele, e: PlanEtageVue): number {
  return e.hauteur ?? m.annotations?.niveaux?.[e.niveau]?.coupe ?? HAUTEUR_PLAN_DEFAUT;
}

const DESSUS_VUE: VueProjection = { direction: { x: 0, y: 0, z: -1 }, haut: { x: 0, y: 1, z: 0 } };
const GRAND = 1e5;

function planHorizontal(z: number, vers: 1 | -1, profondeur: number): PlanDeCoupe {
  return { id: "etage", origine: { x: 0, y: 0, z }, normale: { x: 0, y: 0, z: vers }, u: { x: 1, y: 0, z: 0 }, w: { x: 0, y: 1, z: 0 }, demiU: GRAND, demiW: GRAND, actif: true, inverse: false, nom: "", profondeur };
}

function aire(c: readonly P2[]): number {
  let s = 0;
  for (let i = 0; i < c.length; i++) {
    const a = c[i]!;
    const b = c[(i + 1) % c.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function dedans(p: P2, c: readonly P2[]): boolean {
  let n = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i]!;
    const b = c[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) n = !n;
  }
  return n;
}

const surBord = (p: P2, c: readonly P2[], eps = 1e-6): boolean =>
  c.some((a, i) => {
    const b = c[(i + 1) % c.length]!;
    const d = { x: b.x - a.x, y: b.y - a.y };
    const l2 = d.x * d.x + d.y * d.y;
    if (l2 < 1e-18) return Math.hypot(p.x - a.x, p.y - a.y) < eps;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / l2));
    return Math.hypot(p.x - (a.x + t * d.x), p.y - (a.y + t * d.y)) < eps;
  });

/** Morceaux d'un segment dans (`garder` = vrai) ou hors de la réunion des contours. */
function decouper(a: P2, b: P2, contours: readonly (readonly P2[])[], garder: (p: P2) => boolean): [P2, P2][] {
  const ts = [0, 1];
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (const c of contours)
    for (let i = 0; i < c.length; i++) {
      const p = c[i]!;
      const q = c[(i + 1) % c.length]!;
      const e = { x: q.x - p.x, y: q.y - p.y };
      const den = d.x * e.y - d.y * e.x;
      if (Math.abs(den) < 1e-15) continue;
      const t = ((p.x - a.x) * e.y - (p.y - a.y) * e.x) / den;
      const u = ((p.x - a.x) * d.y - (p.y - a.y) * d.x) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
  ts.sort((x, y) => x - y);
  const P = (t: number): P2 => ({ x: a.x + d.x * t, y: a.y + d.y * t });
  const out: [P2, P2][] = [];
  for (let i = 1; i < ts.length; i++) {
    if (ts[i]! - ts[i - 1]! < 1e-12) continue;
    if (garder(P((ts[i]! + ts[i - 1]!) / 2))) out.push([P(ts[i - 1]!), P(ts[i]!)]);
  }
  return out;
}

const centre = (b: readonly P2[]): P2 => ({ x: b.reduce((s, p) => s + p.x, 0) / b.length, y: b.reduce((s, p) => s + p.y, 0) / b.length });

/** Plan d'étage à une hauteur de coupe : coupe, vu jusqu'au niveau, éléments au-dessus en tirets (classe « caché »). */
function planAHauteur(m: Modele, z0: number, h: number, dessus: number): PlanProjete {
  const bas = projeterPlan(m, DESSUS_VUE, { plan: planHorizontal(z0 + h, 1, h + 1e-3) });
  const haut = projeterPlan(m, DESSUS_VUE, { plan: planHorizontal(z0 + h, -1, Math.max(0, dessus - h)) });
  // Au-dessus : seulement ce qui ne recouvre pas la matière coupée (le haut d'un mur coupé n'est pas redessiné).
  const coupes = bas.poches.flatMap((p) => p.boucles);
  const surCoupe = (t: TraitProjete) => {
    const mil = { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 };
    return coupes.some((c) => dedans(mil, c) || surBord(mil, c));
  };
  const dejaVu = (t: TraitProjete) => bas.traits.some((u) => (u.classe === "vu" || u.classe === "coupe") && memeSegment(u, t));
  // Dessus et dessous d'un élément haut se superposent en plan : un seul trait en tirets.
  const hauts: TraitProjete[] = [];
  for (const t of haut.traits)
    if (t.classe !== "coupe" && Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) > 1e-9 && !surCoupe(t) && !dejaVu(t) && !hauts.some((u) => memeSegment(u, t))) hauts.push({ ...t, classe: "cache" });
  return { traits: [...bas.traits, ...hauts], poches: bas.poches, cadre: bas.cadre, ...(bas.ouvertes ? { ouvertes: bas.ouvertes } : {}) };
}
const proche = (p: P2, q: P2) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
const memeSegment = (u: TraitProjete, t: TraitProjete) => (proche(u.a, t.a) && proche(u.b, t.b)) || (proche(u.a, t.b) && proche(u.b, t.a));

/**
 * Plan d'étage d'une fenêtre : coupe horizontale à la hauteur du niveau, zones à hauteur locale découpées dans leur
 * contour, le reste hors des zones. Repère de la vue de dessus (m). Niveau absent : plan vide.
 */
export function projeterPlanEtage(m: Modele, e: PlanEtageVue): PlanProjete {
  const n = m.annotations?.niveaux?.[e.niveau];
  if (!n) return { traits: [], poches: [], cadre: null };
  const R = repereVue(DESSUS_VUE);
  const pr = (p: P2): P2 => ({ x: dot({ x: p.x, y: p.y, z: 0 }, R.x), y: dot({ x: p.x, y: p.y, z: 0 }, R.y) });
  const h = hauteurCoupe(m, e);
  const dessus = Math.max(e.dessus ?? DESSUS_DEFAUT, h);
  const zones = (e.zones ?? []).map((z) => ({ contour: z.contour.map(pr), hauteur: z.hauteur }));
  const contours = zones.map((z) => z.contour);
  const hors = (p: P2) => !contours.some((c) => dedans(p, c));
  const morceaux: { plan: PlanProjete; garder: (p: P2) => boolean }[] = [{ plan: planAHauteur(m, n.altitude, h, dessus), garder: hors }];
  for (const z of zones) morceaux.push({ plan: planAHauteur(m, n.altitude, z.hauteur, Math.max(dessus, z.hauteur)), garder: (p) => dedans(p, z.contour) });
  const traits: TraitProjete[] = [];
  const poches: PocheProjetee[] = [];
  const ouvertes: P2[][] = [];
  for (const { plan, garder } of morceaux) {
    for (const t of plan.traits) for (const [a, b] of zones.length ? decouper(t.a, t.b, contours, garder) : [[t.a, t.b] as [P2, P2]]) traits.push({ ...t, a, b });
    // Le poché suit la zone de son centre (écart déclaré : pas de découpe booléenne des boucles).
    for (const po of plan.poches) {
      const boucles = po.boucles.filter((b) => garder(centre(b)));
      if (boucles.length) poches.push({ ...po, boucles });
    }
    for (const o of plan.ouvertes ?? []) if (o.length && garder(centre(o))) ouvertes.push([...o]);
  }
  const pts = traits.flatMap((t) => [t.a, t.b]);
  const cadre = pts.length ? { min: { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) }, max: { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)) } } : null;
  return { traits, poches, cadre, ...(ouvertes.length ? { ouvertes } : {}) };
}

/** Plan de coupe principal d'un plan d'étage (pour garder les cotes sous la coupe). */
export function planDeCoupeEtage(m: Modele, e: PlanEtageVue): PlanDeCoupe | null {
  const n = m.annotations?.niveaux?.[e.niveau];
  return n ? planHorizontal(n.altitude + hauteurCoupe(m, e), 1, hauteurCoupe(m, e) + 1e-3) : null;
}

/**
 * (D7-F11-065) Détail omis selon l'échelle : les groupes de traits reliés dont l'encombrement fait moins de `seuil` mm
 * papier sont retirés (k = mm papier par mètre). Le modèle ne change pas.
 */
export function omettreDetails(traits: readonly TraitProjete[], k: number, seuil: number): TraitProjete[] {
  if (!(seuil > 0) || traits.length === 0) return [...traits];
  const parent = traits.map((_, i) => i);
  const racine = (i: number): number => (parent[i] === i ? i : (parent[i] = racine(parent[i]!)));
  const cle = (p: P2) => `${Math.round(p.x * 1e5)}|${Math.round(p.y * 1e5)}`;
  const parPoint = new Map<string, number>();
  traits.forEach((t, i) => {
    for (const p of [t.a, t.b]) {
      const c = cle(p);
      const j = parPoint.get(c);
      if (j === undefined) parPoint.set(c, i);
      else parent[racine(i)] = racine(j);
    }
  });
  const boites = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  traits.forEach((t, i) => {
    const r = racine(i);
    const b = boites.get(r) ?? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const p of [t.a, t.b]) {
      b.x0 = Math.min(b.x0, p.x);
      b.y0 = Math.min(b.y0, p.y);
      b.x1 = Math.max(b.x1, p.x);
      b.y1 = Math.max(b.y1, p.y);
    }
    boites.set(r, b);
  });
  return traits.filter((_, i) => {
    const b = boites.get(racine(i))!;
    return Math.max(b.x1 - b.x0, b.y1 - b.y0) * k >= seuil;
  });
}

/** (D7-F11-065) Balise cachée à cette échelle : son échelle maximale est dépassée (1:200 au-delà de 1:100). */
export function baliseCacheeALEchelle(m: Modele, balise: Id | undefined, echelle: number): boolean {
  const max = balise ? m.annotations?.balises[balise]?.echelleMax : undefined;
  return max !== undefined && echelle > max + 1e-9;
}
