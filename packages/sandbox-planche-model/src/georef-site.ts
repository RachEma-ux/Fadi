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
 *
 * Nord : un nord non évalué (0° laissé par défaut) ne donne aucun point de base. Omettre seulement les axes de
 * `IfcMapConversion` ne suffirait pas : un lecteur prend alors l'axe x du projet pour l'est, donc une orientation inventée.
 *
 * Échelle : longueur dans la projection ÷ longueur au sol (ellipsoïde), à l'origine, pour `IfcMapConversion.Scale`.
 * Limites : vaut pour une projection conforme (même facteur dans toutes les directions) et sans la réduction d'altitude.
 */
import { estEmplacement, type Emplacement } from "./emplacement.js";
import type { PointDeBase } from "./point-de-base.js";
import { versDessin } from "./terrain-site.js";

/** Écart en latitude du point de visée du nord vrai (degrés, environ 111 m) : convergence lue à l'origine. */
export const VISEE_NORD_DEG = 1e-3;

/** Points WGS 84 à projeter, dans l'ordre : origine du dessin, puis le point au nord vrai de l'origine. */
export function pointsAProjeterSite(e: Emplacement): [[number, number], [number, number]] {
  return [[e.longitude, e.latitude], [e.longitude, e.latitude + VISEE_NORD_DEG]];
}

/** Point de base tiré d'un site : le point, et le facteur d'échelle de la projection à l'origine. */
export interface PointDeBaseSite {
  readonly point: PointDeBase;
  readonly echelle: number;
}

/**
 * Point de base du dessin dans le système du site, d'après la projection des deux points ; `null` si rien de sûr.
 * `nordEvalue` : le nord de l'emplacement est déclaré ou calculé d'une source, pas un 0° par défaut.
 */
export function pointDeBaseDepuisSite(e: Emplacement, nordEvalue: boolean, systeme: string, projetes: readonly (readonly number[])[]): PointDeBaseSite | null {
  if (!nordEvalue) return null;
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
  const visee = versDessin(e, e.longitude, e.latitude + VISEE_NORD_DEG);
  const echelle = Math.hypot(de, dn) / Math.hypot(visee.x, visee.y);
  return { point: { e: o[0]!, n: o[1]!, systeme: code, rotation }, echelle };
}

/** Altitude du ±0,00 : celle de la Planche, sinon celle déclarée sur le site ; `null` = non évaluée. */
export function altitudeZeroIfc(planche: number | null | undefined, site: number | null | undefined): { readonly h: number | null; readonly source: "planche" | "site" | null } {
  if (typeof planche === "number" && Number.isFinite(planche)) return { h: planche, source: "planche" };
  if (typeof site === "number" && Number.isFinite(site)) return { h: site, source: "site" };
  return { h: null, source: null };
}
