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
  // Une relecture refusée l'emporte : un couple relu à la fois publié et retiré (ou refusé) n'est pas présenté.
  const disponibles = new Map<string, Couche>();
  const refusees = new Set<string>();
  for (const couche of couchesRelues) {
    const { id, etat, droits } = couche.version;
    const cle = cleCoucheRetenue(couche.id, id);
    const refus = etat !== "publiee" || !verifierUsage(droits, "consultation").ok || (mode === "carte" && !verifierUsage(droits, "tuiles").ok);
    if (refus) { refusees.add(cle); disponibles.delete(cle); continue; }
    if (!refusees.has(cle) && !disponibles.has(cle)) disponibles.set(cle, couche);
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
