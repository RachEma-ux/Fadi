/**
 * Famille F02 « Modification », lot 3 : « Copier le long d'un chemin » (mission M3, D2-F1-004 ; maquettes
 * `f02-lot3a-chemin-pas.png`, `f02-lot3b-chemin-nombre.png`, `f02-lot3c-chemin-ajuste.png`, validées sous la délégation
 * de Roch le 30 novembre 2026, point 76) — logique pure.
 *
 * - Chemin : la chaîne continue d'une arête (elle se prolonge tant qu'un sommet ne porte qu'une autre arête), ou le contour
 *   extérieur d'une face (chemin fermé).
 * - Répartition : par pas (depuis le début du chemin), par nombre (objets en tout, original compris ; à égale distance,
 *   la dernière copie ne revient pas sur l'original d'un chemin fermé), ajustée (pas maximal, pas réel calé pour tomber
 *   juste aux deux bouts, règle de la répartition entre deux bornes).
 * - Le point de base de chaque copie se pose sur le chemin ; un chemin ouvert part de son extrémité la plus proche du point
 *   de base, un chemin fermé du point du contour le plus proche.
 * - Orientation « selon le chemin » : chaque copie reste debout et tourne autour de la verticale selon la direction en plan
 *   du chemin ; « fixe » : toutes gardent l'orientation de l'original.
 * - La géométrie libre sélectionnée est copiée en groupes (l'original reste libre) ; un groupe ou un composant copié donne
 *   des occurrences de la même définition. Un seul pas.
 */
import { type Id, type Matrice4, type Modele, composer, contexte, copier, eclater, grouper, rotation, transformer, translation } from "./geometrie-libre.js";
import { boiteSelection } from "./etirer-f02.js";
import { type Vec3, add, dist, len, scale, sub, v3 } from "./vecteur.js";

export class ErreurCopierChemin extends Error {}

export type RepartitionChemin = "pas" | "nombre" | "ajuste";
export const REPARTITIONS_CHEMIN: readonly RepartitionChemin[] = ["pas", "nombre", "ajuste"];
export type OrientationChemin = "chemin" | "fixe";

export const ERREUR_CHEMIN_SELECTION = "Sélectionnez d'abord les objets à copier.";
export const ERREUR_CHEMIN_CONTINU = "Le chemin n'est pas continu : choisissez des arêtes qui se suivent, ou le contour d'une face.";
export const ERREUR_CHEMIN_VALEUR = "Tapez une valeur positive.";
export const ERREUR_CHEMIN_NOMBRE = "Tapez un nombre entier d'objets, au moins 2.";
const f2 = (x: number, sep: "." | ",") => x.toFixed(2).replace(".", sep);
export const ERREUR_CHEMIN_PAS = (pas: number, longueur: number, sep: "." | "," = ",") =>
  `Le pas (${f2(pas, sep)} m) dépasse la longueur du chemin (${f2(longueur, sep)} m) : tapez un pas plus court.`;

/** Chemin : points dans le repère du contexte d'édition, dans l'ordre ; `ferme` : le dernier rejoint le premier. */
export interface CheminCopie {
  readonly points: readonly Vec3[];
  readonly ferme: boolean;
  readonly aretes: number;
}

/** Chaîne continue de l'arête `arete` dans le contexte (prolongée tant qu'un sommet ne porte qu'une seule autre arête). */
export function cheminDepuisArete(m: Modele, arete: Id, o: { readonly dans?: Id } = {}): CheminCopie {
  const c = contexte(m, o.dans);
  const a0 = c.aretes[arete];
  if (!a0) throw new ErreurCopierChemin(ERREUR_CHEMIN_CONTINU);
  const parSommet = new Map<Id, Id[]>();
  for (const a of Object.values(c.aretes)) for (const s of [a.a, a.b]) parSommet.set(s, [...(parSommet.get(s) ?? []), a.id]);
  const prises = new Set<Id>([arete]);
  const ids: Id[] = [a0.a, a0.b];
  let ferme = false;
  const prolonger = (fin: boolean) => {
    for (;;) {
      const s = fin ? ids[ids.length - 1]! : ids[0]!;
      const autres = (parSommet.get(s) ?? []).filter((x) => !prises.has(x));
      if ((parSommet.get(s) ?? []).length !== 2 || autres.length !== 1) return;
      const x = c.aretes[autres[0]!]!;
      prises.add(x.id);
      const suivant = x.a === s ? x.b : x.a;
      if (suivant === (fin ? ids[0] : ids[ids.length - 1])) {
        ferme = true;
        return;
      }
      if (fin) ids.push(suivant);
      else ids.unshift(suivant);
    }
  };
  prolonger(true);
  if (!ferme) prolonger(false);
  return { points: ids.map((s) => c.sommets[s]!.position), ferme, aretes: prises.size };
}

