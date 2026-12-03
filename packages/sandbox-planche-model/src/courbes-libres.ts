/**
 * Courbes libres (F03 Surfaces libres, lot 0 ; maquette `f03-lot0-info-entite.png`, point 33 validé par Roch le
 * 29.11.2026) : courbe de Bézier à poignées et courbe passant par des points. Pur, sans DOM.
 *
 * - La courbe garde sa définition (`ControleCourbe`) : ancres et poignées (Bézier), ou points de passage (spline de
 *   Catmull-Rom centripète, même calcul que l'outil « Courbe » de l'Atelier, D-012).
 * - Échantillonnage en `n` segments RÉPARTIS SELON LA COURBURE (décision du point 33) : chaque travée reçoit sa part
 *   des segments selon son poids (angle tourné + une part de longueur), puis les points sont placés à poids égal. Les
 *   ancres restent des sommets.
 * - Une courbe qui se croise est refusée ; une courbe fermée doit être plane (elle reçoit sa face).
 */
import { type Vec3, EPS, TOL, add, cross, dist, dot, len, normalize, scale, sub } from "./vecteur.js";

/** Ancre d'une courbe de Bézier : `entree` / `sortie` = poignées absolues ; absentes = point d'angle. */
export interface AncreBezier {
  readonly point: Vec3;
  readonly entree?: Vec3;
  readonly sortie?: Vec3;
}

export type ControleCourbe =
  | { readonly type: "bezier"; readonly ancres: readonly AncreBezier[]; readonly fermee: boolean }
  | { readonly type: "points"; readonly points: readonly Vec3[]; readonly fermee: boolean };

/** Segments par défaut d'une courbe libre (maquette : « 48s »). */
export const SEGMENTS_COURBE_LIBRE = 48;
export const SEGMENTS_LIBRE_MAX = 999;

export const MSG_COURBE_POINTS = "Une courbe demande au moins deux points (trois pour une courbe fermée).";
export const MSG_COURBE_CROISEE = "La courbe se croise : elle n'est pas créée.";
export const MSG_COURBE_NON_PLANE = "La courbe fermée n'est pas plane : elle n'est pas créée.";
export const msgSegmentsLibre = (min: number): string => `Le nombre de segments de cette courbe doit être compris entre ${min} et ${SEGMENTS_LIBRE_MAX}.`;

/** Points de contrôle visibles (ancres ou points de passage). */
export const pointsDuControle = (c: ControleCourbe): readonly Vec3[] => (c.type === "bezier" ? c.ancres.map((a) => a.point) : c.points);

/** Nombre de travées (chaque travée reçoit au moins un segment). */
export function nombreTravees(c: ControleCourbe): number {
  const n = pointsDuControle(c).length;
  return c.fermee ? n : n - 1;
}

/** Minimum de segments : une travée en reçoit au moins un, une courbe fermée au moins 3. */
export const segmentsMinimum = (c: ControleCourbe): number => Math.max(3, nombreTravees(c));

type Travee = (t: number) => Vec3;

function cubique(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3): Travee {
  return (t) => {
    const u = 1 - t;
    return add(add(scale(p0, u * u * u), scale(p1, 3 * u * u * t)), add(scale(p2, 3 * u * t * t), scale(p3, t * t * t)));
  };
}

/** Travée de Catmull-Rom centripète (Barry-Goldman) entre p1 et p2. */
function catmull(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3): Travee {
  const pas = (a: Vec3, b: Vec3) => Math.max(Math.sqrt(dist(a, b)), 1e-6);
  const t0 = 0;
  const t1 = t0 + pas(p0, p1);
  const t2 = t1 + pas(p1, p2);
  const t3 = t2 + pas(p2, p3);
  const mel = (a: Vec3, b: Vec3, ta: number, tb: number, t: number) => add(scale(a, (tb - t) / (tb - ta)), scale(b, (t - ta) / (tb - ta)));
  return (s) => {
    const t = t1 + (t2 - t1) * s;
    const a1 = mel(p0, p1, t0, t1, t);
    const a2 = mel(p1, p2, t1, t2, t);
    const a3 = mel(p2, p3, t2, t3, t);
    const b1 = mel(a1, a2, t0, t2, t);
    const b2 = mel(a2, a3, t1, t3, t);
    return mel(b1, b2, t1, t2, t);
  };
}

