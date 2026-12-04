/**
 * F02, lot 4 (point 80 validé le 30 novembre 2026) : Pousser/Tirer et Épaissir étendus — logique pure.
 *
 * Deux réglages de la barre d'options, sans raccourci : **Dépouille** (angle en degrés, 0° par défaut = le pousser
 * d'aujourd'hui ; positif : parois inclinées vers l'intérieur, le dessus rétrécit ; négatif : elles évasent) et
 * **Direction** (Normale, Rouge X, Vert Y, Bleu Z, Normale moyenne). Une direction imposée envoie toutes les faces le long
 * du même axe, même une face en pente ; « Normale moyenne » fait partir chaque sommet selon la moyenne des normales de
 * ses faces (surface décalée jointive) et s'impose d'office sur des faces reliées par des arêtes adoucies. Refus motivés,
 * rien n'est modifié.
 */
import { type Contexte, type Id, type Modele, type NappePoussee, type Resultat, contexte, epaissir, newell, pousserNappes, pousserTirer, pousserTirerFaces } from "./geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

export type DirectionPousser = "normale" | "x" | "y" | "z" | "moyenne";
export const DIRECTIONS_POUSSER: readonly DirectionPousser[] = ["normale", "x", "y", "z", "moyenne"];

export interface ReglagesPousser {
  /** Dépouille en degrés, strictement entre −90° et 90° (0 = parois droites). */
  readonly depouille: number;
  readonly direction: DirectionPousser;
  /** Axe imposé exprimé dans le contexte d'édition (repère de dessin, groupe) ; défaut : axe canonique. */
  readonly axe?: Vec3;
}

export class ErreurPousserEtendu extends Error {}

const fx = (x: number, n: number, sep: "." | ",") => x.toFixed(n).replace(".", sep);

export const ERREUR_DEPOUILLE_VALEUR = "Dépouille : tapez un angle en degrés, strictement entre -90 et 90.";
export const ERREUR_DEPOUILLE_TROP = (distance: number, angleMax: number, sep: "." | "," = ",") =>
  `Dépouille trop forte : à ${fx(Math.abs(distance), 2, sep)} m, les parois se croiseraient au-delà de ${fx(angleMax, 1, sep)}°. Tapez un angle plus faible.`;
export const ERREUR_DIRECTION_PARALLELE = "La direction imposée est parallèle à une face poussée : choisissez une autre direction.";
export const ERREUR_DIRECTION_OPPOSEES = "Direction imposée : des faces jointives sont de part et d'autre de cette direction ; poussez-les séparément.";
export const ERREUR_DEPOUILLE_MOYENNE = "La dépouille ne se combine pas avec la normale moyenne : remettez-la à 0°.";
export const ERREUR_DEPOUILLE_NAPPE = "Dépouille : les faces poussées ensemble ne doivent pas se toucher ; poussez-les une à une ou remettez la dépouille à 0°.";
export const ERREUR_MOYENNE_SOMMET = "Normale moyenne : des faces opposées se rejoignent en un sommet, la moyenne de leurs normales est nulle.";

const AXES: Readonly<Record<"x" | "y" | "z", Vec3>> = { x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };

/** Dépouille lue au champ de la barre d'options (« 10 », « -5,5 », « 10° ») ; `null` si la saisie n'est pas un angle admis. */
export function lireDepouille(texte: string): number | null {
  const t = texte.trim().replace(/°$/, "").trim().replace(",", ".");
  if (t === "") return 0;
  if (!/^[-+]?\d+(\.\d+)?$/.test(t)) return null;
  const a = Number(t);
  return Number.isFinite(a) && Math.abs(a) < 90 ? a : null;
}

