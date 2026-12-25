/**
 * Réglage des classes d'un indicateur coloré (D-GD-62) : méthode, nombre de classes, palette, seuils et couleurs choisis
 * à l'écran. Un réglage ne contient aucune valeur de l'indicateur ; les classes se recalculent sur les valeurs lues en
 * base. Des seuils saisis à la main ne valent que pour l'indicateur sur lequel ils l'ont été.
 */
import {
  calculerSeuils, CLASSES_MAX, CLASSES_MIN, couleursPalette, estPalette, METHODES_CLASSIFICATION, seuilsValides,
  type IdPalette, type MethodeClassification,
} from "./classification.js";
import type { ValeurIndicateur } from "./valeurs.js";

export interface ReglageClasses {
  readonly methode: MethodeClassification;
  /** Nombre de classes demandé ; il y en a moins quand les valeurs se répètent. */
  readonly classes: number;
  readonly palette: IdPalette;
  readonly inverser?: true;
  /** Seuils saisis (méthode « manuel » seulement) et l'indicateur pour lequel ils valent. */
  readonly seuils?: readonly number[];
  readonly indicateurId?: string;
  /** Couleurs choisies à la main, une par classe ; sans effet si le nombre de classes a changé. */
  readonly couleurs?: readonly string[];
}

/** Réglage d'origine (D-GD-55) : 5 classes par quantiles, jaune vers rouge. */
export const REGLAGE_ORIGINE: ReglageClasses = Object.freeze({ methode: "quantiles", classes: 5, palette: "jaune-rouge" });

const COULEUR = /^#[0-9a-fA-F]{6}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CLES = new Set(["methode", "classes", "palette", "inverser", "seuils", "indicateurId", "couleurs"]);

/** Réglage reçu : relu en entier, ou null (jamais complété ni corrigé). */
export function lireReglageClasses(x: unknown): ReglageClasses | null {
  if (!x || typeof x !== "object" || Array.isArray(x) || Object.keys(x).some((k) => !CLES.has(k))) return null;
  const { methode, classes, palette, inverser, seuils, indicateurId, couleurs } = x as Record<string, unknown>;
  if (!METHODES_CLASSIFICATION.includes(methode as MethodeClassification) || !estPalette(palette)) return null;
  if (!Number.isInteger(classes) || (classes as number) < CLASSES_MIN || (classes as number) > CLASSES_MAX) return null;
  if (inverser !== undefined && typeof inverser !== "boolean") return null;
  if (couleurs !== undefined && (!Array.isArray(couleurs) || couleurs.length < CLASSES_MIN || couleurs.length > CLASSES_MAX || !couleurs.every((c) => typeof c === "string" && COULEUR.test(c)))) return null;
  const manuel = methode === "manuel";
  if (manuel) {
    if (!Array.isArray(seuils) || seuils.length !== (classes as number) - 1 || !seuils.every((s) => typeof s === "number") || !seuilsValides(seuils)) return null;
    if (typeof indicateurId !== "string" || !ID.test(indicateurId)) return null;
  } else if (seuils !== undefined || indicateurId !== undefined) return null;
  return {
    methode: methode as MethodeClassification, classes: classes as number, palette,
    ...(inverser === true ? { inverser: true as const } : {}),
    ...(manuel ? { seuils: [...(seuils as number[])], indicateurId: indicateurId as string } : {}),
    ...(couleurs !== undefined ? { couleurs: [...(couleurs as string[])] } : {}),
  };
}

export interface ClassesCalculees {
  readonly methode: MethodeClassification;
  readonly seuils: number[];
  readonly couleurs: string[];
  readonly palette: IdPalette;
  readonly inverser: boolean;
  /** Une couleur au moins a été choisie à la main. */
  readonly personnalisees: boolean;
}

/** Réglage qui vaut pour un indicateur : des seuils saisis pour un autre indicateur laissent place aux quantiles. */
export function reglagePour(r: ReglageClasses | undefined, indicateurId: string): ReglageClasses {
  if (!r) return REGLAGE_ORIGINE;
  if (r.methode !== "manuel" || r.indicateurId === indicateurId) return r;
  return { methode: REGLAGE_ORIGINE.methode, classes: r.classes, palette: r.palette, ...(r.inverser ? { inverser: true as const } : {}) };
}

/** Classes d'un indicateur selon un réglage ; null si moins de deux valeurs distinctes sont présentes. */
export function classesDuReglage(vs: readonly ValeurIndicateur[], indicateurId: string, reglage: ReglageClasses | undefined): ClassesCalculees | null {
  const r = reglagePour(reglage, indicateurId);
  const seuils = r.methode === "manuel" ? [...r.seuils!] : calculerSeuils(vs, r.methode, r.classes);
  if (!seuils.length || !vs.some((v) => v.valeur !== null)) return null;
  const personnalisees = r.couleurs?.length === seuils.length + 1;
  return {
    methode: r.methode, seuils, palette: r.palette, inverser: !!r.inverser, personnalisees,
    couleurs: personnalisees ? [...r.couleurs!] : couleursPalette(r.palette, seuils.length + 1, r.inverser),
  };
}

