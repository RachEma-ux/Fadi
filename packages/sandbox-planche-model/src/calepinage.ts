/**
 * Calepinage d'un revêtement sur une face plane (famille F12, lot 4, mission M5 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot4a-*.png` à `f12-lot4e-*.png`). Pur : ni React, ni DOM.
 *
 * Un motif (droit, décalé, à l'anglaise, chevron, point de Hongrie, hexagone) est posé dans le repère de la face à partir
 * d'un point de départ et d'un angle ; chaque élément est découpé exactement au contour de la face (trous compris).
 * Un élément est **entier** si sa découpe est l'élément lui-même, **coupé** sinon. Le résultat est un groupe d'éléments
 * posé dans le contexte de la face, qui garde ses réglages (« Modifier le calepinage ») ; la face d'origine reste intacte.
 *
 * Géométrie seulement. Aucune dimension n'est proposée : longueur, largeur, joint, décalage, angle du motif et épaisseur
 * sont toujours saisis. Le plafond d'éléments est une borne d'interface (fluidité sur téléphone), pas une règle de métier.
 */
import { contexte, grouperVide, modifierDefinition, positionsFace, remplacerContenuDefinition, type Contexte, type Face, type Id, type Modele, type Occurrence, type OptionsContexte } from "./geometrie-libre.js";
import { add, cross, dot, len, normalize, scale, sub, TOL, tourner, type Vec3 } from "./vecteur.js";

export const MOTIFS_CALEPINAGE = ["droit", "decale", "anglaise", "chevron", "hongrie", "hexagone"] as const;
export type MotifCalepinage = (typeof MOTIFS_CALEPINAGE)[number];
export const REPARTITIONS_CALEPINAGE = ["une", "alternance", "hasard"] as const;
export type RepartitionCalepinage = (typeof REPARTITIONS_CALEPINAGE)[number];
/** Borne d'interface : au-delà, le calcul est refusé avant d'être fait (annoncé dans la barre). */
export const PLAFOND_CALEPINAGE = 5000;
/** Emplacements du motif examinés au plus pour une face (boîte de la face dans le repère du motif). */
export const CANDIDATS_CALEPINAGE = 50000;

export interface ReglagesCalepinage {
  readonly motif: MotifCalepinage;
  /** Longueur de l'élément (m) ; pour l'hexagone, le côté. */
  readonly longueur: number;
  /** Largeur de l'élément (m) ; ignorée pour l'hexagone. */
  readonly largeur: number;
  /** Largeur du joint (m), 0 admis. */
  readonly joint: number;
  /** Décalé : décalage d'une rangée sur la suivante, fraction de l'élément dans ]0, 1[. */
  readonly decalage?: number;
  /** Point de Hongrie : angle des lames sur l'axe du motif (degrés, ]0, 90[). */
  readonly angleMotif?: number;
  /** Angle du motif sur la première arête de la face (degrés). */
  readonly angle: number;
  /** Point de départ, dans le repère du contexte de la face ; absent = premier sommet de son contour. */
  readonly depart?: Vec3;
  /** Matières posées sur les éléments (identifiants) ; vide = éléments sans matière. */
  readonly matieres: readonly Id[];
  readonly repartition: RepartitionCalepinage;
  /** Graine du hasard reproductible (entier positif). */
  readonly graine: number;
  /** Parts de chaque matière (même ordre que `matieres`) pour le hasard ; absentes = parts égales. */
  readonly proportions?: readonly number[];
  /** Épaisseur des éléments (m) ; absente = éléments plats posés sur la face. */
  readonly epaisseur?: number;
}

export type ErreurCalepinage = "face" | "longueur" | "largeur" | "joint" | "decalage" | "angle-motif" | "angle" | "matiere" | "proportions" | "epaisseur" | "graine" | "plafond" | "etendue" | "vide";

export interface DecompteCalepinage {
  readonly entiers: number;
  readonly coupes: number;
  /** Par matière (clé « » = sans matière). */
  readonly parMatiere: Readonly<Record<string, { readonly entiers: number; readonly coupes: number }>>;
  /** Surfaces (m²) : posée (somme des éléments découpés), face, joints (face − posée). */
  readonly surfacePosee: number;
  readonly surfaceFace: number;
  readonly surfaceJoints: number;
}

/** Réglages et décompte gardés sur la définition du groupe posé. */
export interface MetadonneesCalepinage {
  /** Face calepinée (même contexte que le groupe). */
  readonly face: Id;
  readonly reglages: ReglagesCalepinage;
  readonly decompte: DecompteCalepinage;
}

type P2 = readonly [number, number];

interface Repere {
  readonly origine: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
  readonly n: Vec3;
}

export interface ElementPose {
  /** Boucles 3D (la première extérieure, sens direct autour de la normale ; les suivantes, trous). */
  readonly boucles: readonly (readonly Vec3[])[];
  readonly materiau: Id | null;
  readonly entier: boolean;
}

export type CalculCalepinage = { readonly ok: true; readonly elements: readonly ElementPose[]; readonly decompte: DecompteCalepinage; readonly normale: Vec3; readonly depart: Vec3; readonly axe: Vec3 } | { readonly ok: false; readonly erreur: ErreurCalepinage; readonly estimation?: number };