/** Le pousser d'aujourd'hui suffit : ni dépouille ni direction qui change le geste (axe parallèle à chaque normale). */
export function pousserClassique(m: Modele, faces: readonly Id[], r: ReglagesPousser, dans?: Id): boolean {
  if (r.depouille !== 0) return false;
  if (r.direction === "normale") return true;
  const c = contexte(m, dans);
  if (r.direction === "moyenne") return nappesDe(c, faces).every((n) => n.length === 1);
  const d = axeDe(r);
  return faces.every((id) => {
    const f = c.faces[id];
    return f !== undefined && len(cross(normalize(f.normale), d)) < 1e-9;
  });
}

const axeDe = (r: ReglagesPousser): Vec3 => normalize(r.axe ?? AXES[r.direction as "x" | "y" | "z"] ?? v3(0, 0, 1));

const cleArete = (x: Id, y: Id) => (x < y ? `${x}|${y}` : `${y}|${x}`);
const boucles = (c: Contexte, id: Id): readonly (readonly Id[])[] => {
  const f = c.faces[id];
  return f ? [f.exterieur, ...f.trous] : [];
};
const aretesDe = (c: Contexte, id: Id): string[] => boucles(c, id).flatMap((b) => b.map((x, i) => cleArete(x, b[(i + 1) % b.length] as Id)));

/** Faces regroupées en nappes jointives (arête partagée) ; `doucesSeulement` : seules les arêtes adoucies relient. */
export function nappesDe(c: Contexte, faces: readonly Id[], doucesSeulement = false): Id[][] {
  const parent = new Map<Id, Id>(faces.map((f) => [f, f]));
  const racine = (f: Id): Id => {
    let r = f;
    while (parent.get(r) !== r) r = parent.get(r) as Id;
    return r;
  };
  const vu = new Map<string, Id>();
  const douce = new Set(Object.values(c.aretes).filter((a) => a.adoucie).map((a) => cleArete(a.a, a.b)));
  for (const f of faces) {
    for (const k of aretesDe(c, f)) {
      if (doucesSeulement && !douce.has(k)) continue;
      const g = vu.get(k);
      if (g === undefined) vu.set(k, f);
      else parent.set(racine(f), racine(g));
    }
  }
  const groupes = new Map<Id, Id[]>();
  for (const f of faces) groupes.set(racine(f), [...(groupes.get(racine(f)) ?? []), f]);
  return [...groupes.values()];
}

/** « Normale moyenne » d'office : plusieurs faces, toutes reliées entre elles par des arêtes adoucies. */
export function facesAdoucies(m: Modele, faces: readonly Id[], dans?: Id): boolean {
  if (faces.length < 2) return false;
  return nappesDe(contexte(m, dans), faces, true).length === 1;
}

const pos = (c: Contexte, s: Id): Vec3 => {
  const p = c.sommets[s]?.position;
  if (!p) throw new Error(`Sommet inconnu : ${s}`);
  return p;
};

/** Repère 2D du plan de normale `n`. */
function base2D(n: Vec3): { u: Vec3; w: Vec3 } {
  const a = Math.abs(n.x) < 0.9 ? v3(1, 0, 0) : v3(0, 1, 0);
  const u = normalize(cross(n, a));
  return { u, w: cross(n, u) };
}

function secantes(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const o = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const e = 1e-12;
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
}

/**
 * Retrait de chaque sommet des boucles d'une face, dans son plan, vers la matière (`s` > 0 : le contour rétrécit, les
 * trous s'agrandissent) ; `null` si une arête se retourne ou si deux arêtes se croisent.
 */
