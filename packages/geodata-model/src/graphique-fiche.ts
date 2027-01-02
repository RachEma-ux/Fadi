/**
 * Graphique d'un tableau de ventilation de la fiche territoriale (modalité × milieu × sexe) : pyramide des âges quand
 * les modalités sont des tranches d'âge déclinées par sexe, barres horizontales sinon. Logique pure, indépendante de
 * React et du DOM.
 *
 * Interface ≠ base de données (D-GD-29) : aucune valeur ni aucun libellé de modalité n'est écrit ici ; la forme se lit
 * dans la structure du tableau (colonnes présentes, libellés des modalités reçus de la base). Une cellule absente reste
 * absente (« Non évaluée » dans le graphique), jamais zéro.
 */
import { MILIEUX, type Milieu, type Sexe } from "./dimensions.js";

export interface CelluleGraphiable { readonly valeur: number | null }
export interface TableauGraphiable {
  readonly colonnes: readonly { readonly milieu: Milieu; readonly sexe: Sexe }[];
  readonly lignes: readonly { readonly modalite: string | null; readonly cellules: readonly (CelluleGraphiable | null)[] }[];
}

export type FormeGraphiqueFiche =
  /** Indices des colonnes Masculin et Féminin du milieu choisi ; tranches dans l'ordre reçu (la plus jeune d'abord). */
  | { readonly type: "pyramide"; readonly milieu: Milieu; readonly masculin: number; readonly feminin: number }
  /** Indices des colonnes du milieu choisi (Ensemble, Masculin, Féminin présents), une barre par modalité et colonne. */
  | { readonly type: "barres"; readonly milieu: Milieu; readonly series: readonly number[] };

/** Tranche d'âge telle que publiée : « 0-4 ans », « 75 ans ou plus », « moins de 15 ans »… */
const TRANCHE_AGE = /^\s*(moins de\s+)?\d+(\s*[-–à]\s*\d+)?\s+ans?\b/i;
/** Nombre minimal de tranches pour qu'une pyramide ait un sens (sinon : barres). */
export const TRANCHES_MIN_PYRAMIDE = 5;

export const estTrancheAge = (modalite: string | null): boolean => modalite !== null && TRANCHE_AGE.test(modalite);

const valeur = (c: CelluleGraphiable | null | undefined) => (c && c.valeur !== null && Number.isFinite(c.valeur) ? c.valeur : null);

/**
 * Milieux à proposer dans le graphique, dans l'ordre Ensemble, Urbain, Rural : un milieu dont toutes les valeurs sont
 * celles d'un milieu déjà retenu n'est pas répété (commune entièrement rurale : Ensemble = Rural, un seul graphique),
 * ni un milieu sans aucune valeur.
 */
export function milieuxGraphique(t: TableauGraphiable): Milieu[] {
  const retenus: { milieu: Milieu; cle: string }[] = [];
  for (const m of MILIEUX) {
    const cols = t.colonnes.map((c, k) => (c.milieu === m ? k : -1)).filter((k) => k >= 0);
    if (!cols.length) continue;
    const vals = t.lignes.flatMap((l) => cols.map((k) => valeur(l.cellules[k])));
    if (vals.every((v) => v === null)) continue;
    const cle = cols.map((k) => t.colonnes[k]!.sexe).join(",") + "|" + vals.map((v) => (v === null ? "" : String(v))).join(",");
    if (retenus.some((r) => r.cle === cle)) continue;
    retenus.push({ milieu: m, cle });
  }
  return retenus.map((r) => r.milieu);
}

/**
 * Forme du graphique d'un tableau pour un milieu ; null quand un graphique n'apporte rien (moins de deux modalités,
 * aucune valeur) : le tableau reste alors la seule vue.
 */
export function formeGraphiqueFiche(t: TableauGraphiable, milieu: Milieu): FormeGraphiqueFiche | null {
  if (t.lignes.length < 2) return null;
  const cols = t.colonnes.map((c, k) => (c.milieu === milieu ? k : -1)).filter((k) => k >= 0);
  if (!cols.length || t.lignes.every((l) => cols.every((k) => valeur(l.cellules[k]) === null))) return null;
  const masculin = cols.find((k) => t.colonnes[k]!.sexe === "masculin");
  const feminin = cols.find((k) => t.colonnes[k]!.sexe === "feminin");
  if (masculin !== undefined && feminin !== undefined && t.lignes.length >= TRANCHES_MIN_PYRAMIDE && t.lignes.every((l) => estTrancheAge(l.modalite))) {
    return { type: "pyramide", milieu, masculin, feminin };
  }
  return { type: "barres", milieu, series: cols };
}

/** Plus grande valeur présente parmi les colonnes données (échelle commune aux deux côtés d'une pyramide) ; 0 sans valeur. */
export function maximumColonnes(t: TableauGraphiable, colonnes: readonly number[]): number {
  return t.lignes.reduce((m, l) => colonnes.reduce((n, k) => Math.max(n, valeur(l.cellules[k]) ?? 0), m), 0);
}
