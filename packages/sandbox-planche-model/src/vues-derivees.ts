/**
 * (C2, volet D, étape D3, lot D3a) Vues dérivées d'une fenêtre de feuille : plan d'étage par niveau (D7-F11-016),
 * hauteurs de coupe locales par zone (D7-S-003), sections ouvertes signalées (D7-F11-003), détail omis selon l'échelle
 * (D7-F11-065). Logique pure, sans DOM ; rien n'est inventé : les hauteurs par défaut sont des réglages de dessin.
 */
import { optiqueRedressee } from "./verticales-droites.js";
import type { PlanDeCoupe } from "./annotations.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { HAUTEUR_PLAN_DEFAUT } from "./niveaux.js";
import { type P2, type PlanProjete, type PocheProjetee, type TraitProjete, type Transformation, type VueProjection, VUE_TRANSFORMEE, projeterPlan, repereVue } from "./plan-vectoriel.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub } from "./vecteur.js";

/** Nature d'une fenêtre ; absente = scène (ou vue de dessus). Les autres natures viennent avec les lots D3c et D3d. */
export type NatureVue = "plan-etage" | "coupe" | "detail" | "axonometrie" | "perspective" | "profil" | "toiture" | "facade";
export const NATURES_VUE: readonly NatureVue[] = ["plan-etage", "coupe", "detail", "axonometrie", "perspective", "profil", "toiture", "facade"];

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

