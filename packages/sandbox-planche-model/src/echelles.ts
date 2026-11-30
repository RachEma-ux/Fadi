/**
 * Échelles des feuilles (C2, volet D, étape D1a : D7-F11-063, -204, -033, -062, -149). Pur : ni React, ni DOM.
 *
 * - L'échelle est une donnée : série normalisée de 1:1 à 1:5000 et agrandissements 2:1, 5:1, 10:1 ; une échelle hors
 *   série reste possible (l'interface demande une confirmation). Le libellé « 1:100 » est toujours généré.
 * - Table des échelles du gabarit d'agence : pour une échelle, unité de cote, précision et plumes (coupé, vu, caché).
 *   Fadi n'en fournit aucune valeur : une échelle sans ligne garde les traits et les cotes d'origine.
 * - Hauteurs de texte en mm papier dans la série ISO 3098.
 * - Symboles à taille papier : échelle graphique graduée d'après l'échelle, nord vrai d'après l'Emplacement.
 */
import type { FormatCote, ReglagesPlanche } from "./annotations.js";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { type Modele, modifierAnnotations } from "./geometrie-libre.js";

/**
 * Série normalisée (dénominateurs) : une valeur inférieure à 1 est un agrandissement (0,5 = 2:1). Ordre croissant du
 * dénominateur, du plus grand agrandissement à la plus petite échelle.
 */
export const ECHELLES_NORMALISEES: readonly number[] = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
/** Bornes d'une échelle hors série : de 10:1 à 1:10 000. */
export const BORNES_ECHELLE = { min: 0.1, max: 10000 } as const;
/** Hauteurs nominales des textes (mm papier), série ISO 3098-1. */
export const HAUTEURS_ISO_3098: readonly number[] = [1.8, 2.5, 3.5, 5, 7];
/** Hauteurs d'origine des feuilles : titres des vues 3,5 mm, textes de cote 2,5 mm. */
export const TEXTES_DEFAUT = { titres: 3.5, cotes: 2.5 } as const;
/** Lignes de la table des échelles au plus. */
export const LIGNES_ECHELLES_MAX = 20;
/** Bornes d'une plume (mm papier). */
export const BORNES_PLUME = { min: 0.05, max: 2 } as const;
const FORMATS_COTE: readonly FormatCote[] = ["metres", "metres-mm", "centimetres"];

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const presqueEntier = (v: number) => Math.abs(v - Math.round(v)) < 1e-9;

/** Échelle acceptée : finie, dans les bornes, dénominateur entier ou agrandissement entier (2:1, 4:1…). */
export function echelleValide(e: unknown): e is number {
  return fini(e) && e >= BORNES_ECHELLE.min - 1e-12 && e <= BORNES_ECHELLE.max && (presqueEntier(e) || presqueEntier(1 / e));
}

/** L'échelle appartient à la série normalisée (sinon l'interface demande une confirmation). */
export function echelleNormalisee(e: number): boolean {
  return ECHELLES_NORMALISEES.some((x) => Math.abs(x - e) < 1e-9);
}

/** Libellé généré : « 1:100 », « 1:1 », « 2:1 » (agrandissement). */
export function libelleEchelle(e: number): string {
  if (e < 1 - 1e-9) return `${Math.round(1 / e)}:1`;
  return `1:${Math.round(e)}`;
}

/** Lecture d'une saisie « 1:75 », « 75 », « 1/75 », « 4:1 » ; `null` si illisible ou hors bornes. */
export function lireLibelleEchelle(texte: string): number | null {
  const t = texte.trim().replace(/\s+/g, "");
  const r = /^(\d+(?:[.,]\d+)?)(?:[:/](\d+(?:[.,]\d+)?))?$/.exec(t);
  if (!r) return null;
  const a = Number(r[1]!.replace(",", "."));
  const b = r[2] !== undefined ? Number(r[2].replace(",", ".")) : undefined;
  const e = b === undefined ? a : a === 0 ? NaN : b / a;
  return echelleValide(e) ? (presqueEntier(e) ? Math.round(e) : 1 / Math.round(1 / e)) : null;
}

// ————————————————————————————————————————————————————————————— Table des échelles

export interface PlumesEchelle {
  readonly coupe: number;
  readonly vu: number;
  readonly cache: number;
}
/** Ligne de la table des échelles (gabarit d'agence) : tout est saisi, rien n'est fourni par Fadi. */
export interface LigneEchelle {
  readonly echelle: number;
  /** Unité des cotes des fenêtres à cette échelle. */
  readonly format: FormatCote;
  /** Décimales affichées (format « metres »), de 0 à 4. */
  readonly precision: number;
  /** Épaisseurs des traits (mm papier). */
  readonly plumes: PlumesEchelle;
}
export type ErreurTableEchelles = "echelle" | "format" | "precision" | "plume" | "doublon" | "limite";

const plumeValide = (v: unknown) => fini(v) && v >= BORNES_PLUME.min && v <= BORNES_PLUME.max;

