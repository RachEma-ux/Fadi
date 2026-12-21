/**
 * Conversion explicite entre coordonnées géographiques (WGS 84, degrés décimaux) et le repère d'un dessin posé sur le
 * plan tangent local d'une origine déclarée, axes tournés du nord vrai. Pur : ni React, ni DOM, ni réseau.
 *
 * Déplacé depuis `@parcours/sandbox-planche-model` (terrain-site) sans changement de calcul (V03, 21.12.2026) : la
 * conversion ne dépend d'aucun modèle, et la tirer de ce paquet chargeait toute la Planche avant l'Atelier. Le paquet
 * Planche la réexporte à l'identique.
 */

/** Origine du plan tangent : position géographique et nord vrai du dessin (degrés depuis +y, sens horaire). */
export interface OriginePlanTangent {
  readonly latitude: number;
  readonly longitude: number;
  readonly nord: number;
}

/** Ellipsoïde WGS 84 (définition du système, pas une donnée du projet). */
const A = 6_378_137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const RAD = Math.PI / 180;

/** Rayons de courbure (méridien, premier vertical) à la latitude de l'origine. */
function rayons(lat: number): { readonly m: number; readonly n: number } {
  const s = Math.sin(lat * RAD);
  const w = 1 - E2 * s * s;
  return { m: (A * (1 - E2)) / Math.pow(w, 1.5), n: A / Math.sqrt(w) };
}

/** Point du dessin (x, y) en WGS 84 [lon, lat] : plan tangent à l'origine, axes tournés du nord vrai. */
export function depuisDessin(e: OriginePlanTangent, x: number, y: number): readonly [number, number] {
  const s = Math.sin(e.nord * RAD);
  const c = Math.cos(e.nord * RAD);
  const dn = x * s + y * c;
  const de = x * c - y * s;
  const r = rayons(e.latitude);
  return [e.longitude + de / (r.n * Math.cos(e.latitude * RAD)) / RAD, e.latitude + dn / r.m / RAD];
}

/** Coordonnées WGS 84 vers le dessin (inverse exacte de `depuisDessin`). */
export function versDessin(e: OriginePlanTangent, lon: number, lat: number): { readonly x: number; readonly y: number } {
  const r = rayons(e.latitude);
  const de = (lon - e.longitude) * RAD * r.n * Math.cos(e.latitude * RAD);
  const dn = (lat - e.latitude) * RAD * r.m;
  const s = Math.sin(e.nord * RAD);
  const c = Math.cos(e.nord * RAD);
  return { x: de * c + dn * s, y: -de * s + dn * c };
}