/** Morceaux d'un segment dans (`garder` = vrai) ou hors de la réunion des contours ; `sommets` : coupé aussi aux sommets posés dessus. */
function decouper(a: P2, b: P2, contours: readonly (readonly P2[])[], garder: (p: P2) => boolean, sommets = false): [P2, P2][] {
  const ts = [0, 1];
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (const c of contours)
    for (let i = 0; i < c.length; i++) {
      const p = c[i]!;
      const q = c[(i + 1) % c.length]!;
      const e = { x: q.x - p.x, y: q.y - p.y };
      if (sommets) {
        const t = ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x * d.x + d.y * d.y);
        if (t > 0 && t < 1 && Math.hypot(p.x - a.x - d.x * t, p.y - a.y - d.y * t) < 1e-9) ts.push(t);
      }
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

const ECART_BORD = 1e-7;
/**
 * Partie d'un poché (boucles en parité : trous compris) où `garder` est vrai. Ses bords et ceux des zones sont coupés aux
 * croisements ; un morceau borde le résultat si un seul de ses deux côtés en fait partie. Deux bords confondus ne comptent
 * qu'une fois. Une suite qui ne se referme pas laisse le poché entier : jamais un poché perdu.
 */
function decouperPoche(boucles: readonly (readonly P2[])[], contours: readonly (readonly P2[])[], garder: (p: P2) => boolean): readonly (readonly P2[])[] {
  const pts = boucles.flat();
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
  const proches = contours.filter((c) => c.some((p) => p.x >= x0) && c.some((p) => p.x <= x1) && c.some((p) => p.y >= y0) && c.some((p) => p.y <= y1));
  if (!proches.length) return pts[0] && garder(pts[0]) ? boucles : [];
  const retenu = (p: P2) => boucles.reduce((n, b) => n !== dedans(p, b), false) && garder(p);
  const cle = (p: P2) => `${Math.round(p.x / 1e-6)};${Math.round(p.y / 1e-6)}`;
  const bords = new Map<string, [P2, P2]>();
  const ajouter = (source: readonly (readonly P2[])[], autres: readonly (readonly P2[])[]) => {
    for (const c of source)
      c.forEach((a, i) => {
        for (const [p, q] of decouper(a, c[(i + 1) % c.length]!, autres, () => true, true)) {
          const l = Math.hypot(q.x - p.x, q.y - p.y);
          const [k, kq] = [cle(p), cle(q)];
          if (k === kq) continue;
          const mil = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
          const n = { x: (-(q.y - p.y) / l) * ECART_BORD, y: ((q.x - p.x) / l) * ECART_BORD };
          if (retenu({ x: mil.x + n.x, y: mil.y + n.y }) !== retenu({ x: mil.x - n.x, y: mil.y - n.y })) bords.set(k < kq ? `${k}|${kq}` : `${kq}|${k}`, [p, q]);
        }
      });
  };
  ajouter(boucles, proches);
  ajouter(proches, [...boucles, ...proches]);
  // Les bords se suivent de point en point ; en parité, l'ordre de parcours à un croisement ne change pas la surface.
  const suites = new Map<string, { readonly id: string; readonly vers: P2 }[]>();
  for (const [id, [p, q]] of bords)
    for (const [de, vers] of [[p, q], [q, p]] as const) suites.set(cle(de), [...(suites.get(cle(de)) ?? []), { id, vers }]);
  const faits = new Set<string>();
  const sortie: P2[][] = [];
  for (const [id, [depart, premier]] of bords) {
    if (faits.has(id)) continue;
    faits.add(id);
    const boucle = [depart];
    for (let p = premier; cle(p) !== cle(depart);) {
      boucle.push(p);
      const suite = suites.get(cle(p))?.find((x) => !faits.has(x.id));
      if (!suite) return boucles;
      faits.add(suite.id);
      p = suite.vers;
    }
    sortie.push(boucle);
  }
  return sortie;
}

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
    // Le poché est découpé au bord des zones, comme les traits.
    for (const po of plan.poches) {
      const boucles = zones.length ? decouperPoche(po.boucles, contours, garder) : po.boucles;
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

// ————————————————————————————————————————————————————————————— D3b : coupes, terrain, détail lié, gabarit

/** Ligne de gabarit d'une coupe de rue (D7-F11-232) : saisie avec sa source ; sans source, « non évaluée ». */
export type GenreGabarit = "hauteur" | "prospect" | "retrait";
export const GENRES_GABARIT: readonly GenreGabarit[] = ["hauteur", "prospect", "retrait"];
export interface LigneGabarit {
  readonly genre: GenreGabarit;
  /**
   * Hauteur limite : altitude au-dessus du ±0,00 (m) ; retrait : distance (m) le long de la coupe depuis l'origine du
   * premier plan ; prospect : rapport H / L (sans unité), depuis le pied `pied` (m, le long de la coupe).
   */
  readonly valeur: number;
  readonly pied?: number;
  /** Source saisie (texte) ; vide = « non évaluée ». Aucune règle n'est fournie par Fadi. */
  readonly source: string;
}
export const GABARIT_MAX = 8;
export const SOURCE_GABARIT_MAX = 120;
export const PLANS_COUPE_MAX = 4;

/** Réglages d'une fenêtre « Coupe » (D7-F11-046, -073, -232). */
export interface CoupeVue {
  /** Plans de coupe parallèles, dans l'ordre ; plus d'un = coupe à décrochement. */
  readonly plans: readonly Id[];
  /** Profondeur vue (m) ; absente = celle de chaque plan. */
  readonly profondeur?: number;
  /** Balises désignées : terrain naturel (tirets) et fini (trait plein). Fadi ne fournit aucun terrain. */
  readonly tn?: Id;
  readonly tf?: Id;
  readonly gabarit?: readonly LigneGabarit[];
}

/** Réglages d'une fenêtre « Détail » liée (D7-F11-060). */
export interface DetailVue {
  /** Fenêtre source (même feuille), de nature coupe ou plan d'étage. */
  readonly source: string;
  /** Cadre du détail dans le repère de la vue source (m). */
  readonly cadre: { readonly min: P2; readonly max: P2 };
  /** Numéro de repère, unique sur la feuille. */
  readonly repere: number;
}
export const REPERE_DETAIL_MAX = 99;

const texte = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const p2 = (v: unknown): v is P2 => typeof v === "object" && v !== null && fini((v as P2).x) && fini((v as P2).y) && Math.abs((v as P2).x) < 1e6 && Math.abs((v as P2).y) < 1e6;

export function estLigneGabarit(v: unknown): v is LigneGabarit {
  if (typeof v !== "object" || v === null) return false;
  const l = v as Record<string, unknown>;
  if (!Object.keys(l).every((k) => ["genre", "valeur", "pied", "source"].includes(k))) return false;
  if (!GENRES_GABARIT.includes(l["genre"] as GenreGabarit) || !fini(l["valeur"]) || Math.abs(l["valeur"]) > 1000 || !texte(l["source"], SOURCE_GABARIT_MAX)) return false;
  if (l["genre"] === "prospect" && !((l["valeur"] as number) > 0)) return false;
  return l["pied"] === undefined || (l["genre"] === "prospect" && fini(l["pied"]) && Math.abs(l["pied"]) <= 1000);
}

export function estCoupeVue(v: unknown): v is CoupeVue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const c = v as Record<string, unknown>;
  if (!Object.keys(c).every((k) => ["plans", "profondeur", "tn", "tf", "gabarit"].includes(k))) return false;
  const p = c["plans"];
  if (!Array.isArray(p) || p.length < 1 || p.length > PLANS_COUPE_MAX || !p.every((x) => typeof x === "string" && x) || new Set(p).size !== p.length) return false;
  if (c["profondeur"] !== undefined && !(fini(c["profondeur"]) && c["profondeur"] > 0 && c["profondeur"] <= 1000)) return false;
  for (const k of ["tn", "tf"]) if (c[k] !== undefined && !(typeof c[k] === "string" && c[k])) return false;
  const g = c["gabarit"];
  return g === undefined || (Array.isArray(g) && g.length <= GABARIT_MAX && g.every(estLigneGabarit));
}

export function estDetailVue(v: unknown): v is DetailVue {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const c = d["cadre"] as Record<string, unknown> | undefined;
  return (
    Object.keys(d).every((k) => ["source", "cadre", "repere"].includes(k)) &&
    typeof d["source"] === "string" &&
    /^v[0-9]+$/.test(d["source"]) &&
    Number.isInteger(d["repere"]) &&
    (d["repere"] as number) >= 1 &&
    (d["repere"] as number) <= REPERE_DETAIL_MAX &&
    typeof c === "object" &&
    c !== null &&
    Object.keys(c).every((k) => k === "min" || k === "max") &&
    p2(c["min"]) &&
    p2(c["max"]) &&
    (c["max"] as P2).x - (c["min"] as P2).x > 1e-3 &&
    (c["max"] as P2).y - (c["min"] as P2).y > 1e-3
  );
}

/** Normale orientée d'un plan (côté coupé). */
const normaleOrientee = (p: PlanDeCoupe): Vec3 => (p.inverse ? { x: -p.normale.x, y: -p.normale.y, z: -p.normale.z } : p.normale);

/** Plans existants et parallèles de même sens, balises désignées existantes : sinon le motif. */
export function verifierCoupe(m: Modele, c: CoupeVue): "plans" | "terrain" | null {
  const plans = c.plans.map((id) => m.annotations?.plansDeCoupe[id]);
  if (plans.some((p) => !p)) return "plans";
  const n0 = normaleOrientee(plans[0]!);
  if (plans.some((p) => dot(normaleOrientee(p!), n0) < 1 - 1e-6)) return "plans";
  if ((c.tn && !m.annotations?.balises[c.tn]) || (c.tf && !m.annotations?.balises[c.tf]) || (c.tn && c.tn === c.tf)) return "terrain";
  return null;
}

/** Vue d'une coupe : on regarde le côté gardé, verticale en haut (y du modèle pour un plan horizontal). */
export function vueDeCoupe(m: Modele, c: CoupeVue): VueProjection | null {
  const p = m.annotations?.plansDeCoupe[c.plans[0] ?? ""];
  if (!p) return null;
  const n = normaleOrientee(p);
  const haut = Math.abs(n.z) > 0.99 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 };
  return { direction: { x: -n.x, y: -n.y, z: -n.z }, haut };
}

