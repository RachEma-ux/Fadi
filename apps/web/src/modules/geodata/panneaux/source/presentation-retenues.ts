import { verifierUsage, type CoucheComposee } from "@parcours/geodata-model";
import type { CoucheRecue, VersionRecue } from "../../client";

export type ReferenceCoucheRetenue = Pick<CoucheComposee, "coucheId" | "versionId">;
export type CoucheReluePourPresentation = Pick<CoucheRecue, "id"> & { readonly version: Pick<VersionRecue, "id" | "etat" | "droits"> };
type ModePresentation = "carte" | "tableau";

export const cleCoucheRetenue = (coucheId: string, versionId: string) => JSON.stringify([coucheId, versionId]);

/** Croise les références retenues avec les versions relues via l'API dans la portée courante. */
export function couchesRetenuesPourPresentation<Couche extends CoucheReluePourPresentation>(
  retenues: readonly ReferenceCoucheRetenue[],
  couchesRelues: readonly Couche[],
  mode: ModePresentation,
): Couche[] {
  const disponibles = new Map<string, Couche>();
  for (const couche of couchesRelues) {
    const { id, etat, droits } = couche.version;
    if (etat !== "publiee" || !verifierUsage(droits, "consultation").ok) continue;
    if (mode === "carte" && !verifierUsage(droits, "tuiles").ok) continue;
    disponibles.set(cleCoucheRetenue(couche.id, id), couche);
  }

  const couches: Couche[] = [];
  for (const reference of retenues) {
    const cle = cleCoucheRetenue(reference.coucheId, reference.versionId);
    const couche = disponibles.get(cle);
    if (couche) {
      couches.push(couche);
      disponibles.delete(cle);
    }
  }
  return couches;
}