// --- Contrôle des réglages ------------------------------------------------------------------------------------------

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Premier réglage non valable, ou `null`. `matieres` : identifiants connus du modèle. */
export function controlerReglages(r: ReglagesCalepinage, matieres: ReadonlySet<Id>): ErreurCalepinage | null {
  if (!fini(r.longueur) || r.longueur <= 0) return "longueur";
  if (r.motif !== "hexagone" && (!fini(r.largeur) || r.largeur <= 0)) return "largeur";
  if (r.motif === "chevron" && r.largeur >= r.longueur) return "largeur";
  const plusPetit = r.motif === "hexagone" ? r.longueur : Math.min(r.longueur, r.largeur);
  if (!fini(r.joint) || r.joint < 0 || r.joint >= plusPetit) return "joint";
  if (r.motif === "decale" && (!fini(r.decalage) || r.decalage <= 0 || r.decalage >= 1)) return "decalage";
  if (r.motif === "hongrie" && (!fini(r.angleMotif) || r.angleMotif <= 0 || r.angleMotif >= 90)) return "angle-motif";
  if (!fini(r.angle)) return "angle";
  if (!Number.isInteger(r.graine) || r.graine < 0) return "graine";
  if (r.matieres.some((x) => !matieres.has(x))) return "matiere";
  if (r.repartition !== "une" && r.matieres.length < 2) return "matiere";
  if (r.proportions !== undefined && (r.proportions.length !== r.matieres.length || r.proportions.some((p) => !fini(p) || p < 0) || r.proportions.reduce((s, p) => s + p, 0) <= 0)) return "proportions";
  if (r.epaisseur !== undefined && (!fini(r.epaisseur) || r.epaisseur <= 0)) return "epaisseur";
  return null;
}

// --- Hasard reproductible -------------------------------------------------------------------------------------------