/** Morceau d'un segment dans la bande verticale [x0, x1] (null s'il en sort). */
function dansBande(a: P2, b: P2, x0: number, x1: number): [P2, P2] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  for (const [pp, q] of [[-dx, a.x - x0], [dx, x1 - a.x]] as const) {
    if (Math.abs(pp) < 1e-15) {
      if (q < 0) return null;
      continue;
    }
    const r = q / pp;
    if (pp < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
  }
  if (t1 - t0 < 1e-12) return null;
  const P = (t: number): P2 => ({ x: a.x + dx * t, y: a.y + (b.y - a.y) * t });
  return [P(t0), P(t1)];
}

/**
 * Coupe d'une fenêtre (D7-F11-046, -073) : chaque plan est projeté dans la même vue ; à décrochement, chaque plan garde la
 * bande de la coupe qui lui revient (son étendue le long de la coupe, sans chevauchement), et les morceaux se suivent.
 * Les arêtes coupées d'une balise de terrain désignée ne sont pas des sections ouvertes : TN en tirets (classe
 * « caché »), TF en trait plein (classe « coupé »). Repère de la vue (m).
 */
export function projeterCoupe(m: Modele, c: CoupeVue): PlanProjete {
  const vue = vueDeCoupe(m, c);
  if (!vue || verifierCoupe(m, c) === "plans") return { traits: [], poches: [], cadre: null };
  const R = repereVue(vue);
  const terrains = [c.tn, c.tf].filter((b): b is Id => !!b);
  const plans = c.plans.map((id) => m.annotations!.plansDeCoupe[id]!);
  // Étendue de chaque plan le long de la coupe, triée ; une bande commence où finit la précédente.
  const etendues = plans
    .map((p) => {
      const centre = dot(p.origine, R.x);
      const demi = p.demiU * Math.abs(dot(p.u, R.x)) + p.demiW * Math.abs(dot(p.w, R.x));
      return { p, x0: centre - demi, x1: centre + demi };
    })
    .sort((a, b) => a.x0 - b.x0);
  let fin = -Infinity;
  const traits: TraitProjete[] = [];
  const poches: PocheProjetee[] = [];
  const ouvertes: P2[][] = [];
  for (const [i, e] of etendues.entries()) {
    const x0 = plans.length === 1 ? -Infinity : i === 0 ? -Infinity : Math.max(e.x0, fin);
    const x1 = plans.length === 1 || i === etendues.length - 1 ? Infinity : e.x1;
    fin = e.x1;
    const plan = c.profondeur !== undefined ? { ...e.p, profondeur: c.profondeur } : e.p;
    const pr = projeterPlan(m, vue, { plan, ...(terrains.length ? { terrains } : {}) });
    for (const t of pr.traits) {
      const morceau = dansBande(t.a, t.b, x0, x1);
      if (!morceau) continue;
      const terrain = t.classe === "coupe" && t.balise ? (t.balise === c.tn ? "cache" : t.balise === c.tf ? "coupe" : null) : null;
      traits.push({ ...t, a: morceau[0], b: morceau[1], ...(terrain ? { classe: terrain } : {}) });
    }
    for (const po of pr.poches) {
      const boucles = po.boucles.filter((b) => {
        const x = centre(b).x;
        return x >= x0 && x <= x1;
      });
      if (boucles.length) poches.push({ ...po, boucles });
    }
    for (const o of pr.ouvertes ?? []) if (o.length && centre(o).x >= x0 && centre(o).x <= x1) ouvertes.push([...o]);
  }
  return { traits, poches, cadre: cadreDe(traits), ...(ouvertes.length ? { ouvertes } : {}) };
}