function travees(c: ControleCourbe): Travee[] {
  const r: Travee[] = [];
  if (c.type === "bezier") {
    const A = c.ancres;
    for (let i = 0; i < nombreTravees(c); i++) {
      const a = A[i]!;
      const b = A[(i + 1) % A.length]!;
      r.push(cubique(a.point, a.sortie ?? a.point, b.entree ?? b.point, b.point));
    }
    return r;
  }
  const P = c.points;
  const n = P.length;
  for (let i = 0; i < nombreTravees(c); i++) {
    const p1 = P[i]!;
    const p2 = P[(i + 1) % n]!;
    // Bouts d'une courbe ouverte : point fantôme symétrique (tangente naturelle).
    const p0 = c.fermee ? P[(i - 1 + n) % n]! : i > 0 ? P[i - 1]! : sub(scale(p1, 2), p2);
    const p3 = c.fermee ? P[(i + 2) % n]! : i + 2 < n ? P[i + 2]! : sub(scale(p2, 2), p1);
    r.push(catmull(p0, p1, p2, p3));
  }
  return r;
}

const FIN = 64;

/** Poids d'une suite de points serrés : angle tourné à chaque sommet intérieur + part de longueur. */
function poids(pts: readonly Vec3[], longueurTotale: number): number[] {
  const w: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const l = dist(pts[i - 1]!, pts[i]!);
    let angle = 0;
    if (i + 1 < pts.length) {
      const u = sub(pts[i]!, pts[i - 1]!);
      const v = sub(pts[i + 1]!, pts[i]!);
      if (len(u) > EPS && len(v) > EPS) angle = Math.acos(Math.max(-1, Math.min(1, dot(normalize(u), normalize(v)))));
    }
    w.push(angle + (longueurTotale > EPS ? (0.5 * l) / longueurTotale : 0) + 1e-9);
  }
  return w;
}

/**
 * Points de la courbe en `n` segments, répartis selon la courbure ; courbe fermée : le premier point n'est pas répété.
 * Lève une `RangeError` si `n` sort de [minimum ; 999] ou si la courbe a trop peu de points.
 */
export function echantillonner(c: ControleCourbe, n: number): Vec3[] {
  const nb = pointsDuControle(c).length;
  if (nb < 2 || (c.fermee && nb < 3)) throw new RangeError(MSG_COURBE_POINTS);
  const min = segmentsMinimum(c);
  if (!Number.isInteger(n) || n < min || n > SEGMENTS_LIBRE_MAX) throw new RangeError(msgSegmentsLibre(min));
  const T = travees(c);
  const fins = T.map((f) => Array.from({ length: FIN + 1 }, (_, k) => f(k / FIN)));
  const L = fins.reduce((s, p) => s + p.slice(1).reduce((x, q, i) => x + dist(p[i]!, q), 0), 0);
  const W = fins.map((p) => poids(p, L));
  const Ws = W.map((w) => w.reduce((s, x) => s + x, 0));
  const total = Ws.reduce((s, x) => s + x, 0);
  // Part de chaque travée (au moins 1), reste aux plus grands restes.
  const brut = Ws.map((x) => (n * x) / total);
  const parts = brut.map((x) => Math.max(1, Math.floor(x)));
  let reste = n - parts.reduce((s, x) => s + x, 0);
  const ordre = brut.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (let k = 0; reste > 0; k = (k + 1) % ordre.length, reste--) parts[ordre[k]!.i]!++;
  for (let k = parts.length - 1; reste < 0; k = (k - 1 + parts.length) % parts.length) if (parts[k]! > 1) parts[k]!--, reste++;
  const r: Vec3[] = [fins[0]![0]!];
  fins.forEach((p, i) => {
    const w = W[i]!;
    const cumul = [0];
    for (const x of w) cumul.push(cumul[cumul.length - 1]! + x);
    const tot = cumul[cumul.length - 1]!;
    const m = parts[i]!;
    let j = 1;
    for (let k = 1; k < m; k++) {
      const s = (tot * k) / m;
      while (j < cumul.length - 1 && cumul[j]! < s) j++;
      const s0 = cumul[j - 1]!;
      const s1 = cumul[j]!;
      const t = s1 - s0 > 0 ? (s - s0) / (s1 - s0) : 0;
      r.push(add(p[j - 1]!, scale(sub(p[j]!, p[j - 1]!), t)));
    }
    r.push(p[p.length - 1]!);
  });
  if (c.fermee) r.pop();
  return r;
}

