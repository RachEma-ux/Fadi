/**
 * F08.10 · Assemblages bois : calcul des usinages de deux pièces, dans le repère de la première. Pur, sans moteur booléen.
 *
 * Une pièce est une boîte orientée (profilé à section rectangulaire pleine et bouts droits, ou panneau). Toutes les cotes
 * et tous les jeux sont saisis ; la zone de contact ou de croisement est lue sur la géométrie. Aucune valeur n'est
 * proposée : une cote absente refuse le calcul (`valeurs`). La résistance n'est jamais évaluée.
 */
import type { Definition, Id, Matrice4 } from "./geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub } from "./vecteur.js";

export const TYPES_ASSEMBLAGE_BOIS = ["tenon", "aronde", "mi-bois", "tourillons"] as const;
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
  /** Demandé seulement à partir de deux éléments (entraxe). */
  readonly siPlusieurs?: boolean;
}

const cote = (cle: string): ChampAssemblageBois => ({ cle, section: "cotes", unite: "longueur" });
const nombre: ChampAssemblageBois = { cle: "nombre", section: "cotes", unite: "nombre" };
const jeu = (cle: string): ChampAssemblageBois => ({ cle, section: "jeu", unite: "longueur", zero: true });

export const CHAMPS_ASSEMBLAGE_BOIS: Readonly<Record<TypeAssemblageBois, readonly ChampAssemblageBois[]>> = {
  tenon: [cote("epaisseur"), cote("largeur"), cote("longueur"), { ...cote("decalage"), zero: true, negatif: true }, jeu("jeu"), jeu("fond")],
  aronde: [nombre, { cle: "angle", section: "cotes", unite: "angle" }, cote("largeur"), jeu("jeu")],
  "mi-bois": [cote("profondeur"), jeu("jeu")],
  tourillons: [nombre, cote("diametre"), cote("longueur"), cote("profondeur"), { ...cote("entraxe"), siPlusieurs: true }, jeu("fond")],
};

/** Champs à saisir : l'entraxe d'un seul tourillon n'existe pas. */
export const champsRequis = (type: TypeAssemblageBois, p: ParametresAssemblageBois): readonly ChampAssemblageBois[] =>
  CHAMPS_ASSEMBLAGE_BOIS[type].filter((c) => !c.siPlusieurs || p["nombre"] !== 1);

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
  | "croisement" | "emboites" | "paire" | "hors-piece" | "tenon" | "fond" | "profondeur" | "chevauche" | "inconnu"
  | "entraxe" | "partage" | "panneaux" | "coin" | "largeurs" | "queues" | "mince" | "solide" | "jeu";

/** Matière au-delà de l'arasement : axe de la pièce (longueur 0, largeur 1), bout concerné et valeur (m). */
export interface AjoutDebitBois {
  readonly axe: 0 | 1;
  readonly bout: -1 | 1;
  readonly valeur: number;
}
const ajoutBout = (A: BoiteBois, f: Facette, valeur: number): AjoutDebitBois => ({ axe: f.axe as 0 | 1, bout: dot(f.n, A.axes[f.axe]) > 0 ? 1 : -1, valeur });

export interface CalculAssemblageBois {
  readonly ok: true;
  readonly a: readonly UsinageBois[];
  readonly b: readonly UsinageBois[];
  /** Longueur de matière ajoutée à la première pièce pour le débit, le long de sa longueur (0) ou de sa largeur (1). */
  readonly ajout?: AjoutDebitBois;
  /** Tenon qui traverse la seconde pièce. */
  readonly debouchant?: boolean;
  /** Épaisseur lue de la seconde pièce sous le contact ; profondeur de son entaille (mi-bois). */
  readonly epaisseurB?: number;
  readonly profondeurB?: number;
  /** Plus petite épaisseur de bois laissée à côté d'un usinage (m). */
  readonly restant: number;
}
/** `mesure` : la longueur en cause (m), quand le motif en cite une. */
export type RefusAssemblageBois = { readonly ok: false; readonly motif: MotifAssemblageBois; readonly mesure?: number };
const refus = (motif: MotifAssemblageBois, mesure?: number): RefusAssemblageBois => ({ ok: false, motif, ...(mesure === undefined ? {} : { mesure }) });

