/**
 * Navigation discrète C2 du récit de Studio 05 (ASP-L13a/L13b). Copie locale, pure, de la table de
 * `@parcours/sandbox-planche-model` (navigation-c2.ts) : Studio n'importe pas le modèle du Sandbox (AX18, AX19).
 * Le test `navigation-c2.test.ts` vérifie que les deux tables restent identiques, touche par touche.
 * Flèches droite / bas, Page bas et Espace = suivant ; flèches gauche / haut, Page haut = précédent ; Début = premier ;
 * Fin = dernier.
 */
export type CommandeNavigationC2 = "debut" | "fin" | "suivant" | "precedent";

export function commandeNavigationC2(touche: string): CommandeNavigationC2 | null {
  switch (touche) {
    case "Home": return "debut";
    case "End": return "fin";
    case "ArrowRight": case "ArrowDown": case "PageDown": case " ": return "suivant";
    case "ArrowLeft": case "ArrowUp": case "PageUp": return "precedent";
    default: return null;
  }
}

/** `voisin` donne la destination du pas suivant (+1) ou précédent (-1), ou `null` s'il n'y en a pas. */
export function destinationC2(touche: string, premier: number, dernier: number,
  voisin: (sens: -1 | 1) => number | null): number | null {
  switch (commandeNavigationC2(touche)) {
    case "debut": return premier;
    case "fin": return dernier;
    case "suivant": return voisin(1);
    case "precedent": return voisin(-1);
    default: return null;
  }
}