/** Normale d'une suite de points (Newell) ; `null` si dégénérée. */
export function normaleDesPoints(pts: readonly Vec3[]): Vec3 | null {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    x += (a.y - b.y) * (a.z + b.z);
    y += (a.z - b.z) * (a.x + b.x);
    z += (a.x - b.x) * (a.y + b.y);
  }
  const n = { x, y, z };
  return len(n) > EPS ? normalize(n) : null;
}

/** Normale du premier triplet non aligné (courbe en huit, dont la normale de Newell s'annule). */
function normaleDUnTriplet(pts: readonly Vec3[]): Vec3 | null {
  for (let i = 2; i < pts.length; i++) {
    const n = cross(sub(pts[1]!, pts[0]!), sub(pts[i]!, pts[0]!));
    if (len(n) > EPS) return normalize(n);
  }
  return null;
}

/** Tous les points dans un même plan (tolérance 1e-6 m). */
export function estPlane(pts: readonly Vec3[], n: Vec3 | null = normaleDesPoints(pts)): boolean {
  if (!n || pts.length < 3) return true;
  const o = pts[0]!;
  return pts.every((p) => Math.abs(dot(n, sub(p, o))) <= TOL * 10);
}

/** La polyligne (fermée ou non) se croise-t-elle ? Segments voisins exclus ; test dans le plan de la courbe. */
export function seCroise(pts: readonly Vec3[], fermee: boolean, normale: Vec3 | null): boolean {
  const n = normale ?? normaleDesPoints(pts) ?? normaleDUnTriplet(pts);
  if (!n) return false;
  const a0 = Math.abs(n.x) < 0.9 ? normalize(cross(n, { x: 1, y: 0, z: 0 })) : normalize(cross(n, { x: 0, y: 1, z: 0 }));
  const b0 = cross(n, a0);
  const P = pts.map((p) => [dot(p, a0), dot(p, b0)] as const);
  const segs: [number, number][] = [];
  const m = fermee ? P.length : P.length - 1;
  for (let i = 0; i < m; i++) segs.push([i, (i + 1) % P.length]);
  const croise = (p: readonly [number, number], q: readonly [number, number], r: readonly [number, number], s: readonly [number, number]) => {
    const o = (a: readonly [number, number], b: readonly [number, number], c: readonly [number, number]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d1 = o(r, s, p);
    const d2 = o(r, s, q);
    const d3 = o(p, q, r);
    const d4 = o(p, q, s);
    const e = 1e-12;
    return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
  };
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 2; j < segs.length; j++) {
      if (fermee && i === 0 && j === segs.length - 1) continue;
      const [a, b] = segs[i]!;
      const [c, d] = segs[j]!;
      if (croise(P[a]!, P[b]!, P[c]!, P[d]!)) return true;
    }
  }
  return false;
}

/** Applique une transformation de points à la définition (déplacer, tourner, mettre à l'échelle, changer de repère). */
export function transformerControle(c: ControleCourbe, f: (p: Vec3) => Vec3): ControleCourbe {
  if (c.type === "points") return { type: "points", points: c.points.map(f), fermee: c.fermee };
  return {
    type: "bezier",
    fermee: c.fermee,
    ancres: c.ancres.map((a) => ({ point: f(a.point), ...(a.entree ? { entree: f(a.entree) } : {}), ...(a.sortie ? { sortie: f(a.sortie) } : {}) })),
  };
}

/** Longueur de la polyligne. */
export function longueurPolyligne(pts: readonly Vec3[], fermee: boolean): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1]!, pts[i]!);
  if (fermee && pts.length > 2) L += dist(pts[pts.length - 1]!, pts[0]!);
  return L;
}

/** Nombre d'ancres d'angle et lisses (Info entité) ; une courbe par points n'a que des points de passage. */
export function compterAncres(c: ControleCourbe): { readonly angles: number; readonly lisses: number } {
  if (c.type === "points") return { angles: 0, lisses: c.points.length };
  const angles = c.ancres.filter((a) => !a.entree && !a.sortie).length;
  return { angles, lisses: c.ancres.length - angles };
}