/** Tolérance de contact et d'alignement : un centième de millimètre. */
export const TOL_CONTACT = 1e-5;
/** Dépassement d'un outil hors de la pièce, pour une coupe franche ; recouvrement d'un tenon dans sa pièce. */
const HORS = 1e-3;
const RECOUVRE = 1e-4;
/** Au ras : deux faces du même plan, au dixième de micromètre. */
const AU_RAS = 1e-7;
/** Bois le plus fin que la géométrie garde : à un dixième de millimètre ou moins, la pièce ne serait plus un solide. */
export const BOIS_MINIMAL = 1e-4;
/** Plus petite épaisseur laissée ; refus si elle est trop fine, avec sa mesure. */
function restantOuRefus(epaisseurs: readonly number[]): number | RefusAssemblageBois {
  const e = Math.min(...epaisseurs);
  return e <= BOIS_MINIMAL + 1e-9 ? refus("mince", Math.max(0, e)) : e;
}

/** Une cote saisie, avec son signe ; un nombre est entier, un angle reste entre 0 et 90°. */
export function champValide(c: ChampAssemblageBois, v: number | null | undefined): v is number {
  if (typeof v !== "number" || !Number.isFinite(v)) return false;
  if (c.unite === "nombre") return Number.isInteger(v) && v >= 1 && v <= 100;
  if (c.unite === "angle") return v > 0 && v < 90;
  return c.negatif || (c.zero ? v >= 0 : v > 1e-7);
}
/** Toutes les cotes du type sont saisies. */
export const parametresComplets = (type: TypeAssemblageBois, p: ParametresAssemblageBois): boolean => champsRequis(type, p).every((c) => champValide(c, p[c.cle]));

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

/** Bois laissé dans une facette autour de points : à gauche, à droite, en bas, en haut. */
const marges = (f: Facette, pts: readonly Vec3[]): number[] => ([[f.u, f.lu], [f.v, f.lv]] as const).flatMap(([d, l]) => {
  const x = pts.map((p) => dot(sub(p, f.centre), d));
  return [l / 2 + Math.min(...x), l / 2 - Math.max(...x)];
});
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
  // Un tenon peut être au ras d'une face de sa pièce (un seul épaulement, ou aucun) ; la mortaise garde du bois autour.
  const restant = restantOuRefus([...marges(fa, section).filter((x) => x > AU_RAS), ...marges(fb, mortaise), ...(debouchant ? [] : [tB - L - fond])]);
  if (typeof restant !== "number") return restant;
  return {
    ok: true, debouchant, epaisseurB: tB, restant,
    a: [prisme("+", section, fa.n, -RECOUVRE, L)],
    b: [prisme("-", mortaise, fa.n, -HORS, debouchant ? tB + HORS : L + fond)],
    ajout: ajoutBout(A, fa, L),
  };
}

/** Étendue d'une boîte le long d'une direction. */
function etendue(b: BoiteBois, d: Vec3): [number, number] {
  const c = dot(b.centre, d);
  const r = b.axes.reduce((s, a, i) => s + (Math.abs(dot(a, d)) * (b.cotes[i] as number)) / 2, 0);
  return [c - r, c + r];
}

/** Partie d'un polygone convexe comprise dans une facette, dans son plan. */
function couper(pts: readonly Vec3[], f: Facette): Vec3[] {
  let r = [...pts];
  for (const [d, l] of [[f.u, f.lu], [f.v, f.lv]] as const) for (const s of [1, -1]) {
    const h = (p: Vec3): number => l / 2 - s * dot(sub(p, f.centre), d);
    r = r.flatMap((p, i) => {
      const q = r[(i + 1) % r.length]!;
      const [hp, hq] = [h(p), h(q)];
      const croise = (hp > 0 && hq < 0) || (hp < 0 && hq > 0) ? [add(p, scale(sub(q, p), hp / (hp - hq)))] : [];
      return [...(hp >= 0 ? [p] : []), ...croise];
    });
  }
  return r;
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
  // Le jeu reste plus petit que la pièce logée ; il n'emporte pas le bois laissé au bout d'une entaille.
  const limite = Math.min(eA.f.lv, eB.f.lv);
  if (j >= limite - AU_RAS) return refus("jeu", limite);
  const cotes = ([[eA.f, B, iB], [eB.f, A, iA]] as const).flatMap(([f, autre, axe]) => {
    const sans = marges(f, couper(empreinte(autre, axe, 0).pts, f));
    const avec = marges(f, couper(empreinte(autre, axe, j).pts, f));
    return avec.filter((_, k) => sans[k]! > AU_RAS);
  });
  const restant = restantOuRefus([a1 - c, c - b0, ...cotes]);
  if (typeof restant !== "number") return restant;
  return {
    ok: true, profondeurB: b1 - c, restant,
    a: [prisme("-", empreinte(B, iB, j).pts, d, a0 - HORS, c)],
    b: [prisme("-", empreinte(A, iA, j).pts, d, c, b1 + HORS)],
  };
}

