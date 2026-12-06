/**
 * (F18, lot 0) Socle « variation » : tirage à graine reproductible et lois de variation (attracteur, formule, image en
 * niveaux de gris). Logique pure, sans React ni DOM ; aucune commande à l'écran dans ce lot : « Disperser », « Varier au
 * hasard » (lot 2) et « Varier par une loi » (lot 3) s'en serviront.
 *
 * Reproductible : même graine, même suite de tirages, sur tous les appareils et à chaque relecture (dessin à plusieurs).
 * Le générateur n'emploie que des opérations entières sur 32 bits (mulberry32) ; `Math.random` n'est jamais appelé
 * (contrôlé par test). Les points sont en mètres, dans le repère `local` du contenu ouvert (celui du modèle de la
 * Planche) ; aucun repère cadastral ou géographique n'est lu ici.
 */
import { evaluerFormule } from "./composants-dynamiques.js";
import type { Vec3 } from "./vecteur.js";

// ————————————————————————————————————————————————————————————— Graine

/** Graine : un entier (gardé sur 32 bits) ou un texte (haché, FNV-1a). */
export type Graine = number | string;

/** Graine ramenée à un entier non signé de 32 bits ; un texte est haché (FNV-1a), un nombre tronqué. */
export function normaliserGraine(graine: Graine): number {
  if (typeof graine === "number") {
    if (!Number.isFinite(graine)) throw new RangeError("Graine : un nombre fini ou un texte.");
    return Math.trunc(graine) >>> 0;
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < graine.length; i++) {
    h ^= graine.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Suite de tirages reproductible. Chaque appel avance l'état ; `etat` permet de reprendre exactement où l'on était. */
export interface Tirage {
  /** Nombre de [0, 1[. */
  suivant(): number;
  /** Nombre de [min, max[. */
  entre(min: number, max: number): number;
  /** Entier de min à max, bornes comprises. */
  entier(min: number, max: number): number;
  /** Un élément de la liste (non vide). */
  choisir<T>(liste: readonly T[]): T;
  /** Copie mélangée de la liste (Fisher-Yates). */
  melanger<T>(liste: readonly T[]): T[];
  /** Élément choisi selon des poids positifs (au moins un poids strictement positif). */
  ponderer<T>(liste: readonly { readonly valeur: T; readonly poids: number }[]): T;
  /** État courant (entier 32 bits) : `creerTirage(etat)` reprend la suite à cet endroit. */
  readonly etat: number;
}

/** Tirage à graine (mulberry32). */
export function creerTirage(graine: Graine): Tirage {
  let a = normaliserGraine(graine);
  const suivant = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const entier = (min: number, max: number): number => {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) throw new RangeError("Tirage : deux entiers, le premier au plus égal au second.");
    return min + Math.floor(suivant() * (max - min + 1));
  };
  return {
    suivant,
    entre: (min, max) => min + suivant() * (max - min),
    entier,
    choisir: (liste) => {
      if (liste.length === 0) throw new RangeError("Tirage : liste vide.");
      return liste[entier(0, liste.length - 1)]!;
    },
    melanger: (liste) => {
      const r = [...liste];
      for (let i = r.length - 1; i > 0; i--) {
        const j = entier(0, i);
        [r[i], r[j]] = [r[j]!, r[i]!];
      }
      return r;
    },
    ponderer: (liste) => {
      if (liste.some((x) => !(x.poids >= 0) || !Number.isFinite(x.poids))) throw new RangeError("Tirage : des poids positifs ou nuls.");
      const total = liste.reduce((s, x) => s + x.poids, 0);
      if (!(total > 0)) throw new RangeError("Tirage : au moins un poids strictement positif.");
      let r = suivant() * total;
      for (const x of liste) {
        if (x.poids === 0) continue;
        r -= x.poids;
        if (r < 0) return x.valeur;
      }
      return liste.filter((x) => x.poids > 0).at(-1)!.valeur;
    },
    get etat() {
      return a;
    },
  };
}

/** Graine d'un élément d'une suite (i-ème objet varié) : indépendante de l'ordre de tirage des autres éléments. */
export function graineDerivee(graine: Graine, i: number): number {
  return normaliserGraine(`${normaliserGraine(graine)}:${i}`);
}

// ————————————————————————————————————————————————————————————— Lois

/** Attracteur : 1 au point, décroît jusqu'à 0 au rayon (au-delà : 0) ; `inverse` retourne la loi. */
export interface LoiAttracteur {
  readonly genre: "attracteur";
  readonly point: Vec3;
  /** Autres points dans le même repère ; le plus influent l’emporte. */
  readonly autres?: readonly Vec3[];
  /** Rayon d'influence en mètres, strictement positif. */
  readonly rayon: number;
  /** Décroissance : linéaire (par défaut) ou douce (lissée aux deux bouts). */
  readonly courbe?: "lineaire" | "douce" | "puissance";
  readonly puissance?: number;
  readonly inverse?: boolean;
}

/**
 * Formule de l'interpréteur des composants dynamiques (aucun code exécuté) ; elle lit `x`, `y`, `z` (mètres), `i` (rang,
 * à partir de 0) et `n` (nombre d'éléments). Le résultat est ramené à [0, 1].
 */
export interface LoiFormule {
  readonly genre: "formule";
  readonly formule: string;
}

/**
 * Image en niveaux de gris posée à plat (plan XY) : `coin` est le coin bas gauche de l'image, `taille` ses dimensions en
 * mètres ; noir = 0, blanc = 1, lecture bilinéaire. Hors de l'image : `dehors` (0 par défaut).
 */
export interface LoiImage {
  readonly genre: "image";
  readonly largeur: number;
  readonly hauteur: number;
  /** Niveaux de gris de 0 à 255, ligne par ligne, de la ligne du haut à celle du bas (ordre d'une image). */
  readonly gris: readonly number[];
  readonly coin: Vec3;
  readonly taille: readonly [number, number];
  readonly dehors?: number;
}

export type LoiVariation = LoiAttracteur | LoiFormule | LoiImage;

/** Élément auquel une loi s'applique : sa position (mètres, repère local) et son rang dans la suite. */
export interface PointVarie {
  readonly position: Vec3;
  readonly i: number;
  readonly n: number;
}

const loisPuissance = (loi: LoiAttracteur) => loi.puissance ?? NaN;
const borner = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t);

