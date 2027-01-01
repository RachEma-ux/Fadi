import { triangulerFace, type Maillage } from "./maillage.js";
import type { AdaptateurBooleens, PointPlan, PolygonePlan } from "./outils/machine.js";
import type { Point2 } from "./contours-decoupe.js";
import { solideDuRelief, type GrilleRelief, type SolideRelief } from "./relief-solide.js";
import { v3 } from "./vecteur.js";

/**
 * GEO-122, GEO-123 (E88) : routes, site et ponts d'une maquette imprimée ou fraisée, posés dans le relief fermé
 * (`solideDuRelief`). Pur, sans DOM ; le moteur booléen est fourni par l'appelant. Tout est en mètres du modèle : les mm
 * saisis sont ramenés au terrain (mm × N / 1000) par l'appelant.
 *
 * - **Gravée** : une rainure suit le contour de la route ; le dessus reste en place.
 * - **Creusée** : toute la largeur descend de la profondeur saisie, en suivant le terrain.
 * - **Encastrée** : creusée, plus une pièce à part qui remplit le creux et affleure le terrain, au jeu saisi près.
 * - **Site** : gravé ou creusé, par les mêmes règles, depuis son contour.
 * - **Pont** : un tablier plat, pièce à part. Son dessous est à la hauteur libre saisie au-dessus du terrain, au point où
 *   il franchit la voie.
 *
 * Rien n'est fourni : une largeur, une hauteur libre ou une épaisseur absente met l'objet dans `nonEvalues`, il n'est
 * jamais posé à plat en silence. Là où deux creux se croisent, le plus profond l'emporte.
 */
export type ModeVoie = "gravee" | "encastree" | "creusee";
export type CalqueMaquette = "VOIES_GRAVEES" | "VOIES_ENCASTREES" | "VOIES_CREUSEES" | "SITE_GRAVE" | "SITE_CREUSE" | "PONTS";
export const CALQUES_VOIES: Readonly<Record<ModeVoie, CalqueMaquette>> = Object.freeze({ gravee: "VOIES_GRAVEES", encastree: "VOIES_ENCASTREES", creusee: "VOIES_CREUSEES" });

/** Axe et largeur dans le repère du dessin, en mètres. `null` : la source ne donne pas la largeur. */
export interface VoieMaquette { readonly id: string; readonly axe: readonly Point2[]; readonly largeurM: number | null; readonly mode: ModeVoie }
export interface PontMaquette {
  readonly id: string; readonly axe: readonly Point2[]; readonly largeurM: number | null;
  /** Point de l'axe où le pont passe au-dessus de la voie franchie. */
  readonly franchit: Point2;
  readonly hauteurLibreM: number | null;
  readonly epaisseurM: number | null;
}
export interface SiteMaquette { readonly contour: readonly Point2[]; readonly mode: "grave" | "creuse" }
/** Valeurs saisies ; seules celles qu'un mode demandé emploie sont exigées. */
export interface ReglagesMaquette {
  readonly socleM: number;
  /** Profondeur d'une rainure gravée et largeur de l'outil qui la trace. */
  readonly gravure?: { readonly profondeurM: number; readonly largeurM: number };
  readonly profondeurCreuseeM?: number;
  /** Profondeur du logement (épaisseur de la pièce) et jeu laissé de chaque côté. */
  readonly encastrement?: { readonly profondeurM: number; readonly jeuM: number };
  readonly profondeurSiteM?: number;
}
export interface DemandeMaquette {
  readonly grille: GrilleRelief;
  readonly voies: readonly VoieMaquette[];
  readonly ponts: readonly PontMaquette[];
  readonly site: SiteMaquette | null;
  readonly reglages: ReglagesMaquette;
}

