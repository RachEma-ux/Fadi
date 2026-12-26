import type { Id, Modele } from "./geometrie-libre.js";
import { terrainSiteDe } from "./terrain-site.js";

/** Désignation d'un terrain de la Planche, sans modifier le modèle ni le rayon de sélection. */
export interface ImpactTerrainSite {
  /** La clé de révision doit inclure l'identité du dessin et sa révision locale. Un compteur seul peut se répéter. */
  readonly revisionPlanche: string;
  readonly occurrence: Id;
  /** Ensemble des versions de toutes les sources, sans doublon et dans l'ordre lexical. */
  readonly versionsTerrain: readonly string[];
}

const versionConnue = (v: unknown): v is string => typeof v === "string" && v.length <= 128 && v.trim().length > 0;

/** Le chemin renvoyé par viser désigne le terrain à la racine, indépendamment du nom du groupe. */
export function referencerImpactTerrainSite(modele: Modele, revisionPlanche: string, chemin: readonly Id[]): ImpactTerrainSite | null {
  const terrain = terrainSiteDe(modele);
  if (!terrain || !versionConnue(revisionPlanche) || chemin[0] !== terrain.occurrence) return null;

  const { sources } = terrain.info;
  if (!Array.isArray(sources) || sources.length === 0) return null;
  const versions = new Set<string>();
  for (const source of sources) {
    if (!versionConnue(source?.versionId)) return null;
    versions.add(source.versionId);
  }
  return { revisionPlanche, occurrence: terrain.occurrence, versionsTerrain: [...versions].sort() };
}

/** Une réponse tardive ne peut pas être appliquée à un terrain de remplacement, même de mêmes sources. */
export function impactTerrainSiteCourant(modele: Modele, revisionPlanche: string, impact: ImpactTerrainSite): boolean {
  if (impact.revisionPlanche !== revisionPlanche) return false;
  const courant = referencerImpactTerrainSite(modele, revisionPlanche, [impact.occurrence]);
  return courant !== null && courant.versionsTerrain.length === impact.versionsTerrain.length &&
    courant.versionsTerrain.every((version, i) => version === impact.versionsTerrain[i]);
}
