/**
 * État du Plan de coupe (F08, lot 2) tenu par la Planche sans charger le panneau, chargé à la demande (règle 3).
 */
import type { DecoupeMatiere, GenreCoupe } from "@parcours/sandbox-planche-model";
import { type CleMessage, t } from "../messages";

/** Libellé d'une suite de coupes (« 1 refente », « 2 à 5 tronçonnages »), traduit. */
export function texteSuiteCoupes(de: number, a: number, genre: GenreCoupe): string {
  return de === a ? t(`planche.decoupe.coupe.${genre}` as CleMessage, { numero: String(de) }) : t(`planche.decoupe.coupes.${genre}` as CleMessage, { de: String(de), a: String(a) });
}

/** Réglages du panneau (état d'interface) : trait de scie saisi, matière et format affichés. */
export interface ReglagesDecoupe {
  readonly trait: string;
  readonly matiere: string | null;
  readonly format: number;
}
export const REGLAGES_DECOUPE_DEFAUT: ReglagesDecoupe = { trait: "", matiere: null, format: 0 };

/** Clé d'une matière dans le résultat (sans matière = chaîne vide). */
export const cleMatiere = (d: DecoupeMatiere) => d.materiau ?? "";

/** Matière affichée : celle choisie si elle a un plan, sinon la première qui en a un. */
export function matiereAffichee(decoupes: readonly DecoupeMatiere[] | null, choisie: string | null): DecoupeMatiere | null {
  const avecPlan = (decoupes ?? []).filter((d) => d.formats.length > 0);
  return avecPlan.find((d) => cleMatiere(d) === choisie) ?? avecPlan[0] ?? null;
}

