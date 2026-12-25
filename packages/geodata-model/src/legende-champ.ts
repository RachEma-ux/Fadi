/**
 * Légende d'un champ environnemental (E57) : une seule échelle pour TOUS les pas, donc la même couleur veut dire la même
 * valeur d'un mois à l'autre. Calculée sur les valeurs lues, jamais saisie. Ni React, ni DOM.
 *
 * Les bornes de couleur sont les 2ᵉ et 98ᵉ centiles des valeurs présentes (`bornesRobustes`, comme les couches raster) :
 * au-delà, la couleur reste celle de l'extrémité et la légende l'écrit (« ≤ », « ≥ »). Aucune valeur : `null`, jamais une
 * échelle inventée. Un champ illustratif (E0) n'a pas de légende chiffrée.
 */
import type { ChampRegulier } from "./analytique-environnement.js";
import { capacitesRendu, niveauScientifique, type CoucheChamp } from "./champs-recit.js";
import { bornesRobustes } from "./raster.js";

export interface LegendeChamp {
  readonly unite: string;
  /** Bornes de couleur, communes à tous les pas. */
  readonly min: number;
  readonly max: number;
  /** Des valeurs lues dépassent la borne : la légende écrit « ≤ » ou « ≥ ». */
  readonly sousMin: boolean;
  readonly surMax: boolean;
  /** Nombre de pas que cette échelle couvre. */
  readonly pas: number;
}

/** Valeur telle qu'elle s'écrit, partout pareille : trois chiffres significatifs, entière dès mille. */
export const arrondiLecture = (x: number): number => (Math.abs(x) >= 1000 ? Math.round(x) : Number(x.toPrecision(3)));

type Grille = Pick<ChampRegulier, "values" | "mask">;
const presente = (g: Grille, i: number): number | null => {
  const z = g.values[i];
  return z === null || z === undefined || !Number.isFinite(z) || (g.mask && g.mask[i] !== true) ? null : z;
};

/** Échelle commune à des grilles déjà réduites à une valeur par nœud. */
export function echelleCommune(grilles: readonly Grille[]): Omit<LegendeChamp, "unite" | "pas"> | null {
  const lues: number[] = [];
  let bas = Infinity, haut = -Infinity;
  for (const g of grilles) {
    for (let i = 0; i < g.values.length; i++) {
      const z = presente(g, i);
      if (z === null) continue;
      lues.push(z);
      if (z < bas) bas = z;
      if (z > haut) haut = z;
    }
  }
  const b = bornesRobustes(lues, null);
  return b && { min: b.min, max: b.max, sousMin: bas < b.min, surMax: haut > b.max };
}

/** Vitesse par nœud d'un champ vectoriel ; une composante absente laisse le nœud sans valeur. */
const vitesses = (u: ChampRegulier, v: ChampRegulier): Grille => ({
  values: u.values.map((_, i) => { const a = presente(u, i), b = presente(v, i); return a === null || b === null ? null : Math.hypot(a, b); }),
});

export function legendeChamp(c: CoucheChamp): LegendeChamp | null {
  if (!capacitesRendu(niveauScientifique(c.resultat)).legendeChiffree) return null;
  const echelle = echelleCommune(c.pas.map((p) => ("grille" in p ? p.grille : vitesses(p.u, p.v))));
  return echelle && { unite: c.unite, ...echelle, pas: c.pas.length };
}