const cadreDe = (traits: readonly TraitProjete[]): PlanProjete["cadre"] => {
  const pts = traits.flatMap((t) => [t.a, t.b]);
  return pts.length ? { min: { x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) }, max: { x: Math.max(...pts.map((p) => p.x)), y: Math.max(...pts.map((p) => p.y)) } } : null;
};

/** Segment rogné au rectangle (Liang-Barsky) ; null s'il en sort. */
function dansCadre(a: P2, b: P2, r: DetailVue["cadre"]): [P2, P2] | null {
  const x = dansBande(a, b, r.min.x, r.max.x);
  if (!x) return null;
  const t = dansBande({ x: x[0].y, y: x[0].x }, { x: x[1].y, y: x[1].x }, r.min.y, r.max.y);
  return t ? [{ x: t[0].y, y: t[0].x }, { x: t[1].y, y: t[1].x }] : null;
}

/** Boucle rognée au rectangle (Sutherland-Hodgman, fenêtre convexe). */
function boucleDansCadre(b: readonly P2[], r: DetailVue["cadre"]): P2[] {
  let pts = [...b];
  const bords: [(p: P2) => number, (p: P2, q: P2) => P2][] = [
    [(p) => p.x - r.min.x, (p, q) => ({ x: r.min.x, y: p.y + ((q.y - p.y) * (r.min.x - p.x)) / (q.x - p.x) })],
    [(p) => r.max.x - p.x, (p, q) => ({ x: r.max.x, y: p.y + ((q.y - p.y) * (r.max.x - p.x)) / (q.x - p.x) })],
    [(p) => p.y - r.min.y, (p, q) => ({ x: p.x + ((q.x - p.x) * (r.min.y - p.y)) / (q.y - p.y), y: r.min.y })],
    [(p) => r.max.y - p.y, (p, q) => ({ x: p.x + ((q.x - p.x) * (r.max.y - p.y)) / (q.y - p.y), y: r.max.y })],
  ];
  for (const [dedansBord, inter] of bords) {
    const sortie: P2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[(i + 1) % pts.length]!;
      const ip = dedansBord(p) >= 0;
      const iq = dedansBord(q) >= 0;
      if (ip) sortie.push(p);
      if (ip !== iq) sortie.push(inter(p, q));
    }
    pts = sortie;
    if (!pts.length) break;
  }
  return pts;
}

