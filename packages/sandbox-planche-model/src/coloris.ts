/**
 * (F12, lot 7b, maquette f12-lot7d) Coloris d'une matière texturée : une nouvelle matière qui partage l'image de la
 * matière d'origine (même empreinte, aucun poids en plus) et porte trois réglages appliqués au rendu de la texture :
 * teinte (−180 à 180 °), saturation et luminosité (0 à 200 %).
 *
 * Les réglages suivent les fonctions de filtre CSS `hue-rotate()`, `saturate()` et `brightness()` (Filter Effects,
 * matrices de couleur), dans cet ordre et en sRGB : la vue 3D (nuanceur) et les vignettes (filtre CSS) dessinent le même
 * coloris. Aucune valeur n'est proposée : les curseurs partent du neutre (0 °, 100 %, 100 %), qui ne change rien.
 * Modèle pur, sans DOM.
 */

import type { Materiau } from "./annotations.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";

/** Réglages d'un coloris. `couleurOrigine` : couleur de la matière d'origine, d'où est tirée la couleur du coloris. */
export interface Coloris {
  /** Rotation de teinte, en degrés, de −180 à 180. */
  readonly teinte: number;
  /** Saturation, en %, de 0 à 200 (100 = inchangée). */
  readonly saturation: number;
  /** Luminosité, en %, de 0 à 200 (100 = inchangée). */
  readonly luminosite: number;
  /** Couleur (#rrggbb) de la matière dont l'image est partagée, avant tout coloris. */
  readonly couleurOrigine: string;
}

/** Bornes des réglages (constantes de dessin, maquette f12-lot7d). */
export const BORNES_COLORIS = {
  teinte: { min: -180, max: 180 },
  saturation: { min: 0, max: 200 },
  luminosite: { min: 0, max: 200 },
} as const;

export type ReglageColoris = keyof typeof BORNES_COLORIS;
export const REGLAGES_COLORIS: readonly ReglageColoris[] = ["teinte", "saturation", "luminosite"];

const RE_COULEUR = /^#[0-9a-fA-F]{6}$/;
const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const dans = (x: unknown, r: { min: number; max: number }): x is number => fini(x) && x >= r.min && x <= r.max;

/** Relit des réglages de coloris (Planche relue, delta) ; `null` s'ils sont illisibles ou hors bornes. */
export function lireColoris(x: unknown): Coloris | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (Object.keys(o).some((k) => !["teinte", "saturation", "luminosite", "couleurOrigine"].includes(k))) return null;
  const { teinte, saturation, luminosite, couleurOrigine } = o;
  if (!dans(teinte, BORNES_COLORIS.teinte) || !dans(saturation, BORNES_COLORIS.saturation) || !dans(luminosite, BORNES_COLORIS.luminosite)) return null;
  if (typeof couleurOrigine !== "string" || !RE_COULEUR.test(couleurOrigine)) return null;
  return { teinte, saturation, luminosite, couleurOrigine: couleurOrigine.toLowerCase() };
}

/** Un coloris neutre (0 °, 100 %, 100 %) ne change rien au rendu. */
export function colorisNeutre(c: Pick<Coloris, ReglageColoris>): boolean {
  return c.teinte === 0 && c.saturation === 100 && c.luminosite === 100;
}

/** Matrice 3 × 3 (lignes) de `hue-rotate(θ)` (Filter Effects, feColorMatrix type="hueRotate"). */
function matriceTeinte(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}

/** Matrice 3 × 3 (lignes) de `saturate(s)` (Filter Effects, feColorMatrix type="saturate"). */
function matriceSaturation(pourcent: number): number[] {
  const s = pourcent / 100;
  return [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s,
  ];
}

/** Les deux matrices du coloris (teinte puis saturation) et le facteur de luminosité, pour la vue (nuanceur). */
export function matricesColoris(c: Pick<Coloris, ReglageColoris>): { readonly teinte: readonly number[]; readonly saturation: readonly number[]; readonly luminosite: number } {
  return { teinte: matriceTeinte(c.teinte), saturation: matriceSaturation(c.saturation), luminosite: c.luminosite / 100 };
}