/** Nombre dans [0, 1[ tiré de (graine, a, b) : même entrée, même sortie (mulberry32 sur un mélange des trois). */
export function tirage(graine: number, a: number, b: number): number {
  let h = (graine ^ Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  let t = (h + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// --- Motifs ---------------------------------------------------------------------------------------------------------

interface Element2 {
  readonly pts: readonly P2[];
  /** Position dans le motif (répartition des matières). */
  readonly i: number;
  readonly k: number;
}

const rot = ([x, y]: P2, a: number): P2 => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** Nombre approché d'éléments pour une surface (refus avant le calcul). */
function aireCellule(r: ReglagesCalepinage): number {
  const j = r.joint;
  if (r.motif === "hexagone") return ((Math.sqrt(3) * r.longueur + j) ** 2 * Math.sqrt(3)) / 2;
  if (r.motif === "hongrie") {
    const a = (r.angleMotif! * Math.PI) / 180;
    return (r.longueur * Math.cos(a) + j) * ((r.largeur + j) / Math.cos(a));
  }
  return (r.longueur + j) * (r.largeur + j);
}

/** Éléments du motif qui couvrent la boîte [x0, x1] × [y0, y1] (repère du motif, départ à l'origine). */
function elementsMotif(r: ReglagesCalepinage, x0: number, y0: number, x1: number, y1: number): Element2[] {
  const L = r.longueur, l = r.largeur, j = r.joint;
  const out: Element2[] = [];
  const rect = (x: number, y: number, w: number, h: number): P2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  if (r.motif === "droit" || r.motif === "decale" || r.motif === "anglaise") {
    const P = L + j, Q = l + j;
    for (let k = Math.floor(y0 / Q) - 1; k * Q <= y1; k++) {
      const dec = r.motif === "droit" ? 0 : r.motif === "decale" ? (((k * r.decalage!) % 1) + 1) % 1 : tirage(r.graine, 7919, k);
      const off = dec * P;
      for (let i = Math.floor((x0 - off) / P) - 1; i * P + off <= x1; i++) out.push({ pts: rect(i * P + off, k * Q, L, l), i, k });
    }
    return out;
  }
  if (r.motif === "hexagone") {
    const c = L, w = Math.sqrt(3) * c + j;
    const dy = (w * Math.sqrt(3)) / 2;
    for (let k = Math.floor(y0 / dy) - 1; k * dy <= y1 + dy; k++) {
      const off = (((k % 2) + 2) % 2) * (w / 2);
      for (let i = Math.floor((x0 - off) / w) - 1; i * w + off <= x1 + w; i++) {
        const cx = i * w + off, cy = k * dy;
        const pts: P2[] = [];
        for (let n = 0; n < 6; n++) {
          const a = (Math.PI / 3) * n + Math.PI / 6;
          pts.push([cx + c * Math.cos(a), cy + c * Math.sin(a)]);
        }
        out.push({ pts, i, k });
      }
    }
    return out;
  }
  if (r.motif === "hongrie") {
    const al = (r.angleMotif! * Math.PI) / 180;
    const a = L * Math.cos(al), h = L * Math.sin(al), t = l / Math.cos(al), jv = j / Math.cos(al);
    const P = a + j, Q = t + jv;
    for (let c = Math.floor(x0 / P) - 1; c * P <= x1; c++) {
      const x = c * P;
      const monte = ((c % 2) + 2) % 2 === 0;
      for (let n = Math.floor((y0 - h - t) / Q) - 1; n * Q <= y1 + h; n++) {
        const y = n * Q;
        const pts: P2[] = monte ? [[x, y], [x + a, y + h], [x + a, y + h + t], [x, y + t]] : [[x, y + h], [x + a, y], [x + a, y + t], [x, y + h + t]];
        out.push({ pts, i: c, k: n });
      }
    }
    return out;
  }
  // Chevron (bâtons rompus) : lames à angle droit ; motif décrit dans un repère tourné de 45°, puis ramené.
  const s = l + j;
  const A: P2 = [s, s], B: P2 = [L + j, -(L + j)];
  const q = Math.PI / 4;
  const coins = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => rot(p as unknown as P2, -q));
  const det = A[0] * B[1] - A[1] * B[0];
  const km = coins.map(([px, py]) => [(px * B[1] - py * B[0]) / det, (A[0] * py - A[1] * px) / det] as const);
  const kMin = Math.floor(Math.min(...km.map((x) => x[0]))) - 2, kMax = Math.ceil(Math.max(...km.map((x) => x[0]))) + 2;
  const mMin = Math.floor(Math.min(...km.map((x) => x[1]))) - 2, mMax = Math.ceil(Math.max(...km.map((x) => x[1]))) + 2;
  for (let k = kMin; k <= kMax; k++)
    for (let m = mMin; m <= mMax; m++) {
      const ox = k * A[0] + m * B[0], oy = k * A[1] + m * B[1];
      out.push({ pts: rect(ox, oy, L, l).map((p) => rot(p, q)), i: 2 * k, k: m });
      out.push({ pts: rect(ox + L + j, oy + l - L, l, L).map((p) => rot(p, q)), i: 2 * k + 1, k: m });
    }
  return out;
}

// --- Découpe d'un élément convexe par la face (contour et trous) -------------------------------------------------------

const aire2 = (p: readonly P2[]): number => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};

function dansAnneaux(anneaux: readonly (readonly P2[])[], [x, y]: P2): boolean {
  let c = false;
  for (const b of anneaux)
    for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
      const [xi, yi] = b[i]!, [xj, yj] = b[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
  return c;
}

/** Dedans strict d'un polygone convexe direct (au-delà de `eps`). */
const dansConvexe = (e: readonly P2[], [x, y]: P2, eps: number): boolean =>
  e.every((a, i) => {
    const b = e[(i + 1) % e.length]!;
    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > eps * Math.hypot(b[0] - a[0], b[1] - a[1]);
  });

/** Partie d'un segment dans un polygone convexe direct (Cyrus-Beck), en paramètres, ou `null`. */
function dansConvexeSegment(e: readonly P2[], p: P2, q: P2): [number, number] | null {
  let t0 = 0, t1 = 1;
  const d: P2 = [q[0] - p[0], q[1] - p[1]];
  for (let i = 0; i < e.length; i++) {
    const a = e[i]!, b = e[(i + 1) % e.length]!;
    const nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const num = nx * (p[0] - a[0]) + ny * (p[1] - a[1]);
    const den = nx * d[0] + ny * d[1];
    if (Math.abs(den) < 1e-15) {
      if (num < 0) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

/** Paramètre sur [p, q] du croisement avec [a, b] (bouts compris, colinéaires : bouts de recouvrement). */
function croisements(p: P2, q: P2, a: P2, b: P2): number[] {
  const r: P2 = [q[0] - p[0], q[1] - p[1]], s: P2 = [b[0] - a[0], b[1] - a[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  const qp: P2 = [a[0] - p[0], a[1] - p[1]];
  const rr = r[0] * r[0] + r[1] * r[1];
  if (Math.abs(den) <= 1e-12 * Math.sqrt(rr * (s[0] * s[0] + s[1] * s[1]))) {
    // Parallèles : colinéaires si a est sur la droite (p, q).
    if (Math.abs(qp[0] * r[1] - qp[1] * r[0]) > 1e-12 * rr) return [];
    return [(qp[0] * r[0] + qp[1] * r[1]) / rr, ((b[0] - p[0]) * r[0] + (b[1] - p[1]) * r[1]) / rr].filter((t) => t > 0 && t < 1);
  }
  const t = (qp[0] * s[1] - qp[1] * s[0]) / den;
  const u = (qp[0] * r[1] - qp[1] * r[0]) / den;
  return t >= -1e-12 && t <= 1 + 1e-12 && u >= -1e-12 && u <= 1 + 1e-12 ? [t] : [];
}

interface Decoupe {
  /** Boucles : extérieures dans le sens direct, trous dans le sens indirect, chaque trou après son extérieure. */
  readonly boucles: readonly (readonly (readonly P2[])[])[];
  readonly aire: number;
}

/**
 * Découpe exacte d'un élément convexe `e` (sens direct) par la région (anneaux : contour direct, trous indirects) : le bord
 * du résultat est fait des morceaux du bord de la région dans l'élément et des morceaux du bord de l'élément dans la
 * région ; un morceau est gardé quand la région découpée est à sa gauche et pas à sa droite.
 */
function decouper(e: readonly P2[], anneaux: readonly (readonly P2[])[], echelle: number): Decoupe | null {
  const eps = 1e-9 * echelle;
  const dedans = (p: P2) => dansConvexe(e, p, 0) && dansAnneaux(anneaux, p);
  const morceaux: [P2, P2][] = [];
  const garder = (p: P2, q: P2) => {
    const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy);
    if (d <= eps) return;
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, k = (1e-6 * echelle) / d;
    if (dedans([mx - dy * k, my + dx * k]) && !dedans([mx + dy * k, my - dx * k])) morceaux.push([p, q]);
  };
  for (const b of anneaux)
    for (let i = 0; i < b.length; i++) {
      const p = b[i]!, q = b[(i + 1) % b.length]!;
      const t = dansConvexeSegment(e, p, q);
      if (!t) continue;
      const at = (x: number): P2 => [p[0] + (q[0] - p[0]) * x, p[1] + (q[1] - p[1]) * x];
      garder(at(t[0]), at(t[1]));
    }
  for (let i = 0; i < e.length; i++) {
    const p = e[i]!, q = e[(i + 1) % e.length]!;
    const ts = [0, 1];
    for (const b of anneaux) for (let k = 0; k < b.length; k++) ts.push(...croisements(p, q, b[k]!, b[(k + 1) % b.length]!));
    ts.sort((a, b) => a - b);
    const at = (x: number): P2 => [p[0] + (q[0] - p[0]) * x, p[1] + (q[1] - p[1]) * x];
    for (let k = 0; k + 1 < ts.length; k++) if (ts[k + 1]! - ts[k]! > 1e-12) garder(at(ts[k]!), at(ts[k + 1]!));
  }
  if (!morceaux.length) return { boucles: [], aire: 0 };
  // Sommets fusionnés à `tol` près, puis chaînage des morceaux en boucles.
  const tol = 1e-7 * echelle;
  const sommets: P2[] = [];
  const indice = (p: P2): number => {
    const i = sommets.findIndex((s) => Math.abs(s[0] - p[0]) <= tol && Math.abs(s[1] - p[1]) <= tol);
    if (i >= 0) return i;
    sommets.push(p);
    return sommets.length - 1;
  };
  const vus = new Set<string>();
  const sortants = new Map<number, number[]>();
  for (const [p, q] of morceaux) {
    const a = indice(p), b = indice(q);
    if (a === b || vus.has(`${a},${b}`)) continue;
    vus.add(`${a},${b}`);
    const l = sortants.get(a);
    if (l) l.push(b);
    else sortants.set(a, [b]);
  }
  const boucles: P2[][] = [];
  for (const [depart, l] of sortants) {
    while (l.length) {
      const boucle = [depart];
      let courant = l.shift()!;
      let garde = 0;
      while (courant !== depart) {
        if (++garde > 100000) return null;
        boucle.push(courant);
        const suite = sortants.get(courant);
        if (!suite || !suite.length) return null;
        courant = suite.shift()!;
      }
      boucles.push(simplifier(boucle.map((i) => sommets[i]!), eps));
    }
  }
  const valides = boucles.filter((b) => b.length >= 3 && Math.abs(aire2(b)) > eps * eps);
  const ext = valides.filter((b) => aire2(b) > 0);
  const trous = valides.filter((b) => aire2(b) < 0);
  const groupes = ext.map((b) => [b] as P2[][]);
  for (const t of trous) {
    const g = groupes.find((x) => dansAnneaux([x[0]!], t[0]!));
    if (!g) return null;
    g.push(t);
  }
  return { boucles: groupes, aire: valides.reduce((s, b) => s + aire2(b), 0) };
}

/** Retire les sommets alignés (et les doublons) d'une boucle. */
function simplifier(b: readonly P2[], eps: number): P2[] {
  let pts = [...b];
  let change = true;
  while (change && pts.length > 3) {
    change = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length]!, p = pts[i]!, c = pts[(i + 1) % pts.length]!;
      const cr = (p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(cr) <= eps * Math.hypot(c[0] - a[0], c[1] - a[1]) || Math.hypot(p[0] - a[0], p[1] - a[1]) <= eps) {
        pts.splice(i, 1);
        change = true;
        break;
      }
    }
  }
  return pts;
}

// --- Calcul ---------------------------------------------------------------------------------------------------------

/** Repère de la face : origine au départ, `u` sur la première arête du contour tournée de l'angle, `v` = n × u. */
function repereFace(ext: readonly Vec3[], n: Vec3, r: ReglagesCalepinage): Repere {
  const origine = r.depart ?? ext[0]!;
  const u0 = normalize(sub(ext[1]!, ext[0]!));
  const u = normalize(tourner(u0, { x: 0, y: 0, z: 0 }, n, (r.angle * Math.PI) / 180));
  return { origine, u, v: normalize(cross(n, u)), n };
}

/** Face calepinée : face du contexte `o.dans`, ou `null`. */
function faceDe(m: Modele, face: Id, o: OptionsContexte): { readonly f: Face; readonly ext: Vec3[]; readonly trous: Vec3[][] } | null {
  let c: Contexte;
  try {
    c = contexte(m, o.dans);
  } catch {
    return null;
  }
  const f = c.faces[face];
  if (!f) return null;
  const { exterieur, trous } = positionsFace(c, f);
  return exterieur.length >= 3 ? { f, ext: exterieur, trous } : null;
}

/**
 * Calcule le calepinage (sans toucher au modèle) : éléments découpés en 3D, entiers ou coupés, matière de chacun et
 * décompte. Refus motivés : face inconnue, réglage non valable, plafond dépassé (`estimation` donnée), aucun élément.
 */
export function calculerCalepinage(m: Modele, face: Id, r: ReglagesCalepinage, o: OptionsContexte = {}): CalculCalepinage {
  const fd = faceDe(m, face, o);
  if (!fd) return { ok: false, erreur: "face" };
  const e = controlerReglages(r, new Set(Object.keys(m.annotations?.materiaux ?? {})));
  if (e) return { ok: false, erreur: e };
  const n = normalize(fd.f.normale);
  const R = repereFace(fd.ext, n, r);
  const loc = (p: Vec3): P2 => [dot(sub(p, R.origine), R.u), dot(sub(p, R.origine), R.v)];
  const orienter = (b: P2[], direct: boolean) => (aire2(b) > 0 === direct ? b : [...b].reverse());
  const anneaux = [orienter(fd.ext.map(loc), true), ...fd.trous.map((t) => orienter(t.map(loc), false))];
  const surfaceFace = anneaux.reduce((s, b) => s + aire2(b), 0);
  if (!(surfaceFace > 0)) return { ok: false, erreur: "face" };
  const estimation = Math.ceil(surfaceFace / aireCellule(r));
  if (estimation > PLAFOND_CALEPINAGE) return { ok: false, erreur: "plafond", estimation };
  const xs = anneaux[0]!.map((p) => p[0]), ys = anneaux[0]!.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Emplacements examinés : la boîte de la face dans le repère du motif (marge d'un motif), bornée avant de les créer.
  // Une face étirée et tournée peut avoir peu d'éléments mais une boîte immense.
  const marge = 2 * (r.longueur + r.largeur + r.joint);
  const candidats = Math.ceil(((x1 - x0 + marge) * (y1 - y0 + marge)) / aireCellule(r));
  if (!(candidats <= CANDIDATS_CALEPINAGE)) return { ok: false, erreur: "etendue", estimation };
  const echelle = Math.max(x1 - x0, y1 - y0, r.longueur);
  const bordures = anneaux.flatMap((b) => b.map((p, i) => [p, b[(i + 1) % b.length]!] as const));
  const P3 = ([x, y]: P2): Vec3 => add(R.origine, add(scale(R.u, x), scale(R.v, y)));
  const poids = r.proportions ?? r.matieres.map(() => 1);
  const totalPoids = poids.reduce((s, p) => s + p, 0);
  const matiereDe = (x: Element2): Id | null => {
    if (!r.matieres.length) return null;
    if (r.repartition === "une") return r.matieres[0]!;
    if (r.repartition === "alternance") return r.matieres[(((x.i + x.k) % r.matieres.length) + r.matieres.length) % r.matieres.length]!;
    let t = tirage(r.graine, x.i, x.k) * totalPoids;
    for (let i = 0; i < poids.length; i++) if ((t -= poids[i]!) < 0) return r.matieres[i]!;
    return r.matieres[r.matieres.length - 1]!;
  };
  const elements: ElementPose[] = [];
  const parMatiere: Record<string, { entiers: number; coupes: number }> = {};
  let entiers = 0, coupes = 0, surfacePosee = 0;
  for (const x of elementsMotif(r, x0, y0, x1, y1)) {
    const ex = x.pts.map((p) => p[0]), ey = x.pts.map((p) => p[1]);
    const [bx0, bx1, by0, by1] = [Math.min(...ex), Math.max(...ex), Math.min(...ey), Math.max(...ey)];
    if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) continue;
    const aireE = aire2(x.pts);
    const touche = bordures.some(([a, b]) => Math.max(a[0], b[0]) >= bx0 && Math.min(a[0], b[0]) <= bx1 && Math.max(a[1], b[1]) >= by0 && Math.min(a[1], b[1]) <= by1);
    let boucles: readonly (readonly (readonly P2[])[])[];
    let entier: boolean;
    let aire: number;
    if (!touche) {
      const cx = ex.reduce((s, v) => s + v, 0) / ex.length, cy = ey.reduce((s, v) => s + v, 0) / ey.length;
      if (!dansAnneaux(anneaux, [cx, cy])) continue;
      boucles = [[x.pts]];
      entier = true;
      aire = aireE;
    } else {
      const d = decouper(x.pts, anneaux, echelle);
      if (!d || d.aire <= 1e-6 * aireE) continue;
      boucles = d.boucles;
      aire = d.aire;
      entier = d.boucles.length === 1 && d.boucles[0]!.length === 1 && Math.abs(d.aire - aireE) <= 1e-7 * aireE;
      if (entier) boucles = [[x.pts]];
    }
    // Plafond tenu sur le résultat réel aussi (l'estimation par la surface n'est qu'approchée).
    if (entiers + coupes >= PLAFOND_CALEPINAGE) return { ok: false, erreur: "plafond", estimation: Math.max(estimation, PLAFOND_CALEPINAGE + 1) };
    const mat = matiereDe(x);
    const k = mat ?? "";
    const pm = Object.hasOwn(parMatiere, k) ? parMatiere[k]! : (parMatiere[k] = { entiers: 0, coupes: 0 });
    if (entier) (entiers++, pm.entiers++);
    else (coupes++, pm.coupes++);
    surfacePosee += aire;
    for (const g of boucles) elements.push({ boucles: g.map((b) => b.map(P3)), materiau: mat, entier });
  }
  if (!elements.length) return { ok: false, erreur: "vide" };
  return {
    ok: true,
    elements,
    decompte: { entiers, coupes, parMatiere, surfacePosee, surfaceFace, surfaceJoints: Math.max(0, surfaceFace - surfacePosee) },
    normale: n,
    depart: R.origine,
    axe: R.u,
  };
}

// --- Contenu du groupe ----------------------------------------------------------------------------------------------

/**
 * Contenu du groupe : sommets fusionnés à TOL, arêtes partagées, faces (une par morceau), jonctions en T découpées. Avec
 * une épaisseur, chaque morceau devient un prisme (dessous, dessus, côtés) ; un côté partagé par deux éléments jointifs
 * (joint nul) est intérieur et retiré.
 */
export function contenuCalepinage(elements: readonly ElementPose[], normale: Vec3, epaisseur?: number): Contexte {
  let compteur = 1;
  const sommets: Record<Id, { id: Id; position: Vec3 }> = {};
  const grille = new Map<string, Id[]>();
  const pas = TOL * 4;
  const cleG = (p: Vec3, dx = 0, dy = 0, dz = 0) => `${Math.floor(p.x / pas) + dx},${Math.floor(p.y / pas) + dy},${Math.floor(p.z / pas) + dz}`;
  const sommet = (p: Vec3): Id => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const id of grille.get(cleG(p, dx, dy, dz)) ?? []) if (len(sub(sommets[id]!.position, p)) <= TOL) return id;
    const id = `s${compteur++}`;
    sommets[id] = { id, position: p };
    const k = cleG(p);
    grille.set(k, [...(grille.get(k) ?? []), id]);
    return id;
  };
  const faces: { boucles: Id[][]; materiau: Id | null }[] = [];
  for (const el of elements) {
    const boucles = el.boucles.map((b) => {
      const ids: Id[] = [];
      for (const p of b) {
        const id = sommet(p);
        if (ids[ids.length - 1] !== id) ids.push(id);
      }
      if (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
      return ids;
    });
    if (boucles[0]!.length >= 3) faces.push({ boucles: boucles.filter((b) => b.length >= 3), materiau: el.materiau });
  }
  // Jonctions en T (joint nul) : un sommet posé sur une arête d'une autre face est inséré dans la boucle de cette arête.
  const tous = Object.values(sommets);
  const cell = Math.max(...elements.flatMap((e) => e.boucles[0]!.map((p, i, b) => len(sub(b[(i + 1) % b.length]!, p)))), TOL) || 1;
  const grosse = new Map<string, Id[]>();
  const cleGros = (p: Vec3) => `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)},${Math.floor(p.z / cell)}`;
  for (const s of tous) {
    const k = cleGros(s.position);
    grosse.set(k, [...(grosse.get(k) ?? []), s.id]);
  }
  const surArete = (a: Vec3, b: Vec3): Id[] => {
    const ab = sub(b, a), l2 = dot(ab, ab);
    const trouves: { id: Id; t: number }[] = [];
    const vus = new Set<string>();
    for (const p of [a, b, scale(add(a, b), 0.5)]) {
      const [ix, iy, iz] = cleGros(p).split(",").map(Number) as [number, number, number];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const k = `${ix + dx},${iy + dy},${iz + dz}`;
            if (vus.has(k)) continue;
            vus.add(k);
            for (const id of grosse.get(k) ?? []) {
              const q = sommets[id]!.position;
              const t = dot(sub(q, a), ab) / l2;
              if (t <= 1e-9 || t >= 1 - 1e-9) continue;
              if (len(sub(q, add(a, scale(ab, t)))) <= TOL) trouves.push({ id, t });
            }
          }
    }
    return trouves.sort((x, y) => x.t - y.t).map((x) => x.id);
  };
  for (const f of faces)
    f.boucles = f.boucles.map((b) => b.flatMap((id, i) => [id, ...surArete(sommets[id]!.position, sommets[b[(i + 1) % b.length]!]!.position)]));
  let finales: { boucles: Id[][]; materiau: Id | null; normale: Vec3 }[] = faces.map((f) => ({ ...f, normale }));
  if (epaisseur !== undefined) {
    const haut = new Map<Id, Id>();
    const dessus = (id: Id): Id => {
      let h = haut.get(id);
      if (!h) {
        h = `s${compteur++}`;
        sommets[h] = { id: h, position: add(sommets[id]!.position, scale(normale, epaisseur)) };
        haut.set(id, h);
      }
      return h;
    };
    const bas = scale(normale, -1);
    const cotes = new Map<string, { boucles: Id[][]; materiau: Id | null; normale: Vec3 } | null>();
    finales = [];
    for (const f of faces) {
      finales.push({ boucles: f.boucles.map((b) => [...b].reverse()), materiau: f.materiau, normale: bas });
      finales.push({ boucles: f.boucles.map((b) => b.map(dessus)), materiau: f.materiau, normale });
      for (const b of f.boucles)
        b.forEach((a, i) => {
          const c = b[(i + 1) % b.length]!;
          const k = a < c ? `${a}|${c}` : `${c}|${a}`;
          if (cotes.has(k)) return void cotes.set(k, null);
          const pa = sommets[a]!.position, pc = sommets[c]!.position;
          cotes.set(k, { boucles: [[a, c, dessus(c), dessus(a)]], materiau: f.materiau, normale: normalize(cross(sub(pc, pa), normale)) });
        });
    }
    for (const x of cotes.values()) if (x) finales.push(x);
  }
  const aretes: Record<Id, { id: Id; a: Id; b: Id }> = {};
  const parPaire = new Map<string, Id>();
  const arete = (a: Id, b: Id) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (parPaire.has(k)) return;
    const id = `a${compteur++}`;
    parPaire.set(k, id);
    aretes[id] = { id, a, b };
  };
  const facesOut: Record<Id, Face> = {};
  for (const f of finales) {
    for (const b of f.boucles) b.forEach((id, i) => arete(id, b[(i + 1) % b.length]!));
    const id = `f${compteur++}`;
    facesOut[id] = { id, exterieur: f.boucles[0]!, trous: f.boucles.slice(1), normale: f.normale, ...(f.materiau ? { materiauRecto: f.materiau } : {}) };
  }
  return { sommets, aretes, faces: facesOut, courbes: {}, occurrences: {} };
}

// --- Pose et modification -------------------------------------------------------------------------------------------

export type ResultatCalepinage = { readonly ok: true; readonly modele: Modele; readonly occurrence: Id; readonly decompte: DecompteCalepinage } | { readonly ok: false; readonly erreur: ErreurCalepinage; readonly estimation?: number };

/** Nom du groupe : « Calepinage · <nom> ». */
export const nomCalepinage = (nomFace: string): string => `Calepinage · ${nomFace}`;

function poser(m: Modele, occurrence: Id, definition: Id, face: Id, r: ReglagesCalepinage, c: Extract<CalculCalepinage, { ok: true }>, o: OptionsContexte): Modele {
  const x = remplacerContenuDefinition(m, occurrence, contenuCalepinage(c.elements, c.normale, r.epaisseur), o).modele;
  const reglages: ReglagesCalepinage = { ...r, depart: c.depart };
  return modifierDefinition(x, definition, { calepinage: { face, reglages, decompte: c.decompte } }).modele;
}

/**
 * Calepine la face `face` du contexte `o.dans` : un groupe nommé `nom` (contexte de la face, sans transformation) reçoit
 * les éléments découpés, ses réglages et son décompte. La face d'origine n'est pas touchée. L'appelant en fait un pas.
 */
export function calepiner(m: Modele, face: Id, r: ReglagesCalepinage, nom: string, o: OptionsContexte = {}): ResultatCalepinage {
  const c = calculerCalepinage(m, face, r, o);
  if (!c.ok) return c;
  const g = grouperVide(m, { ...o, nom });
  return { ok: true, modele: poser(g.modele, g.occurrence, g.definition, face, r, c, o), occurrence: g.occurrence, decompte: c.decompte };
}

/** Réglages gardés d'un groupe de calepinage (occurrence du contexte `o.dans`), ou `null`. */
export function calepinageDe(m: Modele, occurrence: Id, o: OptionsContexte = {}): MetadonneesCalepinage | null {
  let c: Contexte;
  try {
    c = contexte(m, o.dans);
  } catch {
    return null;
  }
  const occ = c.occurrences[occurrence];
  return (occ && m.definitions[occ.definition]?.calepinage) ?? null;
}

/** « Modifier le calepinage » : recalcule sur la même face avec les nouveaux réglages et remplace le contenu du groupe. */
export function modifierCalepinage(m: Modele, occurrence: Id, r: ReglagesCalepinage, o: OptionsContexte = {}): ResultatCalepinage {
  const meta = calepinageDe(m, occurrence, o);
  if (!meta) return { ok: false, erreur: "face" };
  const c = calculerCalepinage(m, meta.face, r, o);
  if (!c.ok) return c;
  const def = contexte(m, o.dans).occurrences[occurrence]!.definition;
  return { ok: true, modele: poser(m, occurrence, def, meta.face, r, c, o), occurrence, decompte: c.decompte };
}

/**
 * Point de départ choisi d'un clic sur la face (repère du contexte `o.dans`) : intersection du rayon avec le plan de la
 * face, accrochée au sommet le plus proche puis au point le plus proche d'une arête, dans la tolérance (m) ; `null` si le
 * rayon ne rencontre pas la face.
 */
export function departSurFace(m: Modele, face: Id, origine: Vec3, direction: Vec3, tolerance: number, o: OptionsContexte = {}): Vec3 | null {
  const fd = faceDe(m, face, o);
  if (!fd) return null;
  const n = normalize(fd.f.normale);
  const den = dot(direction, n);
  if (Math.abs(den) < 1e-12) return null;
  const t = dot(sub(fd.ext[0]!, origine), n) / den;
  if (!(t >= 0)) return null;
  const p = add(origine, scale(direction, t));
  const boucles = [fd.ext, ...fd.trous];
  let meilleur: Vec3 | null = null;
  let d = tolerance;
  for (const b of boucles) for (const q of b) {
    const e = len(sub(q, p));
    if (e <= d) (d = e, meilleur = q);
  }
  if (meilleur) return meilleur;
  d = tolerance;
  for (const b of boucles)
    for (let i = 0; i < b.length; i++) {
      const a = b[i]!, ab = sub(b[(i + 1) % b.length]!, a);
      const l2 = dot(ab, ab);
      if (l2 <= 0) continue;
      const q = add(a, scale(ab, Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2))));
      const e = len(sub(q, p));
      if (e <= d) (d = e, meilleur = q);
    }
  if (meilleur) return meilleur;
  const u = normalize(sub(fd.ext[1]!, fd.ext[0]!)), v = cross(n, u);
  const loc = (q: Vec3): P2 => [dot(sub(q, fd.ext[0]!), u), dot(sub(q, fd.ext[0]!), v)];
  return dansAnneaux(boucles.map((b) => b.map(loc)), loc(p)) ? p : null;
}