/** Détail lié : la projection de la source, rognée à son cadre (le poché est découpé exactement). */
export function rognerAuCadre(p: PlanProjete, r: DetailVue["cadre"]): PlanProjete {
  const traits: TraitProjete[] = [];
  for (const t of p.traits) {
    const s = dansCadre(t.a, t.b, r);
    if (s) traits.push({ ...t, a: s[0], b: s[1] });
  }
  const poches: PocheProjetee[] = [];
  for (const po of p.poches) {
    const boucles = po.boucles.map((b) => boucleDansCadre(b, r)).filter((b) => b.length >= 3);
    if (boucles.length) poches.push({ ...po, boucles });
  }
  const ouvertes = (p.ouvertes ?? []).filter((o) => o.some((q) => q.x >= r.min.x && q.x <= r.max.x && q.y >= r.min.y && q.y <= r.max.y));
  // Le cadre du détail est celui choisi, pas l'emprise de ce qui reste : le détail se dessine tel qu'on l'a cadré.
  return { traits, poches, cadre: { min: r.min, max: r.max }, ...(ouvertes.length ? { ouvertes } : {}) };
}

/** Texte d'une ligne de gabarit, sa valeur et sa source ; sans source : « non évaluée ». */
export function lignesGabarit(c: CoupeVue, m: Modele, cadre: { readonly min: P2; readonly max: P2 }): { readonly genre: GenreGabarit; readonly a: P2; readonly b: P2; readonly evaluee: boolean; readonly ligne: LigneGabarit }[] {
  const vue = vueDeCoupe(m, c);
  const p = m.annotations?.plansDeCoupe[c.plans[0] ?? ""];
  if (!vue || !p) return [];
  const R = repereVue(vue);
  const x0 = dot(p.origine, R.x);
  const vertical = Math.abs(R.y.z) > 0.99;
  if (!vertical) return [];
  const out: { genre: GenreGabarit; a: P2; b: P2; evaluee: boolean; ligne: LigneGabarit }[] = [];
  // Les lignes débordent la vue d'une petite marge ; la fenêtre s'agrandit pour les contenir (composerFeuille).
  const marge = 0.5;
  const hauteurs = (c.gabarit ?? []).filter((l) => l.genre === "hauteur").map((l) => l.valeur);
  const g = { x0: cadre.min.x - marge, x1: cadre.max.x + marge, y0: Math.min(cadre.min.y, 0), y1: Math.max(cadre.max.y, ...hauteurs) + marge };
  for (const l of c.gabarit ?? []) {
    const evaluee = l.source.trim().length > 0;
    if (l.genre === "hauteur") out.push({ genre: l.genre, a: { x: g.x0, y: l.valeur }, b: { x: g.x1, y: l.valeur }, evaluee, ligne: l });
    else if (l.genre === "retrait") out.push({ genre: l.genre, a: { x: x0 + l.valeur, y: g.y0 }, b: { x: x0 + l.valeur, y: g.y1 }, evaluee, ligne: l });
    else {
      const pied = x0 + (l.pied ?? 0);
      const h = g.y1;
      out.push({ genre: l.genre, a: { x: pied, y: 0 }, b: { x: pied + h / l.valeur, y: h }, evaluee, ligne: l });
    }
  }
  return out;
}

