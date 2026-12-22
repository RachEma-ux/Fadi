/**
 * F08.10 · Assemblages bois : calcul des usinages de deux pièces, dans le repère de la première. Pur, sans moteur booléen.
 *
 * Une pièce est une boîte orientée (profilé à section rectangulaire pleine et bouts droits, ou panneau). Toutes les cotes
 * et tous les jeux sont saisis ; la zone de contact ou de croisement est lue sur la géométrie. Aucune valeur n'est
 * proposée : une cote absente refuse le calcul (`valeurs`). La résistance n'est jamais évaluée.
 */
import type { Definition, Id, Matrice4 } from "./geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub } from "./vecteur.js";

export const TYPES_ASSEMBLAGE_BOIS = ["tenon", "mi-bois"] as const;
export type TypeAssemblageBois = (typeof TYPES_ASSEMBLAGE_BOIS)[number];

/** Cotes saisies : longueurs en mètres, angle en degrés, nombre entier ; `null` = pas encore saisi. */
export type ParametresAssemblageBois = Readonly<Record<string, number | null>>;

export interface ChampAssemblageBois {
  readonly cle: string;
  readonly section: "cotes" | "jeu";
  readonly unite: "longueur" | "angle" | "nombre";
  /** Zéro admis (décalage, jeu). */
  readonly zero?: boolean;
  readonly negatif?: boolean;
}

const cote = (cle: string): ChampAssemblageBois => ({ cle, section: "cotes", unite: "longueur" });
const jeu = (cle: string): ChampAssemblageBois => ({ cle, section: "jeu", unite: "longueur", zero: true });

export const CHAMPS_ASSEMBLAGE_BOIS: Readonly<Record<TypeAssemblageBois, readonly ChampAssemblageBois[]>> = {
  tenon: [cote("epaisseur"), cote("largeur"), cote("longueur"), { ...cote("decalage"), zero: true, negatif: true }, jeu("jeu"), jeu("fond")],
  "mi-bois": [cote("profondeur"), jeu("jeu")],
};

/** Usinage d'une pièce : prisme convexe ajouté (`+`) ou retiré (`-`), contour plan et vecteur d'extrusion. */
export interface UsinageBois {
  readonly op: "+" | "-";
  readonly contour: readonly Vec3[];
  readonly vecteur: Vec3;
}

export interface BoiteBois {
  readonly genre: "profil" | "panneau";
  readonly centre: Vec3;
  /** Axes unitaires : longueur ; largeur ; épaisseur (panneau). */
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly cotes: readonly [number, number, number];
}

export type MotifAssemblageBois =
  | "moteur" | "selection" | "meme-piece" | "verrouille" | "echelle" | "recoupee" | "section" | "geometrie" | "valeurs" | "contact"
  | "croisement" | "emboites" | "paire" | "hors-piece" | "tenon" | "fond" | "profondeur" | "chevauche" | "inconnu";

export interface CalculAssemblageBois {
  readonly ok: true;
  readonly a: readonly UsinageBois[];
  readonly b: readonly UsinageBois[];
  /** Longueur de matière ajoutée à la première pièce pour le débit, le long de sa longueur (0) ou de sa largeur (1). */
  readonly ajout?: { readonly axe: 0 | 1; readonly valeur: number };
  /** Tenon qui traverse la seconde pièce. */
  readonly debouchant?: boolean;
  /** Épaisseur lue de la seconde pièce sous le contact ; profondeur de son entaille (mi-bois). */
  readonly epaisseurB?: number;
  readonly profondeurB?: number;
}
export type RefusAssemblageBois = { readonly ok: false; readonly motif: MotifAssemblageBois };
const refus = (motif: MotifAssemblageBois): RefusAssemblageBois => ({ ok: false, motif });

/** Tolérance de contact et d'alignement : un centième de millimètre. */
export const TOL_CONTACT = 1e-5;
/** Dépassement d'un outil hors de la pièce, pour une coupe franche ; recouvrement d'un tenon dans sa pièce. */
const HORS = 1e-3;
const RECOUVRE = 1e-4;

/** Toutes les cotes du type sont saisies, avec leur signe et, pour un nombre, entières. */
export function parametresComplets(type: TypeAssemblageBois, p: ParametresAssemblageBois): boolean {
  return CHAMPS_ASSEMBLAGE_BOIS[type].every((c) => {
    const v = p[c.cle];
    if (typeof v !== "number" || !Number.isFinite(v)) return false;
    if (c.unite === "nombre") return Number.isInteger(v) && v >= 1;
    return c.negatif || (c.zero ? v >= 0 : v > 1e-7);
  });
}

interface Facette {
  readonly centre: Vec3;
  readonly n: Vec3;
  /** Axe de la boîte perpendiculaire à la facette. */
  readonly axe: 0 | 1 | 2;
  /** Axes dans le plan, le plus grand côté d'abord. */
  readonly u: Vec3;
  readonly v: Vec3;
  readonly lu: number;
  readonly lv: number;
}

