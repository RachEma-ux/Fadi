/**
 * IFC-GEO (constats P.118 bis) : géoréférencement de l'export IFC tiré du **site du projet** quand la Planche n'a pas de
 * point de base déclaré. Pur : la projection est faite par l'appelant (`/sandbox/projections`, définitions de Fadi).
 *
 * Convention de la Planche : l'origine du dessin (0 ; 0) est l'Emplacement (latitude, longitude) et son nord vrai est
 * `Emplacement.nord` (voir `terrain-site.ts`, `versDessin`). Le site rattaché déclare le système projeté (CRS de sa
 * parcelle, par exemple « EPSG:26191 »). On projette l'origine et un point au nord vrai de l'origine : E, N de l'origine,
 * et l'azimut du nord vrai dans le quadrillage (convergence) donnent la rotation du point de base. L'altitude du ±0,00
 * vient de la Planche, sinon du site si elle y est déclarée ; sinon elle est « non évaluée » et l'export n'est pas
 * géoréférencé (`IfcMapConversion.OrthogonalHeight` est obligatoire : rien n'est écrit plutôt qu'un zéro inventé).
 */
import { estEmplacement, type Emplacement } from "./emplacement.js";
import type { PointDeBase } from "./point-de-base.js";

/** Écart en latitude du point de visée du nord vrai (degrés, environ 111 m) : convergence lue à l'origine. */
export const VISEE_NORD_DEG = 1e-3;

/** Points WGS 84 à projeter, dans l'ordre : origine du dessin, puis le point au nord vrai de l'origine. */
export function pointsAProjeterSite(e: Emplacement): [[number, number], [number, number]] {
  return [[e.longitude, e.latitude], [e.longitude, e.latitude + VISEE_NORD_DEG]];
}

/** Point de base du dessin dans le système du site, d'après la projection des deux points ; `null` si rien de sûr. */
export function pointDeBaseDepuisSite(e: Emplacement, systeme: string, projetes: readonly (readonly number[])[]): PointDeBase | null {
  const code = systeme.trim();
  if (!estEmplacement(e) || code === "" || projetes.length !== 2) return null;
  const [o, v] = projetes as [readonly number[], readonly number[]];
  if (![o[0], o[1], v[0], v[1]].every((x) => typeof x === "number" && Number.isFinite(x))) return null;
  const de = v[0]! - o[0]!;
  const dn = v[1]! - o[1]!;
  if (Math.hypot(de, dn) < 1 || dn <= 0) return null;
  // Azimut du nord vrai mesuré depuis le nord du quadrillage, sens horaire (convergence des méridiens).
  const convergence = (Math.atan2(de, dn) * 180) / Math.PI;
  const rotation = (((e.nord - convergence) % 360) + 360) % 360;
  return { e: o[0]!, n: o[1]!, systeme: code, rotation };
}

/** Altitude du ±0,00 : celle de la Planche, sinon celle déclarée sur le site ; `null` = non évaluée. */
export function altitudeZeroIfc(planche: number | null | undefined, site: number | null | undefined): { readonly h: number | null; readonly source: "planche" | "site" | null } {
  if (typeof planche === "number" && Number.isFinite(planche)) return { h: planche, source: "planche" };
  if (typeof site === "number" && Number.isFinite(site)) return { h: site, source: "site" };
  return { h: null, source: null };
}