/** Contour extérieur d'une face : chemin fermé. */
export function cheminDepuisFace(m: Modele, face: Id, o: { readonly dans?: Id } = {}): CheminCopie {
  const c = contexte(m, o.dans);
  const f = c.faces[face];
  if (!f || f.exterieur.length < 3) throw new ErreurCopierChemin(ERREUR_CHEMIN_CONTINU);
  return { points: f.exterieur.map((s) => c.sommets[s]!.position), ferme: true, aretes: f.exterieur.length };
}

const sommetsChemin = (ch: CheminCopie): Vec3[] => (ch.ferme ? [...ch.points, ch.points[0]!] : [...ch.points]);

export function longueurChemin(ch: CheminCopie): number {
  const p = sommetsChemin(ch);
  let l = 0;
  for (let i = 0; i + 1 < p.length; i++) l += dist(p[i]!, p[i + 1]!);
  return l;
}

/** Chemin réorienté pour partir au plus près du point de base (extrémité la plus proche ; point le plus proche d'un contour). */
export function cheminDepuisBase(ch: CheminCopie, base: Vec3): CheminCopie {
  if (!ch.ferme) {
    const a = ch.points[0]!;
    const b = ch.points[ch.points.length - 1]!;
    return dist(b, base) < dist(a, base) - 1e-9 ? { ...ch, points: [...ch.points].reverse() } : ch;
  }
  const p = sommetsChemin(ch);
  let meilleur = { d: Infinity, i: 0, q: p[0]! };
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!;
    const ab = sub(p[i + 1]!, a);
    const l2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((base.x - a.x) * ab.x + (base.y - a.y) * ab.y + (base.z - a.z) * ab.z) / l2)) : 0;
    const q = add(a, scale(ab, t));
    const d = dist(q, base);
    if (d < meilleur.d - 1e-9) meilleur = { d, i, q };
  }
  // Nouveau départ : le point projeté, puis les sommets suivants du contour (sans doubler un sommet confondu).
  const n = ch.points.length;
  const suite: Vec3[] = [meilleur.q];
  for (let k = 1; k <= n; k++) {
    const s = ch.points[(meilleur.i + k) % n]!;
    if (dist(s, suite[suite.length - 1]!) > 1e-9 && !(k === n && dist(s, meilleur.q) < 1e-9)) suite.push(s);
  }
  return { ...ch, points: suite };
}

/** Point et direction en plan (angle, radians) à l'abscisse curviligne `s`. */
function surChemin(p: readonly Vec3[], s: number): { point: Vec3; angle: number | null } {
  let reste = s;
  let angle: number | null = null;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!;
    const b = p[i + 1]!;
    const l = dist(a, b);
    const d = sub(b, a);
    if (Math.hypot(d.x, d.y) > 1e-9) angle = Math.atan2(d.y, d.x);
    if (reste <= l + 1e-9 || i + 2 === p.length) {
      const t = l > 0 ? Math.min(1, reste / l) : 0;
      return { point: add(a, scale(d, t)), angle };
    }
    reste -= l;
  }
  return { point: p[0]!, angle };
}

/** Abscisses des copies (l'original est à 0, non compris). */
export function abscissesCopies(longueur: number, ferme: boolean, repartition: RepartitionChemin, valeur: number, sep: "." | "," = ","): { abscisses: number[]; entraxe: number } {
  if (!(longueur > 1e-9)) throw new ErreurCopierChemin(ERREUR_CHEMIN_CONTINU);
  if (repartition === "nombre") {
    if (!Number.isInteger(valeur) || valeur < 2) throw new ErreurCopierChemin(ERREUR_CHEMIN_NOMBRE);
    const e = longueur / (ferme ? valeur : valeur - 1);
    return { abscisses: Array.from({ length: valeur - 1 }, (_, k) => (k + 1) * e), entraxe: e };
  }
  if (!(valeur > 1e-9)) throw new ErreurCopierChemin(ERREUR_CHEMIN_VALEUR);
  if (valeur > longueur + 1e-9) throw new ErreurCopierChemin(ERREUR_CHEMIN_PAS(valeur, longueur, sep));
  if (repartition === "ajuste") {
    const intervalles = Math.max(1, Math.ceil(longueur / valeur - 1e-9));
    const e = longueur / intervalles;
    return { abscisses: Array.from({ length: ferme ? intervalles - 1 : intervalles }, (_, k) => (k + 1) * e), entraxe: e };
  }
  const r: number[] = [];
  for (let s = valeur; ferme ? s < longueur - 1e-9 : s <= longueur + 1e-9; s += valeur) r.push(Math.min(s, longueur));
  return { abscisses: r, entraxe: valeur };
}

