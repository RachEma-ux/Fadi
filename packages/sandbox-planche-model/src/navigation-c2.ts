/**
 * Navigation discrète C2, commune au lecteur de présentation de la Planche et au récit de Studio 05 (ASP-L13a).
 * Studio en garde une copie locale (apps/web/src/lib/contrats-projet/navigation-c2.ts, AX18) : tout changement ici
 * s'y reporte, sous peine d'échec de son test de parité.
 * Pure : une touche devient une commande, puis une destination exprimée dans l'unité de l'appelant (progression du
 * plan de vol pour le lecteur, index de carte pour le récit). Flèches droite / bas, Page bas et Espace = suivant ;
 * flèches gauche / haut, Page haut = précédent ; Début = premier ; Fin = dernier.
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
