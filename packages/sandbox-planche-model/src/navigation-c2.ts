/** Navigation discrète commune aux scènes C2 et aux cartes de récit. */
export function commandeNavigationC2(touche: string) {
  switch (touche) {
    case "Home": return "debut";
    case "End": return "fin";
    case "ArrowRight": case "ArrowDown": case "PageDown": case " ": return "suivant";
    case "ArrowLeft": case "ArrowUp": case "PageUp": return "precedent";
    default: return null;
  }
}

/** Même commande C2, exprimée en progression du plan de vol ou en index de carte. */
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