// ————————————————————————————————————————————————————————————— D3c : axonométries, coupe perspective pochée

/**
 * (C2, D3c, D7-F11-168) Axonométrie d'une fenêtre : cavalière (angle des fuyantes 30°, 45° ou 60°, rapport 0,5 ou 1),
 * planométrique (plan tourné de 30° ou 45°, verticales à 1 ou 2/3), isométrique (axes à 30°), dimétrique 7°/42°
 * (x réduit de moitié). Conventions de dessin normalisées : le dessin est à l'échelle sur ses axes, ce que dit le titre.
 */
export type GenreAxo = "cavaliere" | "planometrique" | "isometrique" | "dimetrique";
export const GENRES_AXO: readonly GenreAxo[] = ["cavaliere", "planometrique", "isometrique", "dimetrique"];
export const ANGLES_CAVALIERE = [30, 45, 60] as const;
export const RAPPORTS_CAVALIERE = [0.5, 1] as const;
export const ANGLES_PLANOMETRIQUE = [30, 45] as const;
export interface AxoVue {
  readonly genre: GenreAxo;
  /** Cavalière : angle des fuyantes ; planométrique : rotation du plan (30 = 30°/60°, 45 = 45°/45°). */
  readonly angle?: number;
  /** Cavalière : rapport de réduction des fuyantes. */
  readonly rapport?: number;
  /** Planométrique : verticales réduites aux 2/3. */
  readonly reduites?: boolean;
}
export function estAxoVue(v: unknown): v is AxoVue {
  if (!v || typeof v !== "object") return false;
  const a = v as Record<string, unknown>;
  const cles = Object.keys(a);
  if (a["genre"] === "cavaliere") return cles.every((k) => ["genre", "angle", "rapport"].includes(k)) && (ANGLES_CAVALIERE as readonly unknown[]).includes(a["angle"]) && (RAPPORTS_CAVALIERE as readonly unknown[]).includes(a["rapport"]);
  if (a["genre"] === "planometrique") return cles.every((k) => ["genre", "angle", "reduites"].includes(k)) && (ANGLES_PLANOMETRIQUE as readonly unknown[]).includes(a["angle"]) && (a["reduites"] === undefined || a["reduites"] === true);
  return (a["genre"] === "isometrique" || a["genre"] === "dimetrique") && cles.length === 1;
}
/** Réglages par défaut d'un genre (conventions de dessin, modifiables). */
export function axoParDefaut(genre: GenreAxo): AxoVue {
  return genre === "cavaliere" ? { genre, angle: 45, rapport: 0.5 } : genre === "planometrique" ? { genre, angle: 30 } : { genre };
}