/** Point de base par défaut : centre bas de la boîte de la sélection (contexte d'édition). */
export function baseParDefaut(m: Modele, selection: readonly Id[], o: { readonly dans?: Id } = {}): Vec3 | null {
  const b = boiteSelection(m, selection, o);
  return b ? v3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z) : null;
}

export interface OptionsCopierChemin {
  readonly dans?: Id;
  readonly repartition: RepartitionChemin;
  readonly valeur: number;
  readonly orientation: OrientationChemin;
  readonly base: Vec3;
  readonly separateurDecimal?: "." | ",";
}

/** Matrices des copies (repère du contexte), entraxe, reste en bout et longueur du chemin. */
export function placementsCopies(chemin: CheminCopie, o: OptionsCopierChemin): { matrices: Matrice4[]; entraxe: number; reste: number; longueur: number; points: Vec3[] } {
  const ch = cheminDepuisBase(chemin, o.base);
  const p = sommetsChemin(ch);
  const longueur = longueurChemin(ch);
  const { abscisses, entraxe } = abscissesCopies(longueur, ch.ferme, o.repartition, o.valeur, o.separateurDecimal ?? ",");
  const depart = surChemin(p, 0);
  const matrices = abscisses.map((s) => {
    const q = surChemin(p, s);
    const angle = o.orientation === "chemin" && q.angle !== null && depart.angle !== null ? q.angle - depart.angle : 0;
    const R = Math.abs(angle) > 1e-12 ? rotation(o.base, v3(0, 0, 1), angle) : null;
    const T = translation(sub(q.point, o.base));
    return R ? composer(T, R) : T;
  });
  const dernier = abscisses.length ? abscisses[abscisses.length - 1]! : 0;
  return { matrices, entraxe, reste: ch.ferme ? 0 : Math.max(0, longueur - dernier), longueur, points: p };
}

export interface BilanCopierChemin {
  readonly copies: number;
  readonly entraxe: number;
  readonly reste: number;
  readonly longueur: number;
  readonly ferme: boolean;
  readonly aretes: number;
  readonly crees: readonly Id[];
  /** Sélection d'origine retrouvée après l'opération (la géométrie libre regroupée puis éclatée change d'identifiants). */
  readonly selection: readonly Id[];
}

/** Copies le long du chemin, en un pas. La géométrie libre est copiée en groupes ; l'original ne change pas. */
export function copierLeLongDuChemin(m: Modele, selection: readonly Id[], chemin: CheminCopie, o: OptionsCopierChemin): { modele: Modele; extra: BilanCopierChemin } {
  const dans = o.dans !== undefined ? { dans: o.dans } : {};
  const c = contexte(m, o.dans);
  const occurrences = selection.filter((id) => c.occurrences[id]);
  const libres = selection.filter((id) => c.faces[id] || c.aretes[id] || c.courbes[id]);
  if (!occurrences.length && !libres.length) throw new ErreurCopierChemin(ERREUR_CHEMIN_SELECTION);
  const pl = placementsCopies(chemin, o);
  let modele = m;
  let groupe: Id | null = null;
  if (libres.length) {
    const g = grouper(modele, libres, dans);
    modele = g.modele;
    groupe = g.occurrence;
  }
  const sources = groupe ? [...occurrences, groupe] : occurrences;
  const crees: Id[] = [];
  for (const M of pl.matrices) {
    const r = copier(modele, sources, v3(0, 0, 0), { copies: 1 }, dans);
    const cc = contexte(r.modele, o.dans);
    const nouvelles = r.rapport.crees.filter((id) => cc.occurrences[id]);
    modele = transformer(r.modele, nouvelles, M, dans).modele;
    crees.push(...nouvelles);
  }
  // L'original redevient de la géométrie libre ; les copies gardent leur groupe (même définition).
  let apres: readonly Id[] = selection;
  if (groupe) {
    const r = eclater(modele, groupe, dans);
    modele = r.modele;
    const ce = contexte(modele, o.dans);
    apres = [...occurrences, ...r.rapport.crees.filter((id) => ce.faces[id] || ce.aretes[id] || ce.courbes[id])];
  }
  return {
    modele,
    extra: { copies: pl.matrices.length, entraxe: pl.entraxe, reste: pl.reste, longueur: pl.longueur, ferme: chemin.ferme, aretes: chemin.aretes, crees, selection: apres },
  };
}

/** Longueur d'une polyligne (utilitaire des aperçus). */
export const longueurPolyligne = (p: readonly Vec3[]) => p.slice(1).reduce((s, q, i) => s + len(sub(q, p[i]!)), 0);