/** Contrôle d'une loi avant usage : rend le motif du refus, ou `null`. */
export function controlerLoi(loi: LoiVariation): string | null {
  switch (loi.genre) {
    case "attracteur":
      if (!Number.isFinite(loi.rayon) || loi.rayon <= 0) return "Attracteur : un rayon strictement positif, en mètres.";
      if (![loi.point, ...(loi.autres ?? [])].every((p) => [p.x, p.y, p.z].every(Number.isFinite))) return "Attracteurs : coordonnées finies attendues.";
      if (loi.courbe === "puissance" && (!Number.isFinite(loi.puissance) || loisPuissance(loi) <= 0)) return "Attracteurs : puissance strictement positive attendue.";
      return null;
    case "formule":
      return loi.formule.trim() === "" ? "Formule vide." : null;
    case "image": {
      if (!Number.isInteger(loi.largeur) || !Number.isInteger(loi.hauteur) || loi.largeur < 1 || loi.hauteur < 1) return "Image : largeur et hauteur en pixels, entières et positives.";
      if (loi.gris.length !== loi.largeur * loi.hauteur) return "Image : le nombre de niveaux de gris ne correspond pas à la largeur × la hauteur.";
      if (loi.gris.some((g) => !(g >= 0 && g <= 255))) return "Image : niveaux de gris de 0 à 255.";
      if (!loi.taille.every((x) => Number.isFinite(x) && x > 0)) return "Image : dimensions en mètres strictement positives.";
      return null;
    }
  }
}

