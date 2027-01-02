/**
 * B21 (F5-008) : affichage peu à peu d'un très gros arbre (Navigateur après un import 3D).
 * Logique pure : combien de lignes montrer. La recherche et les filtres portent toujours sur l'arbre entier ;
 * seules les lignes rendues sont limitées, et une ligne choisie est toujours rendue.
 */

/** Lignes rendues dès l'ouverture, puis ajoutées par tranche à chaque pause du navigateur. */
export const PREMIERES_LIGNES = 150;
export const LIGNES_PAR_TRANCHE = 150;

/** Limite de la tranche suivante, sans dépasser le total. */
export function limiteSuivante(limite: number, total: number, pas: number = LIGNES_PAR_TRANCHE): number {
  return Math.min(total, Math.max(limite, 0) + Math.max(pas, 1));
}

/**
 * Lignes requises (sélection, renommage, menu) situées au-delà de la limite : chacune est rendue tout de suite, à sa
 * place dans l'ordre de l'arbre, précédée du nombre de lignes pas encore affichées depuis la ligne rendue précédente.
 * Le début de l'arbre reste rendu peu à peu : une ligne choisie tout au bout ne force pas le rendu de tout l'arbre.
 */
export function requisesHorsLimite(limite: number, total: number, indexRequis: Iterable<number>): { index: number; ecart: number }[] {
  const base = Math.min(total, Math.max(limite, 0));
  const hors = [...new Set(indexRequis)].filter((i) => Number.isInteger(i) && i >= base && i < total).sort((a, b) => a - b);
  let precedent = base;
  return hors.map((index) => {
    const r = { index, ecart: index - precedent };
    precedent = index + 1;
    return r;
  });
}
