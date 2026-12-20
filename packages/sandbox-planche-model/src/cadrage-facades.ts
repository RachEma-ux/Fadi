import type { P2 } from "./plan-vectoriel.js";
export interface CadreFacade { readonly min: P2; readonly max: P2 }
/** Une origine verticale et une emprise à l'échelle ; chaque façade reste centrée sur sa propre abscisse. */
export function cadrerSerieFacades(cadres: readonly CadreFacade[]): readonly CadreFacade[] | null {
  if (cadres.length !== 4) return null;
  const largeur = Math.max(...cadres.map(c => c.max.x - c.min.x));
  const y0 = Math.min(...cadres.map(c => c.min.y));
  const y1 = Math.max(...cadres.map(c => c.max.y));
  if (![largeur,y0,y1].every(Number.isFinite) || largeur <= 0 || y1 <= y0) return null;
  return cadres.map(c => {
    const x = (c.min.x + c.max.x) / 2;
    return {min:{x:x-largeur/2,y:y0},max:{x:x+largeur/2,y:y1}};
  });
}