export type MotifMaquetteNonEvalue = "axe" | "largeur" | "hauteur" | "epaisseur" | "hors-emprise" | "jeu";
export interface NonEvalueMaquette { readonly genre: "voie" | "pont" | "site"; readonly id: string; readonly motif: MotifMaquetteNonEvalue }
/** Pièce à part, à sa place dans le repère de la pièce (coin bas du socle en 0, 0, 0). */
export interface PieceMaquette {
  readonly id: string;
  readonly calque: CalqueMaquette;
  readonly maillage: Maillage;
}
export interface PontPose extends PieceMaquette {
  /** Hauteurs du dessous et du dessus du tablier, dans le repère vertical de la grille. */
  readonly dessousM: number;
  readonly dessusM: number;
  /** Le tablier entre quelque part dans le terrain : dit, jamais corrigé. */
  readonly toucheTerrain: boolean;
}
export interface TraceMaquette { readonly calque: CalqueMaquette; readonly points: readonly Point2[]; readonly ferme: boolean }
export type MaquetteVoies =
  | {
    readonly ok: true;
    /** Le relief, creusé et gravé. */
    readonly relief: Maillage;
    readonly encastrees: readonly PieceMaquette[];
    readonly ponts: readonly PontPose[];
    /** Contours au dessus, bornés à l'emprise, un calque par mode : pour la découpe et la gravure laser. */
    readonly traces: readonly TraceMaquette[];
    readonly nonEvalues: readonly NonEvalueMaquette[];
    readonly empriseM: readonly [number, number];
    /** Hauteur du point le plus bas du terrain, dans le repère de la grille ; elle est à `socleM` dans la pièce. */
    readonly basM: number;
  }
  | Extract<SolideRelief, { ok: false }>
  | { readonly ok: false; readonly motif: "moteur" }
  /** Un réglage demandé par un mode manque ou n'est pas une longueur. */
  | { readonly ok: false; readonly motif: "reglage"; readonly reglage: "gravure" | "creusee" | "encastrement" | "site" }
  /** La profondeur percerait le socle. */
  | { readonly ok: false; readonly motif: "profondeur"; readonly profondeurM: number; readonly socleM: number };

