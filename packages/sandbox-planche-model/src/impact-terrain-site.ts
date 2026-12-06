/** Désignation de la Planche uniquement ; ne touche ni au modèle ni au rayon natifs. */
import type { Modele, Id } from "./geometrie-libre.js";
import { terrainSiteDe } from "./terrain-site.js";

export interface ImpactTerrainSite {
  readonly revisionPlanche: string;
  readonly occurrence: Id;
  readonly versionsTerrain: readonly string[];
}
const versionConnue=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=128;

/** Capture après un impact natif (chemin d'occurrence du résultat de viser), sans s'appuyer sur un nom d'objet. */
export function referencerImpactTerrainSite(modele:Modele,revisionPlanche:string,chemin:readonly Id[]):ImpactTerrainSite|null{
  const terrain=terrainSiteDe(modele);
  if(!terrain||!versionConnue(revisionPlanche)||chemin[0]!==terrain.occurrence||
    !Array.isArray(terrain.info.sources)||!terrain.info.sources.length) return null;
  const versions=terrain.info.sources.map(s=>s?.versionId);
  if(!versions.every(versionConnue))return null;
  return {revisionPlanche,occurrence:terrain.occurrence,versionsTerrain:[...new Set(versions)].sort()};
}

/** Une réponse de sélection tardive n'est jamais transposée en utilisant l'occurrence de remplacement. */
export function impactTerrainSiteCourant(modele:Modele,revisionPlanche:string,impact:ImpactTerrainSite):boolean{
  if(impact.revisionPlanche!==revisionPlanche)return false;
  const courant=referencerImpactTerrainSite(modele,revisionPlanche,[impact.occurrence]);
  return !!courant&&courant.versionsTerrain.length===impact.versionsTerrain.length&&
    courant.versionsTerrain.every((v,i)=>v===impact.versionsTerrain[i]);
}