/** Valeur de la loi (de 0 à 1) pour un élément. Une loi refusée par `controlerLoi` lève une `RangeError`. */
export function valeurLoi(loi: LoiVariation, p: PointVarie): number {
  const motif = controlerLoi(loi);
  if (motif) throw new RangeError(motif);
  return valeurLoiValide(loi, p);
}

function valeurLoiValide(loi: LoiVariation, p: PointVarie): number {
  switch (loi.genre) {
    case "attracteur": {
      const distance = (a: Vec3) => Math.hypot(p.position.x - a.x, p.position.y - a.y, p.position.z - a.z);
      let d = distance(loi.point);
      for (const a of loi.autres ?? []) d = Math.min(d, distance(a));
      let t = borner(1 - d / loi.rayon);
      if (loi.courbe === "douce") t = t * t * (3 - 2 * t);
      if (loi.courbe === "puissance") t **= loisPuissance(loi);
      return loi.inverse ? 1 - t : t;
    }
    case "formule": {
      const noms: Record<string, number> = { x: p.position.x, y: p.position.y, z: p.position.z, i: p.i, n: p.n };
      const v = evaluerFormule(loi.formule.trim().replace(/^=/, ""), { valeur: (nom) => noms[nom.toLowerCase()] });
      const x = typeof v === "number" ? v : Number(String(v).replace(",", "."));
      if (!Number.isFinite(x)) throw new RangeError(`Formule : un nombre attendu (reçu « ${String(v)} »).`);
      return borner(x);
    }
    case "image": {
      const u = (p.position.x - loi.coin.x) / loi.taille[0];
      const w = (p.position.y - loi.coin.y) / loi.taille[1];
      if (u < 0 || u > 1 || w < 0 || w > 1) return borner(loi.dehors ?? 0);
      // Centre des pixels ; la ligne 0 de l'image est en haut (y maximal).
      const px = Math.min(Math.max(u * loi.largeur - 0.5, 0), loi.largeur - 1);
      const py = Math.min(Math.max((1 - w) * loi.hauteur - 0.5, 0), loi.hauteur - 1);
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const x1 = Math.min(x0 + 1, loi.largeur - 1);
      const y1 = Math.min(y0 + 1, loi.hauteur - 1);
      const g = (x: number, y: number) => loi.gris[y * loi.largeur + x]! / 255;
      const fx = px - x0;
      const fy = py - y0;
      const haut = g(x0, y0) * (1 - fx) + g(x1, y0) * fx;
      const bas = g(x0, y1) * (1 - fx) + g(x1, y1) * fx;
      return borner(haut * (1 - fy) + bas * fy);
    }
  }
}

/** Valeur entre deux bornes selon t (0 → min, 1 → max). */
export const interpoler = (min: number, max: number, t: number): number => min + (max - min) * borner(t);

/** Valeurs d'une loi pour une suite de positions (rangs 0…n-1), entre `min` et `max`. */
export function varierParLoi(loi: LoiVariation, positions: readonly Vec3[], min: number, max: number): number[] {
  if (!positions.length) return [];
  // En particulier pour une image, valider les pixels une seule fois par sélection.
  const motif = controlerLoi(loi);
  if (motif) throw new RangeError(motif);
  return positions.map((position, i) => interpoler(min, max, valeurLoiValide(loi, { position, i, n: positions.length })));
}

/** Valeurs tirées au hasard entre `min` et `max`, une par élément, reproductibles pour une graine (élément par élément). */
export function varierAuHasard(graine: Graine, n: number, min: number, max: number): number[] {
  if (!Number.isInteger(n) || n < 0) throw new RangeError("Nombre d'éléments : un entier positif ou nul.");
  return Array.from({ length: n }, (_, i) => creerTirage(graineDerivee(graine, i)).entre(min, max));
}