function tourillons(A: BoiteBois, B: BoiteBois, p: Readonly<Record<string, number>>): CalculAssemblageBois | RefusAssemblageBois {
  const k = contactBout(A, B);
  if (!k) return refus("contact");
  const { fa, fb } = k;
  const { nombre: n, diametre, longueur: L, profondeur: pA, fond } = p as { nombre: number; diametre: number; longueur: number; profondeur: number; fond: number };
  const pas = n > 1 ? (p["entraxe"] as number) : 0;
  if (n > 1 && pas <= diametre + 1e-7) return refus("entraxe");
  const pB = L + fond - pA;
  if (pA >= L - 1e-7) return refus("partage");
  if (pA >= A.cotes[fa.axe] - 1e-7 || pB >= B.cotes[fb.axe] - 1e-7) return refus("fond");
  const centres = Array.from({ length: n }, (_, i) => add(fa.centre, scale(fa.u, (i - (n - 1) / 2) * pas)));
  if (!centres.every((c) => [fa, fb].every((f) => dansFacette(f, coins(c, fa.u, fa.v, diametre / 2, diametre / 2))))) return refus("hors-piece");
  const restant = restantOuRefus([A.cotes[fa.axe] - pA, B.cotes[fb.axe] - pB, ...(n > 1 ? [pas - diametre] : []), ...centres.flatMap((c) => [fa, fb].flatMap((f) => marges(f, coins(c, fa.u, fa.v, diametre / 2, diametre / 2))))]);
  if (typeof restant !== "number") return restant;
  // Même finesse que les perçages de quincaillerie : 48 côtés.
  const rond = (c: Vec3): Vec3[] => Array.from({ length: 48 }, (_, i) => {
    const t = (i * Math.PI) / 24;
    return add(c, add(scale(fa.u, (Math.cos(t) * diametre) / 2), scale(fa.v, (Math.sin(t) * diametre) / 2)));
  });
  return {
    ok: true, epaisseurB: B.cotes[fb.axe], profondeurB: pB, restant,
    a: centres.map((c) => prisme("-", rond(c), fa.n, HORS, -pA)),
    b: centres.map((c) => prisme("-", rond(c), fa.n, -HORS, pB)),
  };
}

function aronde(A: BoiteBois, B: BoiteBois, p: Readonly<Record<string, number>>): CalculAssemblageBois | RefusAssemblageBois {
  if (A.genre !== "panneau" || B.genre !== "panneau") return refus("panneaux");
  const k = contactBout(A, B);
  if (!k) return refus("contact");
  const { fa, fb } = k;
  const e = A.axes[2];
  if (fb.axe !== 2 || !B.axes.some((x, i) => i < 2 && Math.abs(dot(x, e)) > 1 - 1e-9)) return refus("coin");
  // Le bout de la seconde pièce est au ras d'une face de la première : les logements s'ouvrent de ce côté.
  const [a0, a1] = etendue(A, e);
  const [b0, b1] = etendue(B, e);
  const haut = Math.abs(a1 - b1) <= TOL_CONTACT;
  if (!haut && Math.abs(a0 - b0) > TOL_CONTACT) return refus("coin");
  const w = A.axes[fa.axe === 0 ? 1 : 0];
  const [w0, w1] = etendue(A, w);
  const [v0, v1] = etendue(B, w);
  if (Math.abs(w0 - v0) > TOL_CONTACT || Math.abs(w1 - v1) > TOL_CONTACT) return refus("largeurs");
  const { nombre: n, angle, largeur: l, jeu: j } = p as { nombre: number; angle: number; largeur: number; jeu: number };
  const tB = B.cotes[2];
  const t = Math.tan((angle * Math.PI) / 180);
  const plus = j / Math.cos((angle * Math.PI) / 180);
  const pas = (w1 - w0) / n;
  if (l - 2 * tB * t <= 1e-6 || l + 2 * plus >= pas - 1e-6) return refus("queues");
  if (b1 - b0 <= a1 - a0 + j + 1e-6) return refus("hors-piece");
  // Pied des queues, bois au bord (la moitié de celui entre deux logements), bois sous les logements.
  const restant = restantOuRefus([l - 2 * tB * t, (pas - l) / 2 - plus, b1 - b0 - (a1 - a0) - j]);
  if (typeof restant !== "number") return restant;
  const origine = add(fa.centre, scale(e, (haut ? a0 : a1) - dot(fa.centre, e)));
  const sens = scale(e, haut ? 1 : -1);
  const queue = (i: number, marge: number, de: number, a: number): Vec3[] => {
    const c = add(origine, scale(w, w0 + (i + 0.5) * pas - dot(origine, w)));
    const demi = (s: number): number => l / 2 - (tB - s) * t + marge;
    return [[-demi(de), de], [demi(de), de], [demi(a), a], [-demi(a), a]].map(([x, s]) => add(c, add(scale(w, x as number), scale(fa.n, s as number))));
  };
  const rangs = Array.from({ length: n }, (_, i) => i);
  const eA = a1 - a0;
  return {
    ok: true, epaisseurB: tB, restant,
    a: rangs.map((i) => ({ op: "+", contour: queue(i, 0, -RECOUVRE, tB), vecteur: scale(sens, eA) })),
    b: rangs.map((i) => ({ op: "-", contour: queue(i, plus, -HORS, tB + HORS).map((q) => add(q, scale(sens, -j))), vecteur: scale(sens, eA + j + HORS) })),
    ajout: ajoutBout(A, fa, tB),
  };
}

