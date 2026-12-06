/** Marque F10.3 : géométrie dérivée disponible dans la scène, jamais réinjectée dans le poché ni le plan source. */
import type { Id, Modele, Occurrence } from "./geometrie-libre.js";

export const CLE_FACES_COUPE = "f10-faces-coupe";
export interface CleGroupe { readonly planId: Id; readonly format: "faces-coupe/1" }

export function sourceFacesCoupe(occurrence: Occurrence): CleGroupe | null {
  const v = occurrence.donnees?.[CLE_FACES_COUPE] as Partial<CleGroupe> | undefined;
  return v?.format === "faces-coupe/1" && typeof v.planId === "string" && /^[A-Za-z][A-Za-z0-9_-]{1,63}$/.test(v.planId)
    ? { format: v.format, planId: v.planId } : null;
}

export function sansFacesCoupe(m: Modele): Modele {
  const occs = Object.entries(m.racine.occurrences);
  const admises = occs.filter(([, o]) => !sourceFacesCoupe(o));
  return occs.length === admises.length ? m : { ...m, racine: { ...m.racine, occurrences: Object.fromEntries(admises) } };
}