function facettes(b: BoiteBois, axes: readonly (0 | 1 | 2)[]): Facette[] {
  return axes.flatMap((axe) => [-1, 1].map((s): Facette => {
    const n = scale(b.axes[axe], s);
    const [i, j] = ([0, 1, 2] as const).filter((k) => k !== axe).sort((x, y) => b.cotes[y] - b.cotes[x]) as [0 | 1 | 2, 0 | 1 | 2];
    return { centre: add(b.centre, scale(n, b.cotes[axe] / 2)), n, axe, u: b.axes[i], v: b.axes[j], lu: b.cotes[i], lv: b.cotes[j] };
  }));
}

const coins = (c: Vec3, u: Vec3, v: Vec3, du: number, dv: number): Vec3[] =>
  ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => add(c, add(scale(u, i * du), scale(v, j * dv))));

/** Deux rectangles du même plan se recouvrent sur une aire non nulle. */
function seRecouvrent(p: Facette, q: Facette): boolean {
  const P = coins(p.centre, p.u, p.v, p.lu / 2, p.lv / 2);
  const Q = coins(q.centre, q.u, q.v, q.lu / 2, q.lv / 2);
  return [p.u, p.v, q.u, q.v].every((e) => {
    const a = P.map((x) => dot(x, e));
    const b = Q.map((x) => dot(x, e));
    return Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) > TOL_CONTACT;
  });
}

interface Contact {
  readonly fa: Facette;
  readonly fb: Facette;
}
/** Bout de la première pièce posé contre une face de la seconde. Un panneau peut buter par ses quatre chants. */
function contactBout(A: BoiteBois, B: BoiteBois): Contact | null {
  for (const fa of facettes(A, A.genre === "panneau" ? [0, 1] : [0])) for (const fb of facettes(B, [0, 1, 2])) {
    if (dot(fa.n, fb.n) < -1 + 1e-9 && Math.abs(dot(sub(fb.centre, fa.centre), fa.n)) <= TOL_CONTACT && seRecouvrent(fa, fb)) return { fa, fb };
  }
  return null;
}

/** Tous les points sont dans la facette (projetés dans son plan). */
const dansFacette = (f: Facette, pts: readonly Vec3[]): boolean =>
  pts.every((p) => Math.abs(dot(sub(p, f.centre), f.u)) <= f.lu / 2 + 1e-9 && Math.abs(dot(sub(p, f.centre), f.v)) <= f.lv / 2 + 1e-9);

const prisme = (op: "+" | "-", contour: readonly Vec3[], n: Vec3, de: number, a: number): UsinageBois => ({ op, contour: contour.map((p) => add(p, scale(n, de))), vecteur: scale(n, a - de) });

function tenon(A: BoiteBois, B: BoiteBois, p: Readonly<Record<string, number>>): CalculAssemblageBois | RefusAssemblageBois {
  const k = contactBout(A, B);
  if (!k) return refus("contact");
  const { fa, fb } = k;
  const { epaisseur: e, largeur: l, longueur: L, decalage: d, jeu: j, fond } = p as { epaisseur: number; largeur: number; longueur: number; decalage: number; jeu: number; fond: number };
  const c = add(fa.centre, scale(fa.u, d));
  const section = coins(c, fa.u, fa.v, l / 2, e / 2);
  if (!dansFacette(fa, section)) return refus("tenon");
  const mortaise = coins(c, fa.u, fa.v, l / 2 + j, e / 2 + j);
  if (!dansFacette(fb, mortaise)) return refus("hors-piece");
  const tB = B.cotes[fb.axe];
  const debouchant = L >= tB - 1e-7;
  if (!debouchant && L + fond >= tB - 1e-7) return refus("fond");
  return {
    ok: true, debouchant, epaisseurB: tB,
    a: [prisme("+", section, fa.n, -RECOUVRE, L)],
    b: [prisme("-", mortaise, fa.n, -HORS, debouchant ? tB + HORS : L + fond)],
    ajout: { axe: fa.axe as 0 | 1, valeur: L },
  };
}

/** Étendue d'une boîte le long d'une direction. */
function etendue(b: BoiteBois, d: Vec3): [number, number] {
  const c = dot(b.centre, d);
  const r = b.axes.reduce((s, a, i) => s + (Math.abs(dot(a, d)) * (b.cotes[i] as number)) / 2, 0);
  return [c - r, c + r];
}