const CALCULS = { tenon, aronde, "mi-bois": miBois, tourillons } as const;

/** Usinages des deux pièces, en coordonnées du repère où les boîtes sont données. */
export function calculerAssemblageBois(type: TypeAssemblageBois, A: BoiteBois, B: BoiteBois, p: ParametresAssemblageBois): CalculAssemblageBois | RefusAssemblageBois {
  if (!parametresComplets(type, p)) return refus("valeurs");
  return CALCULS[type](A, B, p as Readonly<Record<string, number>>);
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
  readonly ajout?: AjoutDebitBois;
}

const estNombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const estPoint = (x: unknown): x is Vec3 => !!x && typeof x === "object" && ["x", "y", "z"].every((k) => estNombre((x as Record<string, unknown>)[k]));
const estAjout = (x: unknown): x is AjoutDebitBois => {
  const a = x as Partial<AjoutDebitBois> | null;
  return !!a && (a.axe === 0 || a.axe === 1) && (a.bout === 1 || a.bout === -1) && estNombre(a.valeur) && a.valeur > 0;
};
function estPart(x: unknown): x is PartAssemblageBois {
  if (!x || typeof x !== "object") return false;
  const p = x as Record<string, unknown>;
  const type = TYPES_ASSEMBLAGE_BOIS.find((t) => t === p.type);
  const cotes = p.parametres as Record<string, unknown> | null;
  return !!type && typeof p.id === "string" && (p.role === "a" || p.role === "b")
    && !!cotes && typeof cotes === "object" && champsRequis(type, cotes as ParametresAssemblageBois).every((c) => estNombre(cotes[c.cle]))
    && Array.isArray(p.relatif) && p.relatif.length === 16 && p.relatif.every(estNombre)
    && (p.ajout === undefined || estAjout(p.ajout))
    && Array.isArray(p.usinages) && p.usinages.every((u: Partial<UsinageBois> | null) => !!u && (u.op === "+" || u.op === "-") && Array.isArray(u.contour) && u.contour.length >= 3 && u.contour.every(estPoint) && estPoint(u.vecteur));
}

/** Assemblages d'une pièce ; `null` : données présentes mais illisibles (la pièce n'est alors jamais recalculée). */
export function partsAssemblages(d: Pick<Definition, "donnees"> | undefined): readonly PartAssemblageBois[] | null {
  const x = d?.donnees?.[CLE_ASSEMBLAGES_BOIS];
  if (!x) return [];
  return x.format === FORMAT_ASSEMBLAGES_BOIS && Array.isArray(x.assemblages) && x.assemblages.every(estPart) ? (x.assemblages as readonly PartAssemblageBois[]) : null;
}

/** Longueur ajoutée au débit par les tenons et les queues : à chaque bout, le plus long compte une fois. */
export function ajoutDebitBois(d: Pick<Definition, "donnees"> | undefined): { readonly longueur: number; readonly largeur: number } {
  const bouts = new Map<string, number>();
  for (const { ajout: a } of partsAssemblages(d) ?? []) if (a) bouts.set(`${a.axe}${a.bout}`, Math.max(bouts.get(`${a.axe}${a.bout}`) ?? 0, a.valeur));
  const somme = (axe: 0 | 1): number => (bouts.get(`${axe}1`) ?? 0) + (bouts.get(`${axe}-1`) ?? 0);
  return { longueur: somme(0), largeur: somme(1) };
}

/** Empreinte des usinages, au micromètre : deux pièces usinées autrement ne vont pas sur la même ligne de débit. `null` : aucun. */
export function signatureAssemblages(d: Pick<Definition, "donnees"> | undefined): string | null {
  const l = partsAssemblages(d);
  if (!l) return "illisible";
  if (!l.length) return null;
  const r = (x: number): number => Math.round(x * 1e6) || 0;
  const p = (v: Vec3): number[] => [r(v.x), r(v.y), r(v.z)];
  return l.flatMap((x) => x.usinages).map((u) => `${u.op}${u.contour.map(p).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!).join("|")}>${p(u.vecteur).join()}`).sort().join("/");
}
