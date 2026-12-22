import type { ChampRegulier } from "./analytique-environnement.js";

type EmpriseGrille = Pick<ChampRegulier, "x0" | "y0" | "dx" | "dy"> & { xmax: number; ymax: number };

const coordonneeNoeud = (origine: number, pas: number, indice: number) => origine + indice * pas;

function empriseRepresentable(g: EmpriseGrille): boolean {
  return [g.x0, g.y0, g.xmax, g.ymax, g.xmax - g.x0, g.ymax - g.y0].every(Number.isFinite)
    && g.x0 < g.xmax && g.y0 < g.ymax;
}

function axeResoluble(origine: number, pas: number, dernier: number, borne: number): boolean {
  if (!Number.isSafeInteger(dernier) || dernier < 1 || !Number.isFinite(pas) || pas <= 0) return false;
  if (dernier === 1) return true; // Les deux seules bornes ont déjà été vérifiées.
  // Les erreurs d’arrondi entre deux nœuds successifs ne doivent pas pouvoir absorber un pas.
  const erreurProduit = Number.EPSILON * (dernier * pas);
  const erreurSomme = Number.EPSILON * Math.max(Math.abs(origine), Math.abs(borne));
  return pas > erreurProduit + erreurSomme + Number.MIN_VALUE;
}

export function empriseGrille(g: Pick<ChampRegulier, "width" | "height" | "x0" | "y0" | "dx" | "dy">): EmpriseGrille | null {
  const emprise = {
    x0: g.x0, y0: g.y0, dx: g.dx, dy: g.dy,
    xmax: coordonneeNoeud(g.x0, g.dx, g.width - 1),
    ymax: coordonneeNoeud(g.y0, g.dy, g.height - 1),
  };
  return empriseRepresentable(emprise)
    && axeResoluble(g.x0, g.dx, g.width - 1, emprise.xmax)
    && axeResoluble(g.y0, g.dy, g.height - 1, emprise.ymax) ? emprise : null;
}

export function contientPointGrille(g: EmpriseGrille, x: number, y: number): boolean {
  return empriseRepresentable(g) && Number.isFinite(x) && Number.isFinite(y)
    && x >= g.x0 && x <= g.xmax && y >= g.y0 && y <= g.ymax;
}

interface CelluleAxe {
  indice: number;
  poids: readonly [number, number];
  support: readonly [boolean, boolean];
}

function cellulePhysique(coord: number, indice: number, gauche: number, droite: number): CelluleAxe {
  const largeur = droite - gauche;
  return {
    indice,
    poids: [(droite - coord) / largeur, (coord - gauche) / largeur],
    support: [coord < droite, coord > gauche],
  };
}

/** Pour un point déjà admis dans l’emprise physique finie et strictement croissante de cet axe. */
export function celluleGrille(coord: number, origine: number, pas: number, dernier: number, borne: number): CelluleAxe {
  if (coord === origine) return { indice: 0, poids: [1, 0], support: [true, false] };
  if (coord === borne) return { indice: dernier - 1, poids: [0, 1], support: [false, true] };

  const position = Math.min(dernier, Math.max(0, (coord - origine) / pas));
  const indice = Math.min(Math.floor(position), dernier - 1);
  const gauche = coordonneeNoeud(origine, pas, indice);
  const droite = coordonneeNoeud(origine, pas, indice + 1);
  if (coord >= gauche && coord <= droite) {
    const apres = position - indice;
    if (coord > gauche && coord < droite && apres > 0 && apres < 1) {
      return { indice, poids: [1 - apres, apres], support: [true, true] };
    }
    return cellulePhysique(coord, indice, gauche, droite);
  }

  // Le quotient peut franchir un nœud. Rechercher les deux bornes physiques qui entourent le point.
  let i = 0;
  let j = dernier;
  while (j - i > 1) {
    const milieu = i + Math.floor((j - i) / 2);
    if (coordonneeNoeud(origine, pas, milieu) <= coord) i = milieu;
    else j = milieu;
  }
  return cellulePhysique(coord, i, coordonneeNoeud(origine, pas, i), coordonneeNoeud(origine, pas, j));
}
