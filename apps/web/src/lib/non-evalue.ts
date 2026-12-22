/**
 * Valeur absente à l'écran : un champ vidé reste vide et ce qui en dépend est « Non évalué », jamais 0. La somme des
 * lignes connues se dit à part, comme partielle ; elle ne remplace pas le total.
 */
import { accord } from "@parcours/atelier-model";
import { NON_EVALUE } from "@parcours/domain-model";

/** Nombre tel qu'un champ de saisie le porte : vide quand il n'est pas évalué. */
export const texteSaisi = (v: number | null | undefined): string => (v === null || v === undefined ? "" : String(v));

export const ouNonEvalue = (v: number | null | undefined, ecrire: (v: number) => string): string => (v === null || v === undefined ? NON_EVALUE : ecrire(v));

/** `connu` : la somme des lignes évaluées, unité comprise. */
export const textePartiel = (nonEvalues: number, connu: string): string => `partiel : ${accord(nonEvalues, "non évalué", "non évalués")}, ${connu} connus`;

/** Nombre saisi (virgule ou point) ; `null` si la case est vide ou illisible. `Number("")` rendrait 0, une valeur inventée. */
export const lireNombre = (v: string): number | null => {
  const texte = v.trim().replace(",", ".");
  const n = Number(texte);
  return texte !== "" && Number.isFinite(n) ? n : null;
};
