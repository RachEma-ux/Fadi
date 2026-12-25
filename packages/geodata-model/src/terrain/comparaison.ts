/**
 * Comparaison d'un MNT et d'un MNS (GEO-245) : hauteur au-dessus du sol = MNS moins MNT, cellule par cellule, au pas le
 * plus grossier des deux. Logique pure.
 *
 * Règles : aucune conversion entre deux références verticales ; une altitude absente d'un des deux jeux rend la hauteur
 * « non évaluée », jamais zéro ; un MNS sous le MNT est gardé, compté et montré à part, jamais ramené à zéro ; une
 * hauteur ne dit pas de quoi elle est faite (bâtiment, arbre, engin).
 *
 * Deux jeux du même produit se comparent aussi (GWS-421, GWS-450) : écart = jeu comparé moins jeu de départ, lu au même
 * point de la même grille ; mêmes règles, et l'écart ne dit pas lequel des deux est juste.
 */
import type { ReferenceVerticale } from "./catalogue.js";

export type RefusComparaison = "reference-non-declaree" | "references-differentes";

/** Motif pour lequel deux jeux ne se comparent pas, ou `null`. Un code et un libellé seuls ne sont pas rapprochés. */
export function refusComparaison(mnt: ReferenceVerticale, mns: ReferenceVerticale): RefusComparaison | null {
  if (mnt.statut !== "declaree" || mns.statut !== "declaree") return "reference-non-declaree";
  const meme = mnt.code !== null || mns.code !== null ? mnt.code === mns.code : mnt.libelle.trim() === mns.libelle.trim();
  return meme ? null : "references-differentes";
}

/** Hauteur au-dessus du sol (m), négative si le MNS passe sous le MNT ; `null` si une des deux altitudes manque. */
export const hauteurAuDessusDuSol = (mnt: number | null, mns: number | null): number | null =>
  mnt === null || mns === null || !Number.isFinite(mnt) || !Number.isFinite(mns) ? null : mns - mnt;

export interface BilanHauteurs {
  readonly cellules: number;
  readonly comparees: number;
  /** Cellules où le MNS passe sous le MNT, comprises dans `comparees`. */
  readonly sousLeSol: number;
  /** Plus grande hauteur positive ; `null` si aucune. */
  readonly max: number | null;
}

export function bilanHauteurs(hauteurs: readonly (number | null)[]): BilanHauteurs {
  let comparees = 0, sousLeSol = 0, max: number | null = null;
  for (const h of hauteurs) {
    if (h === null) continue;
    comparees++;
    if (h < 0) sousLeSol++;
    else if (max === null || h > max) max = h;
  }
  return { cellules: hauteurs.length, comparees, sousLeSol, max };
}

export interface BilanEcarts {
  readonly cellules: number;
  readonly comparees: number;
  /** Écart moyen, plus petit et plus grand écart, signes gardés ; `null` si rien n'est comparé. */
  readonly moyenne: number | null;
  readonly min: number | null;
  readonly max: number | null;
}

export function bilanEcarts(ecarts: readonly (number | null)[]): BilanEcarts {
  let comparees = 0, somme = 0, min = Infinity, max = -Infinity;
  for (const e of ecarts) {
    if (e === null) continue;
    comparees++; somme += e;
    if (e < min) min = e;
    if (e > max) max = e;
  }
  return comparees ? { cellules: ecarts.length, comparees, moyenne: somme / comparees, min, max } : { cellules: ecarts.length, comparees: 0, moyenne: null, min: null, max: null };
}

/** Bornes des classes d'écart de la carte (m), symétriques : repères de lecture, sans valeur réglementaire. */
export const CLASSES_ECART = [-5, -1, 1, 5] as const;
/** Du bleu (jeu comparé plus bas) au rouge (plus haut) ; le milieu couvre moins de 1 m, dans les deux sens. */
export const PALETTE_ECART = ["#2f5f9e", "#4fa3b5", "#f6f2e4", "#e9a45a", "#8c2a3c"] as const;

const rvba = (teinte: string): [number, number, number, number] => [parseInt(teinte.slice(1, 3), 16), parseInt(teinte.slice(3, 5), 16), parseInt(teinte.slice(5, 7), 16), 255];

/** Couleur RVBA d'un écart ; une borne appartient à la classe la plus éloignée de zéro ; non évalué → transparent. */
export function couleurEcart(e: number | null): [number, number, number, number] {
  if (e === null || !Number.isFinite(e)) return [0, 0, 0, 0];
  return rvba(PALETTE_ECART[e <= -5 ? 0 : e <= -1 ? 1 : e < 1 ? 2 : e < 5 ? 3 : 4]);
}

/** Bornes basses des classes de la carte (m) : repères de lecture, sans valeur réglementaire. */
export const CLASSES_HAUTEUR = [0, 3, 6, 9, 12] as const;
export const PALETTE_HAUTEUR = ["#f6f2e4", "#f2d998", "#e9a45a", "#cd6838", "#8c2a3c"] as const;
/** MNS sous le MNT : bleu, hors de la palette. */
export const COULEUR_SOUS_LE_SOL = "#2a66ad";

/** Couleur RVBA d'une hauteur ; non évaluée → transparent. */
export function couleurHauteur(h: number | null): [number, number, number, number] {
  if (h === null || !Number.isFinite(h)) return [0, 0, 0, 0];
  let teinte: string = COULEUR_SOUS_LE_SOL;
  if (h >= 0) CLASSES_HAUTEUR.forEach((borne, i) => { if (h >= borne) teinte = PALETTE_HAUTEUR[i]!; });
  return rvba(teinte);
}

/** Au plus 250 000 cellules comparées, et 4 millions lues dans le jeu le plus fin : au-delà, le calcul occuperait le serveur. */
export const LIMITES_COMPARAISON = Object.freeze({ cellules: 250_000, cellulesFines: 4_000_000 });

/** Grille de comparaison d'une zone, au pas le plus grossier ; `null` si la zone est trop grande : jamais un pas plus grossier en silence. */
export function grilleComparaison(largeurM: number, hauteurM: number, pasMnt: number, pasMns: number): { readonly pas: number; readonly colonnes: number; readonly lignes: number } | null {
  const pas = Math.max(pasMnt, pasMns), fin = Math.min(pasMnt, pasMns);
  if (!(largeurM > 0 && hauteurM > 0 && fin > 0)) return null;
  const colonnes = Math.max(1, Math.round(largeurM / pas)), lignes = Math.max(1, Math.round(hauteurM / pas));
  const n = colonnes * lignes;
  return n > LIMITES_COMPARAISON.cellules || n * (pas / fin) ** 2 > LIMITES_COMPARAISON.cellulesFines ? null : { pas, colonnes, lignes };
}

/** Plus petit zoom Web Mercator où un pixel de tuile (256) couvre au plus quatre cellules du jeu le plus fin. */
export function zoomMinimalHauteur(latitude: number, pasMnt: number, pasMns: number): number {
  const pixel0 = (2 * Math.PI * 6378137 * Math.cos((latitude * Math.PI) / 180)) / 256;
  return Math.min(22, Math.max(0, Math.ceil(Math.log2(pixel0 / (4 * Math.min(pasMnt, pasMns))))));
}
