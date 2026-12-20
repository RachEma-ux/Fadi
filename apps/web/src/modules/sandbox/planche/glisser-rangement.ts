/** F05.3 : la poignée tactile distingue appui long, déplacement prématuré et annulation. */
export const DELAI_RANGEMENT_TACTILE_MS = 500;
export const SEUIL_RANGEMENT_TACTILE_PX = 10;
export interface PointTactile { readonly x: number; readonly y: number }
export const mouvementPremature = (a: PointTactile,b: PointTactile): boolean =>
  Math.hypot(a.x - b.x,a.y - b.y) > SEUIL_RANGEMENT_TACTILE_PX;
export const cleCibleRangement = (chemin: readonly string[]): string => JSON.stringify(chemin);
export function depotRangementValide(origine: readonly string[], cible: readonly string[]): boolean {
  const memes = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x,i)=>x===b[i]);
  return origine.length > 0 && !memes(origine.slice(0,-1),cible) && !memes(origine,cible.slice(0,origine.length));
}