function retraits(c: Contexte, face: Id, s: number): Map<Id, Vec3> | null {
  const f = c.faces[face];
  if (!f) throw new Error(`Face inconnue : ${face}`);
  const n = normalize(f.normale);
  const res = new Map<Id, Vec3>();
  const { u, w } = base2D(n);
  const aretes: { a: [number, number]; b: [number, number]; i: number; j: number; k: number }[] = [];
  const loops = [f.exterieur, ...f.trous];
  for (let k = 0; k < loops.length; k++) {
    const b = loops[k] as readonly Id[];
    const P = b.map((x) => pos(c, x));
    const sigma = (k === 0 ? 1 : -1) * (dot(newell(P), n) >= 0 ? 1 : -1);
    const N = P.length;
    const dedans = (i: number): Vec3 => scale(normalize(cross(n, sub(P[(i + 1) % N] as Vec3, P[i] as Vec3))), sigma);
    const Q: Vec3[] = [];
    for (let i = 0; i < N; i++) {
      const l1 = dedans((i - 1 + N) % N);
      const l2 = dedans(i);
      const den = 1 + dot(l1, l2);
      if (den < 1e-9) return null;
      const d = scale(add(l1, l2), s / den);
      res.set(b[i] as Id, d);
      Q.push(add(P[i] as Vec3, d));
    }
    for (let i = 0; i < N; i++) {
      const avant = sub(P[(i + 1) % N] as Vec3, P[i] as Vec3);
      const apres = sub(Q[(i + 1) % N] as Vec3, Q[i] as Vec3);
      if (dot(avant, apres) <= 1e-12) return null;
      const p2 = (p: Vec3): [number, number] => [dot(p, u), dot(p, w)];
      aretes.push({ a: p2(Q[i] as Vec3), b: p2(Q[(i + 1) % N] as Vec3), i, j: (i + 1) % N, k });
    }
  }
  for (let x = 0; x < aretes.length; x++) {
    for (let y = x + 1; y < aretes.length; y++) {
      const A = aretes[x] as (typeof aretes)[number];
      const B = aretes[y] as (typeof aretes)[number];
      if (A.k === B.k && (A.j === B.i || B.j === A.i)) continue;
      if (secantes(A.a, A.b, B.a, B.b)) return null;
    }
  }
  return res;
}

/** Plus grand angle (même signe que `angle`, degrés) que la face tient à la distance normale `delta`. */
function angleMaximal(c: Contexte, face: Id, delta: number, angle: number): number {
  let ok = 0;
  let ko = Math.abs(angle);
  const signe = angle < 0 ? -1 : 1;
  for (let i = 0; i < 50; i++) {
    const mi = (ok + ko) / 2;
    if (retraits(c, face, Math.abs(delta) * Math.tan((signe * mi * Math.PI) / 180))) ok = mi;
    else ko = mi;
  }
  return ok;
}

export interface OptionsPlanPousser {
  readonly dans?: Id;
  readonly sep?: "." | ",";
}

/**
 * Plan de la poussée étendue : nappes et position d'arrivée de chaque sommet (contexte d'édition). `distance` (signée,
 * contexte) : le long de la normale de chaque face (Normale), de l'axe orienté vers l'extérieur de chaque face (axe
 * imposé), ou de la normale moyenne de chaque sommet. Refus motivés (ErreurPousserEtendu).
 */
