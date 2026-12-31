import { versDessin } from "@parcours/sandbox-planche-model";
import type { RepereK1, TerrainK1 } from "./contrat-geodata-k1";

/** Lecture numérique normalisée et attestée par l'hôte. Le format d'échange reste à GeoData. */
export interface RecuTerrainNumeriqueK1 extends Pick<TerrainK1, "versionId" | "empreinteVersion" | "produit" | "systemeVertical"> {
  readonly empreinteSite: string;
  readonly profils: readonly (readonly {
    readonly lon: number;
    readonly lat: number;
    readonly altitude: number | null;
  }[])[];
}

/**
 * Le relevé relu décrit-il le relief du document : même site, même version, même produit, même système vertical ?
 * Règle unique de la vue 3D et de la fabrication : un relevé écarté par l'une ne sert pas à l'autre.
 */
export const recuDuTerrainK1 = (recu: RecuTerrainNumeriqueK1, terrain: TerrainK1, empreinteSite: string): boolean =>
  recu.empreinteSite === empreinteSite && recu.versionId === terrain.versionId
  && recu.empreinteVersion === terrain.empreinteVersion && recu.produit === terrain.produit
  && recu.systemeVertical === terrain.systemeVertical;

/**
 * Points du relevé en mètres du dessin, dans l'ordre du document. `null` si une position, un rang ou une altitude ne
 * correspond pas au document ; dans la grille, un point sans altitude reste une lacune (`null`), jamais zéro.
 */
export function grilleDuRecuK1(repere: RepereK1, terrain: TerrainK1, recu: RecuTerrainNumeriqueK1): ({ x: number; y: number; z: number } | null)[][] | null {
  const { zero } = repere;
  if (zero === null || !Array.isArray(recu.profils) || recu.profils.length !== terrain.profils.length) return null;
  const emplacement = { longitude: repere.origine.lon, latitude: repere.origine.lat, nord: repere.nord };
  const grille: ({ x: number; y: number; z: number } | null)[][] = [];
  for (let i = 0; i < terrain.profils.length; i++) {
    const attendu = terrain.profils[i]!;
    const lu = recu.profils[i];
    if (!Array.isArray(lu) || lu.length !== attendu.length) return null;
    const rang: ({ x: number; y: number; z: number } | null)[] = [];
    for (let j = 0; j < attendu.length; j++) {
      const p = attendu[j]!, q = lu[j];
      if (!q || q.lon !== p.lon || q.lat !== p.lat || (q.altitude !== null && (!p.couverte || !Number.isFinite(q.altitude)))) return null;
      const z = q.altitude === null ? null : q.altitude - zero;
      if (z !== null && !Number.isFinite(z)) return null;
      rang.push(z === null ? null : { ...versDessin(emplacement, p.lon, p.lat), z });
    }
    grille.push(rang);
  }
  return grille;
}