const positif = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const finiPoint = (p: Point2) => Number.isFinite(p.x) && Number.isFinite(p.y);
const aireSignee = (p: readonly PointPlan[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const direct = (p: PointPlan[]): PointPlan[] => (aireSignee(p) < 0 ? p.reverse() : p);
const sansDoublons = (points: readonly Point2[], ferme: boolean): Point2[] =>
  points.filter((p, i) => { const q = i ? points[i - 1]! : ferme ? points[points.length - 1]! : null; return !q || p === q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-9; });

/** Un angle plus fermé que celui-ci est coupé droit au lieu de finir en pointe (rapport pointe / demi-largeur). */
const POINTE_MAX = 2;

/** Bande de largeur constante autour d'une ligne : un rectangle par côté, un coin par angle, réunis par le moteur. */
function bande(ligne: readonly Point2[], largeurM: number, ferme: boolean, plans: NonNullable<AdaptateurBooleens["plans"]>): PolygonePlan[] {
  const p = sansDoublons(ligne, ferme), d = largeurM / 2, n = p.length, cotes = ferme ? n : n - 1;
  if (n < (ferme ? 3 : 2)) return [];
  const normales = Array.from({ length: cotes }, (_, i) => { const a = p[i]!, b = p[(i + 1) % n]!, l = Math.hypot(b.x - a.x, b.y - a.y); return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; });
  const morceaux: PolygonePlan[] = [];
  const poser = (points: PointPlan[]) => { if (Math.abs(aireSignee(points)) > 1e-12) morceaux.push({ exterieur: direct(points), trous: [] }); };
  normales.forEach((m, i) => {
    const a = p[i]!, b = p[(i + 1) % n]!;
    poser([[a.x + m.x * d, a.y + m.y * d], [b.x + m.x * d, b.y + m.y * d], [b.x - m.x * d, b.y - m.y * d], [a.x - m.x * d, a.y - m.y * d]]);
  });
  for (let i = ferme ? 0 : 1; i < cotes; i++) {
    const s = p[i]!, u = normales[(i + cotes - 1) % cotes]!, w = normales[i]!;
    const tourne = u.x * w.y - u.y * w.x, cote = tourne > 0 ? -d : d;
    const coin: PointPlan[] = [[s.x, s.y], [s.x + u.x * cote, s.y + u.y * cote]];
    const demi = 1 + u.x * w.x + u.y * w.y; // 2·cos²(angle / 2)
    if (demi > 2 / (POINTE_MAX * POINTE_MAX)) coin.push([s.x + (u.x + w.x) * cote / demi, s.y + (u.y + w.y) * cote / demi]);
    coin.push([s.x + w.x * cote, s.y + w.y * cote]);
    poser(coin);
  }
  return morceaux.length > 1 ? plans.union(morceaux) as PolygonePlan[] : morceaux;
}

/** Axe raccourci de `d` à chaque bout ; vide s'il n'en reste rien. */
function raccourcir(axe: readonly Point2[], d: number): Point2[] {
  const bout = (ligne: readonly Point2[]): Point2[] => {
    let reste = d;
    for (let i = 0; i + 1 < ligne.length; i++) {
      const a = ligne[i]!, b = ligne[i + 1]!, l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l > reste + 1e-9) return [{ x: a.x + (b.x - a.x) * reste / l, y: a.y + (b.y - a.y) * reste / l }, ...ligne.slice(i + 1)];
      reste -= l;
    }
    return [];
  };
  return d > 0 ? bout(bout(axe).reverse()).reverse() : [...axe];
}

/** Volume droit d'un polygone entre deux hauteurs. */
function prisme(poly: PolygonePlan, bas: number, haut: number): Maillage | null {
  const anneaux = [poly.exterieur, ...poly.trous], points = anneaux.flat(), n = points.length;
  const enV = (a: readonly PointPlan[]) => a.map(([x, y]) => v3(x, y, 0));
  const dessus = triangulerFace(enV(poly.exterieur), poly.trous.map(enV), v3(0, 0, 1), { strict: true });
  if (!dessus.length) return null;
  const positions = [...points.flatMap(([x, y]) => [x, y, haut]), ...points.flatMap(([x, y]) => [x, y, bas])], triangles = [...dessus];
  for (let i = 0; i < dessus.length; i += 3) triangles.push(n + dessus[i]!, n + dessus[i + 2]!, n + dessus[i + 1]!);
  let base = 0;
  anneaux.forEach((a, k) => {
    // Extérieur direct, trous inverses : la matière est à gauche du bord, le flanc regarde vers l'extérieur.
    const droit = (aireSignee(a) > 0) === (k === 0);
    for (let i = 0; i < a.length; i++) {
      const u = base + i, w = base + (i + 1) % a.length, [p, q] = droit ? [u, w] : [w, u];
      triangles.push(p, n + p, n + q, p, n + q, q);
    }
    base += a.length;
  });
  return { positions, triangles };
}

/** Morceaux sans contact d'un maillage, dans un ordre qui ne dépend que de leur place (du sud au nord, puis d'ouest en est). */
export function morceauxMaillage(m: Maillage): Maillage[] {
  const n = m.positions.length / 3, chef = Int32Array.from({ length: n }, (_, i) => i);
  const racine = (i: number): number => { while (chef[i] !== i) { chef[i] = chef[chef[i]!]!; i = chef[i]!; } return i; };
  const lier = (a: number, b: number) => { chef[racine(a)] = racine(b); };
  // Deux sommets à la même place comptent pour un.
  const places = new Map<string, number>();
  for (let i = 0; i < n; i++) { const cle = `${m.positions[3 * i]}|${m.positions[3 * i + 1]}|${m.positions[3 * i + 2]}`, vu = places.get(cle); if (vu === undefined) places.set(cle, i); else lier(i, vu); }
  for (let t = 0; t < m.triangles.length; t += 3) { lier(m.triangles[t]!, m.triangles[t + 1]!); lier(m.triangles[t]!, m.triangles[t + 2]!); }
  const groupes = new Map<number, { positions: number[]; triangles: number[]; indices: Map<number, number>; min: [number, number] }>();
  m.triangles.forEach((i) => {
    const r = racine(i), g = groupes.get(r) ?? { positions: [], triangles: [], indices: new Map<number, number>(), min: [Infinity, Infinity] as [number, number] };
    groupes.set(r, g);
    let k = g.indices.get(i);
    if (k === undefined) {
      k = g.positions.length / 3;
      g.indices.set(i, k);
      const x = m.positions[3 * i]!, y = m.positions[3 * i + 1]!;
      g.positions.push(x, y, m.positions[3 * i + 2]!);
      g.min = [Math.min(g.min[0], x), Math.min(g.min[1], y)];
    }
    g.triangles.push(k);
  });
  return [...groupes.values()].sort((a, b) => a.min[1] - b.min[1] || a.min[0] - b.min[0]).map(({ positions, triangles }) => ({ positions, triangles }));
}

/** Portions d'un contour fermé à l'intérieur de l'emprise ; les bords de l'emprise ne sont pas des traits. */
function bornerContour(points: readonly PointPlan[], [l, h]: readonly [number, number]): Omit<TraceMaquette, "calque">[] {
  const t = Math.max(l, h) * 1e-9, traits: Point2[][] = [];
  let coupe = false;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!, dx = b[0] - a[0], dy = b[1] - a[1];
    let de = 0, vers = 1;
    // Liang-Barsky ; un segment posé sur le bord de l'emprise ne se garde pas.
    for (const [p, q] of [[-dx, a[0]], [dx, l - a[0]], [-dy, a[1]], [dy, h - a[1]]] as const) {
      if (Math.abs(p) <= t) { if (q <= t) vers = -1; } else if (p < 0) de = Math.max(de, q / p); else vers = Math.min(vers, q / p);
    }
    if (de > 0 || vers < 1) coupe = true;
    if (vers - de <= 1e-12) return;
    const u = { x: a[0] + dx * de, y: a[1] + dy * de }, w = { x: a[0] + dx * vers, y: a[1] + dy * vers };
    const dernier = traits.at(-1), fin = dernier?.at(-1);
    if (fin && Math.hypot(fin.x - u.x, fin.y - u.y) <= t) dernier!.push(w); else traits.push([u, w]);
  });
  if (!coupe) return [{ points: points.map(([x, y]) => ({ x, y })), ferme: true }];
  const premier = traits[0], dernier = traits.at(-1);
  if (premier && dernier && premier !== dernier && Math.hypot(premier[0]!.x - dernier.at(-1)!.x, premier[0]!.y - dernier.at(-1)!.y) <= t) { traits[0] = [...dernier, ...premier.slice(1)]; traits.pop(); }
  return traits.map((p) => ({ points: p, ferme: false }));
}