/**
 * Faces couvertes par un calepinage plat visible du contexte `c` : la vue ne les dessine pas sous le revêtement.
 * `visible` dit si une occurrence est montrée (masquée, balise masquée, variante, étage, isolement…) : un groupe de
 * calepinage caché rend sa face d'origine.
 */
export function facesSousCalepinage(m: Modele, c: Contexte, visible: (oc: Occurrence) => boolean = (oc) => !oc.masquee): ReadonlySet<Id> {
  const s = new Set<Id>();
  for (const oc of Object.values(c.occurrences)) {
    if (!visible(oc)) continue;
    const meta = m.definitions[oc.definition]?.calepinage;
    if (meta && meta.reglages.epaisseur === undefined && c.faces[meta.face]) s.add(meta.face);
  }
  return s;
}

// --- Lecture et formats ---------------------------------------------------------------------------------------------

const estObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const estVec = (v: unknown): v is Vec3 => estObj(v) && fini(v["x"]) && fini(v["y"]) && fini(v["z"]);

/** Métadonnées de calepinage reçues (document, delta) bien formées. */
export function estMetadonneesCalepinage(v: unknown): v is MetadonneesCalepinage {
  if (!estObj(v) || typeof v["face"] !== "string" || !estObj(v["reglages"]) || !estObj(v["decompte"])) return false;
  const r = v["reglages"], d = v["decompte"];
  const nombres = (o: Record<string, unknown>, ks: readonly string[]) => ks.every((k) => fini(o[k]));
  return (
    (MOTIFS_CALEPINAGE as readonly unknown[]).includes(r["motif"]) &&
    (REPARTITIONS_CALEPINAGE as readonly unknown[]).includes(r["repartition"]) &&
    nombres(r, ["longueur", "largeur", "joint", "angle", "graine"]) &&
    ["decalage", "angleMotif", "epaisseur"].every((k) => r[k] === undefined || fini(r[k])) &&
    (r["depart"] === undefined || estVec(r["depart"])) &&
    Array.isArray(r["matieres"]) && r["matieres"].every((x) => typeof x === "string") &&
    (r["proportions"] === undefined || (Array.isArray(r["proportions"]) && r["proportions"].every(fini))) &&
    nombres(d, ["entiers", "coupes", "surfacePosee", "surfaceFace", "surfaceJoints"]) &&
    estObj(d["parMatiere"]) && Object.values(d["parMatiere"]).every((x) => estObj(x) && fini(x["entiers"]) && fini(x["coupes"]))
  );
}

