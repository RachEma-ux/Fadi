/**
 * Réglages du panneau « Débit » (extension « Bois et menuiserie ») : à part du panneau, pour que la Planche les tienne
 * sans charger le panneau lui-même, chargé à la demande (proposition du 25 novembre 2026, règle 3).
 */
import type { ColonneDebit, ColonnePanneau } from "@parcours/sandbox-planche-model";

export interface ReglagesDebit {
  readonly portee: "tout" | "selection";
  readonly prefixe: string;
  readonly depart: string;
  readonly masseVolumique: string;
  readonly sourceMasse: string;
  readonly tri: { readonly colonne: ColonneDebit; readonly sens: 1 | -1 } | null;
  /** (F08, lot 1) Onglet ouvert : Profilés (lot L14) ou Panneaux ; Renuméroter, Étiquettes et l'export agissent sur lui. */
  readonly onglet: "profiles" | "panneaux" | "assemblages";
  readonly triPanneaux: { readonly colonne: ColonnePanneau; readonly sens: 1 | -1 } | null;
}
export const REGLAGES_DEBIT_DEFAUT: ReglagesDebit = { portee: "tout", prefixe: "P", depart: "1", masseVolumique: "", sourceMasse: "", tri: null, onglet: "profiles", triPanneaux: null };