function miBois(A: BoiteBois, B: BoiteBois, p: Readonly<Record<string, number>>): CalculAssemblageBois | RefusAssemblageBois {
  if (A.genre !== B.genre) return refus("paire");
  const i = A.genre === "profil" ? 0 : 2;
  const croix = cross(A.axes[i], B.axes[i]);
  if (len(croix) < 1e-6) return refus("croisement");
  let d = normalize(croix);
  const axeDe = (b: BoiteBois): number => b.axes.findIndex((a) => Math.abs(dot(a, d)) > 1 - 1e-9);
  const [iA, iB] = [axeDe(A), axeDe(B)];
  if (iA < 0 || iB < 0) return refus("croisement");
  // La première pièce est au-dessus ; à hauteurs égales, le sens suit son propre axe.
  const ecart = dot(sub(A.centre, B.centre), d);
  if (ecart < -TOL_CONTACT || (Math.abs(ecart) <= TOL_CONTACT && dot(A.axes[iA]!, d) < 0)) d = scale(d, -1);
  const [a0, a1] = etendue(A, d);
  const [b0, b1] = etendue(B, d);
  const empreinte = (b: BoiteBois, axe: number, marge: number): { f: Facette; pts: Vec3[] } => {
    const f = facettes(b, [axe as 0 | 1 | 2])[0] as Facette;
    const centre = add(b.centre, scale(d, -dot(b.centre, d)));
    return { f: { ...f, centre }, pts: coins(centre, f.u, f.v, f.lu / 2 + marge, f.lv / 2 + marge) };
  };
  const eA = empreinte(A, iA, 0);
  const eB = empreinte(B, iB, 0);
  if (!seRecouvrent(eA.f, eB.f) || Math.min(a1, b1) - Math.max(a0, b0) <= TOL_CONTACT) return refus("croisement");
  if (a0 < b0 - TOL_CONTACT || a1 < b1 - TOL_CONTACT) return refus("emboites");
  const { profondeur, jeu: j } = p as { profondeur: number; jeu: number };
  const c = a0 + profondeur;
  if (c >= Math.min(a1, b1) - 1e-7) return refus("profondeur");
  return {
    ok: true, profondeurB: b1 - c,
    a: [prisme("-", empreinte(B, iB, j).pts, d, a0 - HORS, c)],
    b: [prisme("-", empreinte(A, iA, j).pts, d, c, b1 + HORS)],
  };
}

/** Usinages des deux pièces, en coordonnées du repère où les boîtes sont données. */
export function calculerAssemblageBois(type: TypeAssemblageBois, A: BoiteBois, B: BoiteBois, p: ParametresAssemblageBois): CalculAssemblageBois | RefusAssemblageBois {
  if (!parametresComplets(type, p)) return refus("valeurs");
  const v = p as Readonly<Record<string, number>>;
  return type === "tenon" ? tenon(A, B, v) : miBois(A, B, v);
}

// ————————————————————————————————————————————————————————————— Données enregistrées

export const CLE_ASSEMBLAGES_BOIS = "bois-assemblages";
export const FORMAT_ASSEMBLAGES_BOIS = "bois-assemblages/1";

/** Part d'un assemblage gardée par une pièce, en repère local de cette pièce. */
export interface PartAssemblageBois {
  readonly id: Id;
  readonly type: TypeAssemblageBois;
  /** « a » : première pièce choisie (tenon) ; « b » : la seconde (mortaise). */
  readonly role: "a" | "b";
  readonly parametres: Readonly<Record<string, number>>;
  /** Pose de l'autre pièce dans le repère de celle-ci. */
  readonly relatif: Matrice4;
  readonly usinages: readonly UsinageBois[];
  readonly ajout?: { readonly axe: 0 | 1; readonly valeur: number };
}

const estNombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const estPoint = (x: unknown): x is Vec3 => !!x && typeof x === "object" && ["x", "y", "z"].every((k) => estNombre((x as Record<string, unknown>)[k]));
function estPart(x: unknown): x is PartAssemblageBois {
  if (!x || typeof x !== "object") return false;
  const p = x as Record<string, unknown>;
  const type = TYPES_ASSEMBLAGE_BOIS.find((t) => t === p.type);
  const cotes = p.parametres as Record<string, unknown> | null;
  return !!type && typeof p.id === "string" && (p.role === "a" || p.role === "b")
    && !!cotes && typeof cotes === "object" && CHAMPS_ASSEMBLAGE_BOIS[type].every((c) => estNombre(cotes[c.cle]))
    && Array.isArray(p.relatif) && p.relatif.length === 16 && p.relatif.every(estNombre)
    && Array.isArray(p.usinages) && p.usinages.every((u: Partial<UsinageBois> | null) => !!u && (u.op === "+" || u.op === "-") && Array.isArray(u.contour) && u.contour.length >= 3 && u.contour.every(estPoint) && estPoint(u.vecteur));
}

/** Assemblages d'une pièce ; `null` : données présentes mais illisibles (la pièce n'est alors jamais recalculée). */
export function partsAssemblages(d: Pick<Definition, "donnees"> | undefined): readonly PartAssemblageBois[] | null {
  const x = d?.donnees?.[CLE_ASSEMBLAGES_BOIS];
  if (!x) return [];
  return x.format === FORMAT_ASSEMBLAGES_BOIS && Array.isArray(x.assemblages) && x.assemblages.every(estPart) ? (x.assemblages as readonly PartAssemblageBois[]) : null;
}