/** Repère de la pièce, le même que `solideDuRelief` : premier rang sur l'axe X, coin bas en 0, 0. */
function repereDe(grille: GrilleRelief) {
  const bruts = grille.flat() as { x: number; y: number; z: number }[], o = bruts[0]!, f = grille[0]!.at(-1)!;
  const angle = Math.atan2(f.y - o.y, f.x - o.x), cos = Math.cos(-angle), sin = Math.sin(-angle);
  const tourner = (p: Point2): Point2 => ({ x: (p.x - o.x) * cos - (p.y - o.y) * sin, y: (p.x - o.x) * sin + (p.y - o.y) * cos });
  let xmin = Infinity, ymin = Infinity, basM = Infinity;
  for (const p of bruts) { const q = tourner(p); xmin = Math.min(xmin, q.x); ymin = Math.min(ymin, q.y); basM = Math.min(basM, p.z); }
  return { basM, enPiece: (p: Point2): Point2 => { const q = tourner(p); return { x: q.x - xmin, y: q.y - ymin }; } };
}

/** Hauteur du dessus du relief en un point de la pièce, lue sur ses triangles ; `null` hors de l'emprise. */
export function hauteurRelief(relief: Maillage & { readonly facesParTriangle?: readonly unknown[] }, p: Point2): number | null {
  const s = (i: number) => [relief.positions[3 * i]!, relief.positions[3 * i + 1]!, relief.positions[3 * i + 2]!] as const;
  let haut: number | null = null;
  for (let t = 0; t < relief.triangles.length; t += 3) {
    const a = s(relief.triangles[t]!), b = s(relief.triangles[t + 1]!), c = s(relief.triangles[t + 2]!);
    const aire = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!(aire > 1e-12)) continue; // dessus seulement : flancs et socle ne regardent pas vers le haut
    const u = ((b[0] - p.x) * (c[1] - p.y) - (b[1] - p.y) * (c[0] - p.x)) / aire, v = ((c[0] - p.x) * (a[1] - p.y) - (c[1] - p.y) * (a[0] - p.x)) / aire, w = 1 - u - v;
    if (Math.min(u, v, w) < -1e-9) continue;
    const z = u * a[2] + v * b[2] + w * c[2];
    if (haut === null || z > haut) haut = z;
  }
  return haut;
}

