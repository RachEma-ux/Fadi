import { lireDroits, verifierUsage, type CoucheComposee } from "@parcours/geodata-model";

type SourcePlan = {
  droits: unknown;
  type_geometrie: string;
  proprietes_exposees: readonly string[] | null;
  indicateurs: readonly string[];
};

/** Même contrôle pour afficher, appliquer et sauvegarder, y compris les couches masquées. */
export function droitsCouchePlan(k: CoucheComposee, source: SourcePlan) {
  const droits = lireDroits(source.droits);
  for (const usage of ["consultation", "stockage", "tuiles"] as const) {
    if (!verifierUsage(droits, usage).ok) return null;
  }
  if ((k.style.mode === "raster") !== (source.type_geometrie === "raster")) return null;
  if (k.filtre && !source.proprietes_exposees?.includes(k.filtre.propriete)) return null;
  if (k.style.mode === "thematique" && !source.indicateurs.includes(k.style.indicateurId)) return null;
  return droits;
}