const rad = (d: number) => (d * Math.PI) / 180;
const dir2 = (deg: number, k = 1): P2 => ({ x: k * Math.cos(rad(deg)), y: k * Math.sin(rad(deg)) });
/** Images sur le papier (en mètres du modèle) des axes x, y, z. */
export function axesAxo(a: AxoVue): { readonly ex: P2; readonly ey: P2; readonly ez: P2 } {
  switch (a.genre) {
    case "cavaliere":
      // Façade (x, z) vraie grandeur, fuyantes y à l'angle et au rapport choisis.
      return { ex: { x: 1, y: 0 }, ey: dir2(a.angle ?? 45, a.rapport ?? 0.5), ez: { x: 0, y: 1 } };
    case "planometrique": {
      // Plan vraie grandeur tourné, verticales à 1 ou 2/3.
      const t = a.angle ?? 30;
      return { ex: dir2(t), ey: dir2(t + 90), ez: { x: 0, y: a.reduites ? 2 / 3 : 1 } };
    }
    case "isometrique":
      return { ex: dir2(210), ey: dir2(330), ez: { x: 0, y: 1 } };
    case "dimetrique":
      return { ex: dir2(222, 0.5), ey: dir2(353), ez: { x: 0, y: 1 } };
  }
}

/** Transformation linéaire d'une axonométrie : écran (x, z) = axes, profondeur le long du noyau (œil au-dessus). */
export function transformationAxo(a: AxoVue): Transformation {
  const { ex, ey, ez } = axesAxo(a);
  const l1 = { x: ex.x, y: ey.x, z: ez.x };
  const l2 = { x: ex.y, y: ey.y, z: ez.y };
  let d = normalize(cross(l1, l2));
  if (d.z > 0) d = scale(d, -1);
  // Matrice M (lignes l1, d, l2) et son inverse par les cofacteurs.
  const M = [l1, d, l2];
  const det = dot(M[0]!, cross(M[1]!, M[2]!));
  const c0 = cross(M[1]!, M[2]!);
  const c1 = cross(M[2]!, M[0]!);
  const c2 = cross(M[0]!, M[1]!);
  return {
    vers: (p) => ({ x: dot(l1, p), y: dot(d, p), z: dot(l2, p) }),
    depuis: (q) => scale(add(add(scale(c0, q.x), scale(c1, q.y)), scale(c2, q.z)), 1 / det),
  };
}

/** Dessin vectoriel au trait caché d'une axonométrie (repère du papier, mètres sur les axes). */
export function projeterAxonometrie(m: Modele, a: AxoVue): PlanProjete {
  return projeterPlan(m, VUE_TRANSFORMEE, { plan: null, transformation: transformationAxo(a) });
}

/**
 * (C2, D3c, D7-F11-134, D8-F12-081) Coupe perspective pochée : une scène en perspective (œil, cible, champ) et un plan de
 * coupe ; la tranche coupée est en aplat noir ou gris. Sans échelle.
 */
export type AplatPerspective = "noir" | "gris";
export const APLATS_PERSPECTIVE: readonly AplatPerspective[] = ["noir", "gris"];
export interface PerspectiveVue {
  readonly scene: Id;
  readonly plan: Id;
  readonly aplat: AplatPerspective;
}
export function estPerspectiveVue(v: unknown): v is PerspectiveVue {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return Object.keys(p).every((k) => ["scene", "plan", "aplat"].includes(k)) && typeof p["scene"] === "string" && typeof p["plan"] === "string" && APLATS_PERSPECTIVE.includes(p["aplat"] as AplatPerspective);
}
/** « scene » : scène absente ou non en perspective ; « plans » : plan de coupe absent. */
export function verifierPerspective(m: Modele, v: PerspectiveVue): "scene" | "plans" | null {
  const sc = m.annotations?.scenes?.[v.scene];
  if (!sc || sc.projection !== "perspective" || len(sub(sc.cible, sc.position)) < 1e-6) return "scene";
  if (!m.annotations?.plansDeCoupe[v.plan]) return "plans";
  return null;
}
/** Rapport largeur / hauteur du champ retenu pour la découpe latérale (le champ de la scène est vertical). */
export const ASPECT_PERSPECTIVE = 1.5;
/**
 * Transformation projective d'une scène : (X, Y, Z) caméra → (f·X/Z, −f²/Z, f·Y/Z), f = distance œil-cible, de sorte que
 * la cible garde sa vraie grandeur. Gardés : devant l'œil (Z ≥ 5 % de f) et dans le champ.
 */