const sansMain = ({ couleurs: _c, ...r }: ReglageClasses): ReglageClasses => r;
const bornesDe = (vs: readonly ValeurIndicateur[]): readonly [number, number] | null => {
  let min = Infinity, max = -Infinity;
  for (const v of vs) if (v.valeur !== null) { if (v.valeur < min) min = v.valeur; if (v.valeur > max) max = v.valeur; }
  return min < max ? [min, max] : null;
};

/** Méthode calculée choisie : les seuils saisis et les couleurs choisies à la main s'effacent. */
export function choisirMethode(r: ReglageClasses, methode: Exclude<MethodeClassification, "manuel">): ReglageClasses {
  const { seuils: _s, indicateurId: _i, ...reste } = sansMain(r);
  return { ...reste, methode };
}

/** Palette choisie, dans son sens ou inversée : elle remplace les couleurs choisies à la main. */
export function choisirPalette(r: ReglageClasses, palette: IdPalette, inverser: boolean): ReglageClasses {
  const { inverser: _i, ...reste } = sansMain(r);
  return { ...reste, palette, ...(inverser ? { inverser: true as const } : {}) };
}

/** Seuils en vigueur repris comme seuils saisis, sans rien changer à la carte. */
export function passerEnManuel(r: ReglageClasses, indicateurId: string, seuils: readonly number[]): ReglageClasses {
  return { ...r, methode: "manuel", classes: seuils.length + 1, seuils: [...seuils], indicateurId };
}

/**
 * Une classe de plus ou de moins ; null si ce n'est pas possible. Méthode calculée : le prochain nombre qui change
 * vraiment les classes (des valeurs qui se répètent peuvent en réunir plusieurs). Seuils saisis : le plus large
 * intervalle est coupé au milieu, ou le dernier seuil est retiré.
 */
export function changerNombre(vs: readonly ValeurIndicateur[], indicateurId: string, reglage: ReglageClasses, sens: 1 | -1): ReglageClasses | null {
  const r = sansMain(reglagePour(reglage, indicateurId));
  const actuelles = classesDuReglage(vs, indicateurId, r);
  if (!actuelles) return null;
  const n = actuelles.seuils.length + 1;
  if (n + sens < CLASSES_MIN || n + sens > CLASSES_MAX) return null;
  if (r.methode !== "manuel") {
    for (let c = sens > 0 ? n + 1 : n - 1; c >= CLASSES_MIN && c <= CLASSES_MAX; c += sens) {
      const obtenu = calculerSeuils(vs, r.methode, c).length + 1;
      if (sens > 0 ? obtenu > n : obtenu >= CLASSES_MIN && obtenu < n) return { ...r, classes: c };
    }
    return null;
  }
  if (sens < 0) return passerEnManuel(r, indicateurId, r.seuils!.slice(0, -1));
  const bornes = bornesDe(vs);
  if (!bornes) return null;
  const points = [...new Set([bornes[0], ...r.seuils!, bornes[1]])].sort((a, b) => a - b);
  let k = 1;
  for (let i = 2; i < points.length; i++) if (points[i]! - points[i - 1]! > points[k]! - points[k - 1]!) k = i;
  const milieu = Number(((points[k - 1]! + points[k]!) / 2).toPrecision(6));
  const seuils = [...r.seuils!, milieu].sort((a, b) => a - b);
  return seuilsValides(seuils) ? passerEnManuel(r, indicateurId, seuils) : null;
}

/**
 * Seuil saisi à la main : il reste strictement entre ses deux voisins (à défaut, entre la plus petite et la plus grande
 * valeur). Hors de ces bornes, rien n'est changé et les bornes sont rendues pour être dites.
 */
export function changerSeuil(vs: readonly ValeurIndicateur[], indicateurId: string, reglage: ReglageClasses, seuils: readonly number[], rang: number, valeur: number):
  { readonly ok: true; readonly reglage: ReglageClasses } | { readonly ok: false; readonly entre: readonly [number, number] } | null {
  const bornes = bornesDe(vs);
  if (!bornes || rang < 0 || rang >= seuils.length) return null;
  const bas = seuils[rang - 1] ?? Math.min(bornes[0], seuils[0]!);
  const haut = seuils[rang + 1] ?? Math.max(bornes[1], seuils[seuils.length - 1]!);
  if (!(valeur > bas && (valeur < haut || (rang === seuils.length - 1 && valeur === haut)))) return { ok: false, entre: [bas, haut] };
  return { ok: true, reglage: passerEnManuel(reglagePour(reglage, indicateurId), indicateurId, seuils.map((s, i) => (i === rang ? valeur : s))) };
}

/** Couleur d'une classe choisie à la main ; les autres gardent la leur. */
export function changerCouleur(reglage: ReglageClasses, couleurs: readonly string[], rang: number, couleur: string): ReglageClasses {
  return { ...reglage, couleurs: couleurs.map((c, i) => (i === rang ? couleur : c)) };
}