const estVec = (v: unknown): v is Vec3 => typeof v === "object" && v !== null && ["x", "y", "z"].every((k) => typeof (v as Record<string, unknown>)[k] === "number" && Number.isFinite((v as Record<string, number>)[k]));

/** Validateur d'une définition reçue (temps réel, fichier) : jamais crue sur parole. */
export function estControleCourbe(v: unknown): v is ControleCourbe {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (typeof o["fermee"] !== "boolean") return false;
  if (o["type"] === "points") return Array.isArray(o["points"]) && o["points"].length >= 2 && o["points"].length <= 1000 && o["points"].every(estVec);
  if (o["type"] !== "bezier" || !Array.isArray(o["ancres"]) || o["ancres"].length < 2 || o["ancres"].length > 1000) return false;
  return o["ancres"].every((a) => {
    if (typeof a !== "object" || a === null) return false;
    const x = a as Record<string, unknown>;
    return estVec(x["point"]) && (x["entree"] === undefined || estVec(x["entree"])) && (x["sortie"] === undefined || estVec(x["sortie"]));
  });
}

// ————————————————————————— F03, lot 2 « Modifier la courbe » (maquettes `f03-lot2*.png`, point 81 validé le 30.11.2026)

export const MSG_POINTS_MINIMUM = "Une courbe garde au moins deux points (trois si elle est fermée).";
export const MSG_BASCULE_POINTS = "Une courbe par points n'a que des points lisses : rien à basculer.";

/** Nombre de points de contrôle (ancres ou points de passage). */
export const nombrePoints = (c: ControleCourbe): number => pointsDuControle(c).length;

/** Déplace le point `i` en `p` ; ses poignées le suivent (même déplacement). */
export function deplacerPoint(c: ControleCourbe, i: number, p: Vec3): ControleCourbe {
  if (c.type === "points") return { ...c, points: c.points.map((q, k) => (k === i ? p : q)) };
  return {
    ...c,
    ancres: c.ancres.map((a, k) => {
      if (k !== i) return a;
      const d = sub(p, a.point);
      return { point: p, ...(a.entree ? { entree: add(a.entree, d) } : {}), ...(a.sortie ? { sortie: add(a.sortie, d) } : {}) };
    }),
  };
}

/**
 * Déplace la poignée `cote` de l'ancre `i` en `p` (Bézier). Point lisse (deux poignées) : l'autre reste alignée et garde
 * sa longueur (décision 1 du point 81).
 */
export function deplacerPoignee(c: ControleCourbe, i: number, cote: "entree" | "sortie", p: Vec3): ControleCourbe {
  if (c.type !== "bezier") return c;
  return {
    ...c,
    ancres: c.ancres.map((a, k) => {
      if (k !== i) return a;
      const autre = cote === "entree" ? "sortie" : "entree";
      const o = a[autre];
      const u = sub(p, a.point);
      const r: { point: Vec3; entree?: Vec3; sortie?: Vec3 } = { point: a.point, [cote]: p };
      if (o) r[autre] = len(u) > EPS ? sub(a.point, scale(normalize(u), dist(o, a.point))) : o;
      return r;
    }),
  };
}

/** Point de la travée `i` (du point i au suivant) au paramètre t ∈ [0 ; 1]. */
export function pointSurTravee(c: ControleCourbe, i: number, t: number): Vec3 {
  const f = travees(c)[i];
  if (!f) throw new RangeError("Travée introuvable.");
  return f(t);
}

/** Point de la courbe le plus proche de `p` : travée, paramètre, point et distance (échantillonnage fin). */
export function plusProcheSurCourbe(c: ControleCourbe, p: Vec3): { readonly travee: number; readonly t: number; readonly point: Vec3; readonly distance: number } | null {
  let best: { travee: number; t: number; point: Vec3; distance: number } | null = null;
  travees(c).forEach((f, i) => {
    for (let k = 0; k <= FIN; k++) {
      const q = f(k / FIN);
      const d = dist(p, q);
      if (!best || d < best.distance) best = { travee: i, t: k / FIN, point: q, distance: d };
    }
  });
  if (!best) return null;
  // Affinage autour du meilleur pas (recherche ternaire sur la fenêtre voisine).
  const b = best as { travee: number; t: number; point: Vec3; distance: number };
  const f = travees(c)[b.travee]!;
  let lo = Math.max(0, b.t - 1 / FIN);
  let hi = Math.min(1, b.t + 1 / FIN);
  for (let k = 0; k < 40; k++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (dist(p, f(m1)) <= dist(p, f(m2))) hi = m2;
    else lo = m1;
  }
  const t = (lo + hi) / 2;
  const q = f(t);
  if (dist(p, q) < b.distance) Object.assign(b, { t, point: q, distance: dist(p, q) });
  return b;
}