const vide = (m: Maillage) => m.triangles.length === 0;

export function maquetteVoies(d: DemandeMaquette, moteur: AdaptateurBooleens): MaquetteVoies {
  const { reglages: g, grille } = d, plans = moteur.plans;
  if (!plans) return { ok: false, motif: "moteur" };
  const solide = solideDuRelief(grille, g.socleM);
  if (!solide.ok) return solide;
  const emploie = (m: ModeVoie) => d.voies.some((v) => v.mode === m);
  const gravure = g.gravure, encastrement = g.encastrement;
  if ((emploie("gravee") || d.site?.mode === "grave") && !(positif(gravure?.profondeurM) && positif(gravure.largeurM))) return { ok: false, motif: "reglage", reglage: "gravure" };
  if (emploie("creusee") && !positif(g.profondeurCreuseeM)) return { ok: false, motif: "reglage", reglage: "creusee" };
  if (emploie("encastree") && !(positif(encastrement?.profondeurM) && Number.isFinite(encastrement.jeuM) && encastrement.jeuM >= 0)) return { ok: false, motif: "reglage", reglage: "encastrement" };
  if (d.site?.mode === "creuse" && !positif(g.profondeurSiteM)) return { ok: false, motif: "reglage", reglage: "site" };

  const { basM, enPiece } = repereDe(grille), { empriseM } = solide;
  const depart: Maillage = { positions: solide.maillage.positions, triangles: solide.maillage.triangles };
  const hautPiece = g.socleM + solide.hauteurReliefM, marge = Math.max(...empriseM, hautPiece);
  const nonEvalues: NonEvalueMaquette[] = [], traces: TraceMaquette[] = [], creux: { polygones: PolygonePlan[]; profondeurM: number }[] = [], encastrees: PieceMaquette[] = [];
  const dansEmprise = (polygones: readonly PolygonePlan[]) => polygones.some((p) => {
    const xs = p.exterieur.map((q) => q[0]), ys = p.exterieur.map((q) => q[1]);
    return Math.min(...xs) < empriseM[0] && Math.max(...xs) > 0 && Math.min(...ys) < empriseM[1] && Math.max(...ys) > 0;
  });
  const tracer = (polygones: readonly PolygonePlan[], calque: CalqueMaquette) => { for (const p of polygones) for (const a of [p.exterieur, ...p.trous]) traces.push(...bornerContour(a, empriseM).map((t) => ({ ...t, calque }))); };
  const rainure = (polygones: readonly PolygonePlan[]) => plans.union(polygones.flatMap((p) => [p.exterieur, ...p.trous].flatMap((a) => bande(a.map(([x, y]) => ({ x, y })), gravure!.largeurM, true, plans)))) as PolygonePlan[];

  for (const mode of ["gravee", "encastree", "creusee"] as const) {
    const pleines: PolygonePlan[] = [], pieces: PolygonePlan[] = [];
    for (const v of d.voies) if (v.mode === mode) {
      const non = (motif: MotifMaquetteNonEvalue) => nonEvalues.push({ genre: "voie", id: v.id, motif });
      const axe = v.axe.every(finiPoint) ? sansDoublons(v.axe.map(enPiece), false) : [];
      if (axe.length < 2) { non("axe"); continue; }
      if (!positif(v.largeurM)) { non("largeur"); continue; }
      const b = bande(axe, v.largeurM, false, plans);
      if (!dansEmprise(b)) { non("hors-emprise"); continue; }
      pleines.push(...b);
      if (mode === "encastree") {
        const jeu = encastrement!.jeuM, court = raccourcir(axe, jeu);
        if (v.largeurM - 2 * jeu > 1e-9 && court.length > 1) pieces.push(...bande(court, v.largeurM - 2 * jeu, false, plans));
        else non("jeu");
      }
    }
    if (!pleines.length) continue;
    const reunies = plans.union(pleines) as PolygonePlan[];
    tracer(reunies, CALQUES_VOIES[mode]);
    creux.push(mode === "gravee" ? { polygones: rainure(reunies), profondeurM: gravure!.profondeurM } : { polygones: reunies, profondeurM: mode === "creusee" ? g.profondeurCreuseeM! : encastrement!.profondeurM });
    if (pieces.length) for (const p of plans.union(pieces) as PolygonePlan[]) encastrees.push({ id: "", calque: "VOIES_ENCASTREES", maillage: prisme(p, -marge, hautPiece + marge) ?? { positions: [], triangles: [] } });
  }
  if (d.site) {
    const contour = d.site.contour.every(finiPoint) ? sansDoublons(d.site.contour.map(enPiece), true) : [];
    const polygones = contour.length >= 3 ? plans.union([{ exterieur: direct(contour.map((p): PointPlan => [p.x, p.y])), trous: [] }]) as PolygonePlan[] : [];
    if (!polygones.length) nonEvalues.push({ genre: "site", id: "site", motif: "axe" });
    else if (!dansEmprise(polygones)) nonEvalues.push({ genre: "site", id: "site", motif: "hors-emprise" });
    else {
      tracer(polygones, d.site.mode === "grave" ? "SITE_GRAVE" : "SITE_CREUSE");
      creux.push(d.site.mode === "grave" ? { polygones: rainure(polygones), profondeurM: gravure!.profondeurM } : { polygones, profondeurM: g.profondeurSiteM! });
    }
  }
  const profond = creux.reduce((m, c) => Math.max(m, c.profondeurM), 0);
  if (profond >= g.socleM) return { ok: false, motif: "profondeur", profondeurM: profond, socleM: g.socleM };

  // Le fond d'un creux est le terrain lui-même, descendu de la profondeur : ce qui dépasse au-dessus de lui s'enlève.
  const descendu = (m: number): Maillage => ({ ...depart, positions: depart.positions.map((v, i) => (i % 3 === 2 ? v - m : v)) });
  let relief = depart;
  for (const { polygones, profondeurM } of creux) {
    const fond = descendu(profondeurM);
    for (const p of polygones) { const outil = prisme(p, 0, hautPiece + marge); if (outil) relief = moteur.difference(relief, moteur.difference(outil, fond)); }
  }
  const poses: PieceMaquette[] = [];
  if (encastrees.length) {
    const fond = descendu(encastrement!.profondeurM);
    for (const e of encastrees) if (!vide(e.maillage)) for (const m of morceauxMaillage(moteur.difference(moteur.intersection(depart, e.maillage), fond))) poses.push({ ...e, maillage: m });
  }

  const ponts: PontPose[] = [];
  for (const p of d.ponts) {
    const non = (motif: MotifMaquetteNonEvalue) => nonEvalues.push({ genre: "pont", id: p.id, motif });
    const axe = p.axe.every(finiPoint) && finiPoint(p.franchit) ? sansDoublons(p.axe.map(enPiece), false) : [];
    if (axe.length < 2) { non("axe"); continue; }
    if (!positif(p.largeurM)) { non("largeur"); continue; }
    if (!positif(p.hauteurLibreM)) { non("hauteur"); continue; }
    if (!positif(p.epaisseurM)) { non("epaisseur"); continue; }
    const sol = hauteurRelief(depart, enPiece(p.franchit));
    const tablier = bande(axe, p.largeurM, false, plans);
    if (sol === null || !dansEmprise(tablier)) { non("hors-emprise"); continue; }
    const dessous = sol + p.hauteurLibreM, dessus = dessous + p.epaisseurM;
    // Le tablier s'arrête au bord de la maquette, comme le relief.
    const cadre = prisme({ exterieur: [[0, 0], [empriseM[0], 0], [empriseM[0], empriseM[1]], [0, empriseM[1]]], trous: [] }, dessous - marge, dessus + marge)!;
    const maillage = tablier.flatMap((q) => prisme(q, dessous, dessus) ?? []).map((m) => moteur.intersection(m, cadre)).reduce<Maillage | null>((a, m) => (a ? moteur.union(a, m) : m), null);
    if (!maillage || vide(maillage)) { non("hors-emprise"); continue; }
    ponts.push({ id: p.id, calque: "PONTS", maillage, dessousM: dessous - g.socleM + basM, dessusM: dessus - g.socleM + basM, toucheTerrain: !vide(moteur.intersection(maillage, depart)) });
  }
  return { ok: true, relief, encastrees: poses.map((e, i) => ({ ...e, id: `V${i + 1}` })), ponts, traces, nonEvalues, empriseM, basM };
}