export function planPousser(m: Modele, faces: readonly Id[], distance: number, r: ReglagesPousser, o: OptionsPlanPousser = {}): NappePoussee[] {
  const c = contexte(m, o.dans);
  const sep = o.sep ?? ",";
  if (!Number.isFinite(r.depouille) || Math.abs(r.depouille) >= 90) throw new ErreurPousserEtendu(ERREUR_DEPOUILLE_VALEUR);
  if (r.direction === "moyenne" && r.depouille !== 0) throw new ErreurPousserEtendu(ERREUR_DEPOUILLE_MOYENNE);
  for (const f of faces) if (!c.faces[f]) throw new Error(`Face inconnue : ${f}`);
  const jointives = nappesDe(c, faces);
  if (r.depouille !== 0 && jointives.some((n) => n.length > 1)) throw new ErreurPousserEtendu(ERREUR_DEPOUILLE_NAPPE);
  const groupes = r.direction === "normale" ? faces.map((f) => [f]) : jointives;
  const sens: 1 | -1 = distance < 0 ? -1 : 1;
  return groupes.map((g) => {
    const arrivee = new Map<Id, Vec3>();
    const sommets = [...new Set(g.flatMap((f) => boucles(c, f).flat()))];
    if (r.direction === "moyenne") {
      for (const s of sommets) {
        const somme = g.filter((f) => boucles(c, f).some((b) => b.includes(s))).reduce((a, f) => add(a, normalize((c.faces[f] as { normale: Vec3 }).normale)), v3(0, 0, 0));
        if (len(somme) < 1e-9) throw new ErreurPousserEtendu(ERREUR_MOYENNE_SOMMET);
        arrivee.set(s, add(pos(c, s), scale(normalize(somme), distance)));
      }
      return { faces: g, arrivee, sens };
    }
    let v: Vec3;
    const f0 = c.faces[g[0] as Id] as { normale: Vec3 };
    if (r.direction === "normale") v = scale(normalize(f0.normale), distance);
    else {
      const d = axeDe(r);
      const ks = g.map((f) => dot(normalize((c.faces[f] as { normale: Vec3 }).normale), d));
      if (ks.some((k) => Math.abs(k) < 1e-6)) throw new ErreurPousserEtendu(ERREUR_DIRECTION_PARALLELE);
      if (ks.some((k) => Math.sign(k) !== Math.sign(ks[0] as number))) throw new ErreurPousserEtendu(ERREUR_DIRECTION_OPPOSEES);
      v = scale(d, distance * Math.sign(ks[0] as number));
    }
    for (const s of sommets) arrivee.set(s, add(pos(c, s), v));
    if (r.depouille !== 0) {
      const face = g[0] as Id;
      const delta = dot(v, normalize(f0.normale));
      const w = retraits(c, face, Math.abs(delta) * Math.tan((r.depouille * Math.PI) / 180));
      if (!w) throw new ErreurPousserEtendu(ERREUR_DEPOUILLE_TROP(distance, angleMaximal(c, face, delta, r.depouille), sep));
      for (const [s, d] of w) arrivee.set(s, add(arrivee.get(s) as Vec3, d));
    }
    return { faces: g, arrivee, sens };
  });
}

export interface OptionsPousserEtendu extends OptionsPlanPousser {
  /** Pousser/Tirer « Conserver la face de départ » (chemin classique seulement). */
  readonly nouvelleFace?: boolean;
}

/**
 * Pousser/Tirer étendu : le chemin classique (`pousserTirer`, `pousserTirerFaces`) quand les réglages ne changent pas le
 * geste, sinon les nappes du plan. `distances` : une par face pour le chemin classique (contexte), la première sert au
 * plan étendu.
 */
export function pousserEtendu(m: Modele, faces: readonly Id[], distances: readonly number[], r: ReglagesPousser, o: OptionsPousserEtendu = {}): Resultat {
  const opts = { ...(o.dans !== undefined ? { dans: o.dans } : {}), ...(o.nouvelleFace ? { nouvelleFace: true } : {}) };
  if (pousserClassique(m, faces, r, o.dans)) {
    return faces.length > 1 ? pousserTirerFaces(m, faces, distances, opts) : pousserTirer(m, faces[0] as Id, distances[0] as number, opts);
  }
  return pousserNappes(m, planPousser(m, faces, distances[0] as number, r, o), o.dans !== undefined ? { dans: o.dans } : {});
}

/**
 * Épaissir étendu : sans dépouille ni axe imposé, l'Épaissir d'aujourd'hui (chaque sommet tient l'épaisseur de toutes ses
 * faces) ; sinon les nappes du plan, faces d'origine gardées (coque fermée). « Normale moyenne » n'y change rien.
 */
export function epaissirEtendu(m: Modele, faces: readonly Id[], epaisseurs: readonly number[], r: ReglagesPousser, o: OptionsPlanPousser = {}): Resultat {
  const dans = o.dans !== undefined ? { dans: o.dans } : {};
  if (r.depouille === 0 && (r.direction === "normale" || r.direction === "moyenne")) return epaissir(m, faces, epaisseurs, dans);
  return pousserNappes(m, planPousser(m, faces, epaisseurs[0] as number, r, o), { ...dans, garderOrigine: true });
}
