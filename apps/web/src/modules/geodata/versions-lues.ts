/**
 * Droits et empreinte des versions que cite une lecture de site (GWS-475) : territoires, éditions de prix et relief. Une
 * version qui ne se lit pas (couche refusée, retirée, remplacée) n'est pas inventée : elle reste absente, et la référence
 * du site l'exclut avec son motif.
 */
import type { DroitsVersion, VersionLue } from "@parcours/geodata-model";
import { api } from "./client";

export async function versionsParCouche(
  citees: readonly { versionId: string; coucheId: string | null }[],
  lire: (coucheId: string) => Promise<{ version: VersionLue }> = api.couche,
): Promise<ReadonlyMap<string, VersionLue>> {
  const versions = new Map<string, VersionLue>();
  await Promise.all([...new Set(citees.flatMap((c) => (c.coucheId ? [c.coucheId] : [])))].map(async (coucheId) => {
    const version = await lire(coucheId).then((c) => c.version, () => null);
    // La couche doit porter la version citée : une version plus récente n'a pas à prêter ses droits à l'ancienne.
    if (version && citees.some((c) => c.coucheId === coucheId && c.versionId === version.id)) versions.set(version.id, version);
  }));
  return versions;
}

/** Empreinte et droits du relief lu au point, d'après le catalogue des reliefs ; rien si la version n'y figure pas. */
export async function droitsRelief(
  versionId: string, lieu: { lon: number; lat: number },
  lire: typeof api.terrainJeux = api.terrainJeux,
): Promise<{ empreinte?: string | null; droits?: DroitsVersion }> {
  const jeu = await lire("MNT", [lieu.lon, lieu.lat, lieu.lon, lieu.lat]).then((r) => r.jeux.find((j) => j.versionId === versionId), () => undefined);
  return jeu ? { empreinte: jeu.empreinte ?? null, droits: jeu.droits } : {};
}