const borner = (x: number) => Math.min(1, Math.max(0, x));
const produit = (m: readonly number[], v: readonly number[]) => [0, 1, 2].map((i) => borner(m[3 * i]! * v[0]! + m[3 * i + 1]! * v[1]! + m[3 * i + 2]! * v[2]!));

/** Applique le coloris à une couleur sRGB (composantes 0 à 1), comme la chaîne de filtres CSS (bornée à chaque étape). */
export function appliquerColorisRvb(rvb: readonly number[], c: Pick<Coloris, ReglageColoris>): number[] {
  const m = matricesColoris(c);
  return produit(m.saturation, produit(m.teinte, rvb)).map((x) => borner(x * m.luminosite));
}

/** Applique le coloris à une couleur #rrggbb (couleur du coloris : vue sans texture, plans). */
export function appliquerColoris(hex: string, c: Pick<Coloris, ReglageColoris>): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const rvb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
  return `#${appliquerColorisRvb(rvb, c).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** Filtre CSS équivalent (vignettes de l'interface). */
export function filtreCssColoris(c: Pick<Coloris, ReglageColoris>): string {
  return `hue-rotate(${c.teinte}deg) saturate(${c.saturation}%) brightness(${c.luminosite}%)`;
}

export type ResultatColoris = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: "source" | "nom" | "nom-pris" | "reglages" | "neutre" };

const NOM_MAX = 80;

/**
 * « Décliner un coloris » : crée, en un pas, une matière qui partage la texture de `idSource` (même empreinte : aucune
 * image nouvelle) avec les trois réglages. La couleur du coloris est celle de la matière d'origine passée par les mêmes
 * réglages ; décliner un coloris d'un coloris repart de la couleur d'origine (les réglages s'appliquent toujours à
 * l'image partagée). Ni paramètres ni hachure ne sont copiés : la matière d'origine reste la seule à les porter.
 */
/** Nom déjà porté par une matière du modèle (espaces de bord retirés, sans tenir compte de la casse). */
export function nomMatierePris(m: Modele, nom: string): boolean {
  const n = nom.trim().toLocaleLowerCase("fr");
  return Object.values(m.annotations?.materiaux ?? {}).some((x) => x.nom.trim().toLocaleLowerCase("fr") === n);
}

/**
 * `apercu` : le nom n'est contrôlé que contre le vide (l'aperçu n'écrit rien) ; à la création, un nom déjà porté par une
 * matière du modèle est refusé (« nom-pris »).
 */
export function declinerColoris(m: Modele, idSource: Id, nom: string, reglages: Pick<Coloris, ReglageColoris>, o: { readonly apercu?: boolean } = {}): ResultatColoris {
  const source = m.annotations?.materiaux[idSource];
  if (!source?.texture) return { ok: false, erreur: "source" };
  const n = nom.trim();
  if (!n || n.length > NOM_MAX) return { ok: false, erreur: "nom" };
  if (!o.apercu && nomMatierePris(m, n)) return { ok: false, erreur: "nom-pris" };
  const origine = source.coloris?.couleurOrigine ?? (RE_COULEUR.test(source.couleur) ? source.couleur.toLowerCase() : null);
  const c = origine ? lireColoris({ teinte: reglages.teinte, saturation: reglages.saturation, luminosite: reglages.luminosite, couleurOrigine: origine }) : null;
  if (!c) return { ok: false, erreur: "reglages" };
  if (colorisNeutre(c)) return { ok: false, erreur: "neutre" };
  let id: Id = "";
  const modele = modifierAnnotations(m, (a, gen) => {
    id = gen("m");
    const mat: Materiau = { id, nom: n, couleur: appliquerColoris(c.couleurOrigine, c), texture: source.texture!, coloris: c, ...(source.surface ? { surface: source.surface } : {}) };
    a.materiaux[id] = mat;
  }).modele;
  return { ok: true, modele, id };
}