/**
 * Ajoute un point sur la travée `i` au paramètre `t`. Bézier : partage de de Casteljau, la forme ne change pas (les
 * poignées voisines sont raccourcies, le nouveau point est lisse). Par points : le point de la courbe est inséré (la
 * courbe passe toujours par lui ; ses voisines bougent à peine).
 */
export function ajouterPoint(c: ControleCourbe, i: number, t: number): ControleCourbe {
  const n = nombrePoints(c);
  if (i < 0 || i >= nombreTravees(c)) throw new RangeError("Travée introuvable.");
  const j = (i + 1) % n;
  if (c.type === "points") {
    const q = pointSurTravee(c, i, t);
    const points = [...c.points.slice(0, i + 1), q, ...c.points.slice(i + 1)];
    return { ...c, points };
  }
  const A = c.ancres[i]!;
  const B = c.ancres[j]!;
  const p0 = A.point, p1 = A.sortie ?? A.point, p2 = B.entree ?? B.point, p3 = B.point;
  const m = (a: Vec3, b: Vec3) => add(a, scale(sub(b, a), t));
  const a1 = m(p0, p1), a2 = m(p1, p2), a3 = m(p2, p3);
  const b1 = m(a1, a2), b2 = m(a2, a3);
  const q = m(b1, b2);
  const nA: AncreBezier = { point: A.point, ...(A.entree ? { entree: A.entree } : {}), ...(A.sortie ? { sortie: a1 } : {}) };
  const nB: AncreBezier = { point: B.point, ...(B.entree ? { entree: a3 } : {}), ...(B.sortie ? { sortie: B.sortie } : {}) };
  const nouveau: AncreBezier = { point: q, entree: b1, sortie: b2 };
  const ancres = c.ancres.map((x, k) => (k === i ? nA : k === j ? nB : x));
  return { ...c, ancres: [...ancres.slice(0, i + 1), nouveau, ...ancres.slice(i + 1)] };
}

/** Retire le point `i` ; la courbe se recalcule entre ses voisins. Refus si elle tomberait sous son minimum. */
export function retirerPoint(c: ControleCourbe, i: number): ControleCourbe {
  if (nombrePoints(c) - 1 < (c.fermee ? 3 : 2)) throw new RangeError(MSG_POINTS_MINIMUM);
  if (c.type === "points") return { ...c, points: c.points.filter((_, k) => k !== i) };
  return { ...c, ancres: c.ancres.filter((_, k) => k !== i) };
}

/**
 * Bascule angle ↔ lisse (Bézier, décision 2 du point 81 : double-clic). Lisse → angle : les poignées disparaissent.
 * Angle → lisse : poignées dans l'axe des voisins, longues d'un tiers de la distance à chacun.
 */
export function basculerPoint(c: ControleCourbe, i: number): ControleCourbe {
  if (c.type !== "bezier") throw new RangeError(MSG_BASCULE_POINTS);
  const n = c.ancres.length;
  const a = c.ancres[i]!;
  if (a.entree || a.sortie) return { ...c, ancres: c.ancres.map((x, k) => (k === i ? { point: x.point } : x)) };
  const prec = c.fermee || i > 0 ? c.ancres[(i - 1 + n) % n]!.point : null;
  const suiv = c.fermee || i < n - 1 ? c.ancres[(i + 1) % n]!.point : null;
  const axe = normalize(sub(suiv ?? a.point, prec ?? a.point));
  if (len(axe) < EPS) return c;
  const ancre: { point: Vec3; entree?: Vec3; sortie?: Vec3 } = { point: a.point };
  if (prec) ancre.entree = sub(a.point, scale(axe, dist(a.point, prec) / 3));
  if (suiv) ancre.sortie = add(a.point, scale(axe, dist(a.point, suiv) / 3));
  return { ...c, ancres: c.ancres.map((x, k) => (k === i ? ancre : x)) };
}