const champ = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const nombre = (x: number, d: number) => x.toFixed(d).replace(".", ",");

/**
 * Texte CSV du décompte (séparateur « ; », virgule décimale, longueurs en m, surfaces en m²) : une ligne par matière puis
 * le total. Il porte motif, dimensions, joint, angle, entiers, coupés et surfaces ; il ne porte pas la géométrie.
 */
export function csvDecompteCalepinage(meta: MetadonneesCalepinage, nomMatiere: (id: Id) => string): string {
  const r = meta.reglages, d = meta.decompte;
  const tete = ["matiere", "motif", "longueur_m", "largeur_m", "joint_m", "angle_deg", "entiers", "coupes", "total"];
  const base = [r.motif, nombre(r.longueur, 4), r.motif === "hexagone" ? "" : nombre(r.largeur, 4), nombre(r.joint, 4), nombre(r.angle, 2)];
  const lignes = Object.entries(d.parMatiere)
    .sort(([a], [b]) => nomMatiere(a).localeCompare(nomMatiere(b), "fr"))
    .map(([id, x]) => [nomMatiere(id), ...base, String(x.entiers), String(x.coupes), String(x.entiers + x.coupes)].map(champ).join(";"));
  const total = ["total", ...base, String(d.entiers), String(d.coupes), String(d.entiers + d.coupes)].map(champ).join(";");
  const surfaces = `surface_posee_m2;${nombre(d.surfacePosee, 3)}\nsurface_joints_m2;${nombre(d.surfaceJoints, 3)}\nsurface_face_m2;${nombre(d.surfaceFace, 3)}`;
  return `${[tete.join(";"), ...lignes, total].join("\n")}\n${surfaces}\n`;
}