/**
 * Vue de la caméra courante (constats Codex #749) : `proche` est la distance du plan de découpe avant de la vue (mètres),
 * `champExact` garde son champ de vision tel quel (la vue admet 1° à 120°), `haut` est le vecteur haut de sa caméra (Dessus
 * et Dessous posent +Y). Sans elles, une vue dérivée coupe à 5 % de la distance œil-cible, borne le champ à 5°-170° et
 * prend +Z pour haut.
 */
export function transformationPerspective(sc: { readonly position: Vec3; readonly cible: Vec3; readonly champDeVision: number; readonly verticales?: boolean }, aspect = ASPECT_PERSPECTIVE,
  vue: { readonly proche?: number; readonly champExact?: boolean; readonly haut?: Vec3 } = {}): Transformation {
  const proche = vue.proche;
  const E = sc.position;
  const avant = sub(sc.cible, E);
  const champ = vue.champExact && sc.champDeVision > 0 && sc.champDeVision < 180 ? sc.champDeVision : Math.min(Math.max(sc.champDeVision, 5), 170);
  // Verticales droites (PL1-221) : même œil, regard à l'horizontale, image décalée de `s`.
  const o = sc.verticales ? optiqueRedressee({ position: E, cible: sc.cible, champDeVision: champ }) : null;
  const f = len(avant) * (o?.cosinus ?? 1);
  const s = o?.decalage ?? 0;
  const w = o ? o.avant : normalize(avant);
  const haut = !o && vue.haut && [vue.haut.x, vue.haut.y, vue.haut.z].every(Number.isFinite) && len(cross(w, vue.haut)) > 1e-6 ? vue.haut : { x: 0, y: 0, z: 1 };
  const r0 = cross(w, haut);
  const r = len(r0) > 1e-6 ? normalize(r0) : normalize(cross(w, { x: 0, y: 1, z: 0 }));
  const u = cross(r, w);
  const tv = Math.tan(rad((o?.champ ?? champ) / 2));
  const th = tv * aspect;
  const cam = (p: Vec3) => {
    const d = sub(p, E);
    return { X: dot(d, r), Y: dot(d, u), Z: dot(d, w) };
  };
  return {
    vers: (p) => {
      const c = cam(p);
      return { x: (f * c.X) / c.Z, y: (-f * f) / c.Z, z: (f * c.Y) / c.Z - f * s };
    },
    depuis: (q) => {
      const Z = (-f * f) / q.y;
      return add(E, add(add(scale(r, (q.x * Z) / f), scale(u, (q.z / f + s) * Z)), scale(w, Z)));
    },
    limites: [(p) => cam(p).Z - (proche !== undefined && Number.isFinite(proche) && proche > 0 ? proche : 0.05 * f), (p) => th * cam(p).Z - cam(p).X, (p) => th * cam(p).Z + cam(p).X, (p) => (tv + s) * cam(p).Z - cam(p).Y, (p) => (tv - s) * cam(p).Z + cam(p).Y],
  };
}
/** Dessin vectoriel d'une coupe perspective : traits cachés éliminés, tranche coupée pochée. */
export function projeterCoupePerspective(m: Modele, v: PerspectiveVue): PlanProjete {
  if (verifierPerspective(m, v)) return { traits: [], poches: [], cadre: null };
  const sc = m.annotations!.scenes![v.scene]!;
  return projeterPlan(m, VUE_TRANSFORMEE, { plan: m.annotations!.plansDeCoupe[v.plan]!, transformation: transformationPerspective(sc) });
}