/** Erreur d'une ligne, ou `null`. */
export function verifierLigneEchelle(l: LigneEchelle): ErreurTableEchelles | null {
  if (!echelleValide(l.echelle)) return "echelle";
  if (!FORMATS_COTE.includes(l.format)) return "format";
  if (!(Number.isInteger(l.precision) && l.precision >= 0 && l.precision <= 4)) return "precision";
  if (typeof l.plumes !== "object" || l.plumes === null || ![l.plumes.coupe, l.plumes.vu, l.plumes.cache].every(plumeValide)) return "plume";
  return null;
}

/** Erreur d'une table, ou `null` : lignes valides, une échelle au plus une fois, LIGNES_ECHELLES_MAX lignes au plus. */
export function verifierTableEchelles(lignes: readonly LigneEchelle[]): ErreurTableEchelles | null {
  if (lignes.length > LIGNES_ECHELLES_MAX) return "limite";
  for (const l of lignes) {
    const e = verifierLigneEchelle(l);
    if (e) return e;
  }
  const vues = new Set(lignes.map((l) => libelleEchelle(l.echelle)));
  return vues.size === lignes.length ? null : "doublon";
}

/** Table reçue (document, delta, gabarit) : jamais crue sur parole. */
export function estTableEchelles(v: unknown): v is readonly LigneEchelle[] {
  if (!Array.isArray(v)) return false;
  if (!v.every((l) => typeof l === "object" && l !== null && !Array.isArray(l) && typeof (l as Record<string, unknown>)["plumes"] === "object")) return false;
  return verifierTableEchelles(v as LigneEchelle[]) === null;
}

/** Copie propre d'une ligne (champs connus seulement), triée par échelle. */
function nettoyer(lignes: readonly LigneEchelle[]): LigneEchelle[] {
  return lignes
    .map((l) => ({ echelle: l.echelle, format: l.format, precision: l.precision, plumes: { coupe: l.plumes.coupe, vu: l.plumes.vu, cache: l.plumes.cache } }))
    .sort((a, b) => a.echelle - b.echelle);
}

/** Règle la table des échelles de la Planche (un pas) ; une table vide retire le réglage. */
export function reglerTableEchelles(m: Modele, lignes: readonly LigneEchelle[]): { readonly ok: true; readonly modele: Modele } | { readonly ok: false; readonly erreur: ErreurTableEchelles } {
  const e = verifierTableEchelles(lignes);
  if (e) return { ok: false, erreur: e };
  const propre = nettoyer(lignes);
  const modele = modifierAnnotations(m, (a) => {
    const { echellesAgence: _ancienne, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
    a.reglages = (propre.length ? { ...reste, echellesAgence: propre } : reste) as ReglagesPlanche;
  }).modele;
  return { ok: true, modele };
}

/** Ligne de la table pour une échelle, ou `undefined` (traits et cotes d'origine). */
export function ligneDeLEchelle(m: Modele, echelle: number): LigneEchelle | undefined {
  return m.annotations?.reglages?.echellesAgence?.find((l) => Math.abs(l.echelle - echelle) < 1e-9);
}

/** Hauteur de texte acceptée (série ISO 3098). */
export function hauteurIso3098(v: unknown): v is number {
  return fini(v) && HAUTEURS_ISO_3098.some((h) => Math.abs(h - v) < 1e-9);
}

// ————————————————————————————————————————————————————————————— Symboles à taille papier

export interface EchelleGraphiquePapier {
  /** Longueur réelle représentée (m). */
  readonly longueur: number;
  /** Longueur sur le papier (mm). */
  readonly papier: number;
  /** Graduations réelles (m), de 0 à `longueur`. */
  readonly graduations: readonly number[];
}

/** Longueur papier visée au plus pour l'échelle graphique (mm). */
export const ECHELLE_GRAPHIQUE_MAX = 60;

/**
 * Échelle graphique d'une fenêtre : la plus grande longueur « ronde » (1, 2 ou 5 × 10ⁿ m) qui tient dans
 * ECHELLE_GRAPHIQUE_MAX mm de papier (elle en mesure alors plus de 24) ; 5 graduations pour 1 et 5, 4 pour 2.
 */
export function echelleGraphiquePapier(echelle: number): EchelleGraphiquePapier {
  const reelMax = (ECHELLE_GRAPHIQUE_MAX * echelle) / 1000;
  const p = Math.pow(10, Math.floor(Math.log10(reelMax)));
  let chiffre = 1;
  for (const c of [5, 2, 1])
    if (c * p <= reelMax * (1 + 1e-9)) {
      chiffre = c;
      break;
    }
  const longueur = arrondir(chiffre * p);
  const parts = chiffre === 2 ? 4 : 5;
  const graduations = Array.from({ length: parts + 1 }, (_v, i) => arrondir((longueur * i) / parts));
  return { longueur, papier: arrondir((longueur * 1000) / echelle), graduations };
}
const arrondir = (v: number) => Math.round(v * 1e9) / 1e9;

/** Graduation lisible (« 0 », « 2,5 », « 5 m » pour la dernière). */
export function texteGraduation(v: number, sep: "." | ",", derniere: boolean): string {
  const t = String(arrondir(v)).replace(".", sep);
  return derniere ? `${t} m` : t;
}
