/** GDE 8.3 : masques d’affichage du plan de situation. Aucune opération SIG, révision de zone ou extraction. */
export const CADRES_DIAGRAMME = ["rectangle", "cercle", "polygone"] as const;
export type ModeCadreDiagramme = (typeof CADRES_DIAGRAMME)[number];
export type CadreDiagramme =
  | { readonly type:"rectangle"; readonly x:number; readonly y:number; readonly largeur:number; readonly hauteur:number }
  | { readonly type:"cercle"; readonly x:number; readonly y:number; readonly rayon:number }
  | { readonly type:"polygone"; readonly sommets:readonly (readonly [number,number])[] };

export function lireModeCadreDiagramme(v:unknown):ModeCadreDiagramme|null {
  return CADRES_DIAGRAMME.find(m=>m===v)??null;
}
/** Coordonnées de la vue 220 × 220 existante. La légende reste en dehors du masque. */
export function cadreDiagramme(mode:ModeCadreDiagramme):CadreDiagramme {
  if(mode==="cercle")return {type:mode,x:110,y:110,rayon:106};
  if(mode==="polygone")return {type:mode,sommets:[[60,4],[160,4],[216,110],[160,216],[60,216],[4,110]]};
  return {type:"rectangle",x:4,y:4,largeur:212,hauteur:212};
}
