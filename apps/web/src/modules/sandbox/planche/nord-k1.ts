import type { Emplacement } from "@parcours/sandbox-planche-model";
import { nordEstEvalue } from "./georef-ifc";

/**
 * Nord transmis au contrôle d'un relief GeoData (affichage 3D, impression, découpe).
 *
 * Un site sans nord laisse 0° à la Planche pour ses ombres. Ce 0° n'est pas une déclaration : il reste `null`, le relief
 * est « non comparé » et le motif nomme le nord. Un 0° ne vaut que s'il est attesté : par son statut, par le nord à 0° du
 * site rattaché à la même position, ou par la saisie faite dans ce dessin depuis son ouverture.
 */
export interface NordZeroSaisi { readonly dessin: string; readonly longitude: number; readonly latitude: number }

/** Ce que l'enregistrement de l'Emplacement a fait du champ « Nord vrai ». */
export type SaisieNord = "saisi" | "vide" | "intact";

const memePosition = (a: { readonly longitude: number; readonly latitude: number }, b: { readonly longitude: number; readonly latitude: number }): boolean =>
  a.longitude === b.longitude && a.latitude === b.latitude;

/** Preuve gardée après un enregistrement : un champ laissé intact ne garde l'ancienne que pour la même position. */
export function zeroSaisiApres(avant: NordZeroSaisi | null, dessin: string, e: Emplacement | null, saisie: SaisieNord): NordZeroSaisi | null {
  if (!e || e.nord !== 0 || saisie === "vide") return null;
  if (saisie === "saisi") return { dessin, longitude: e.longitude, latitude: e.latitude };
  return avant && avant.dessin === dessin && memePosition(avant, e) ? avant : null;
}

export function nordPourK1(e: Emplacement, dessin: string, saisi: NordZeroSaisi | null,
  site: { readonly position: { readonly longitude: number; readonly latitude: number } | null; readonly observations: { readonly geographic?: { readonly longitude: number; readonly latitude: number } | null; readonly nord?: { readonly valeur: number } | null } } | null,
): number | null {
  // Un site enregistré depuis la Planche garde son Emplacement dans `geographic`, même si sa parcelle est centrée ailleurs.
  const nordDuSite = site && [site.position, site.observations.geographic].some((p) => p && memePosition(p, e)) ? site.observations.nord : null;
  if (nordEstEvalue(e, nordDuSite)) return e.nord;
  return saisi && saisi.dessin === dessin && memePosition(saisi, e) ? e.nord : null;
}
