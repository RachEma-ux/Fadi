/**
 * Forme déclarée d'une zone d'étude : un cercle (centre, rayon) ou un rectangle (centre, côtés est-ouest et nord-sud).
 *
 * La forme est ce que la personne a saisi ; le polygone en est tiré, jamais l'inverse : un rayon n'est pas relu sur un
 * contour. Une zone dessinée ou importée n'a pas de forme. Centre en WGS 84, dimensions en mètres sur la sphère de rayon
 * moyen (même convention que les périmètres d'un site). Le côté est-ouest se mesure sur le parallèle du centre.
 *
 * Pur : ni React, ni DOM, ni réseau. Aucune dimension par défaut.
 */
import { RAYON_MOYEN_M } from "./mesures.js";
import { cercleWgs84, LIMITES_SITE, type Position } from "./site-prive.js";

export interface CentreForme { readonly lon: number; readonly lat: number }
export type FormeZone =
  | { readonly type: "cercle"; readonly centre: CentreForme; readonly rayonM: number }
  | { readonly type: "rectangle"; readonly centre: CentreForme; readonly estOuestM: number; readonly nordSudM: number };

export type RefusFormeZone = "type" | "centre" | "rayon" | "cotes" | "etendue";
export type ValidationFormeZone =
  | { readonly ok: true; readonly forme: FormeZone; readonly geometrie: { readonly type: "Polygon"; readonly coordinates: readonly (readonly Position[])[] } }
  | { readonly ok: false; readonly refus: RefusFormeZone; readonly motif: string };

const dimension = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= LIMITES_SITE.rayonMinM && x <= LIMITES_SITE.rayonMaxM;
const objet = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
const refus = (r: RefusFormeZone, motif: string) => ({ ok: false, refus: r, motif }) as const;
const BORNES = `un nombre de mètres de ${LIMITES_SITE.rayonMinM} à ${LIMITES_SITE.rayonMaxM}`;

function anneauRectangle(f: Extract<FormeZone, { type: "rectangle" }>): Position[] {
  const degres = 180 / Math.PI / RAYON_MOYEN_M;
  const dLat = (f.nordSudM / 2) * degres, dLon = ((f.estOuestM / 2) * degres) / Math.cos((f.centre.lat * Math.PI) / 180);
  const x = (s: number) => Number((f.centre.lon + s * dLon).toFixed(7)), y = (s: number) => Number((f.centre.lat + s * dLat).toFixed(7));
  return [[x(-1), y(-1)], [x(1), y(-1)], [x(1), y(1)], [x(-1), y(1)], [x(-1), y(-1)]];
}

/** Les extrémités est et ouest d’un cercle sphérique ne tombent pas toujours sur les azimuts échantillonnés. */
function cercleHorsLimites(centre: CentreForme, rayonM: number): boolean {
  const radians = Math.PI / 180;
  const latitude = centre.lat * radians, rayon = rayonM / RAYON_MOYEN_M;
  if (Math.abs(latitude) + rayon > Math.PI / 2) return true;
  const demiLongitude = Math.asin(Math.min(1, Math.sin(rayon) / Math.cos(latitude)));
  return Math.abs(centre.lon) * radians + demiLongitude > Math.PI;
}

/** Lit une forme reçue et en tire le contour. Une forme qui franchit un pôle ou l'antiméridien est refusée, jamais coupée. */
export function validerFormeZone(v: unknown): ValidationFormeZone {
  const o = objet(v), c = objet(o["centre"]), lon = c["lon"], lat = c["lat"];
  if (o["type"] !== "cercle" && o["type"] !== "rectangle") return refus("type", "Forme : cercle ou rectangle.");
  if (typeof lon !== "number" || typeof lat !== "number" || !(Math.abs(lon) <= 180) || !(Math.abs(lat) < 90)) return refus("centre", "Centre : longitude de -180 à 180 et latitude entre -90 et 90, en WGS 84.");
  let forme: FormeZone;
  if (o["type"] === "cercle") {
    if (!dimension(o["rayonM"])) return refus("rayon", `Rayon : ${BORNES}.`);
    forme = { type: "cercle", centre: { lon, lat }, rayonM: o["rayonM"] };
  } else {
    if (!dimension(o["estOuestM"]) || !dimension(o["nordSudM"])) return refus("cotes", `Côtés : ${BORNES}.`);
    forme = { type: "rectangle", centre: { lon, lat }, estOuestM: o["estOuestM"], nordSudM: o["nordSudM"] };
  }
  const depasse = () => refus("etendue", "Cette forme franchit un pôle ou l'antiméridien : réduisez-la ou déplacez son centre.");
  if (forme.type === "cercle" && cercleHorsLimites(forme.centre, forme.rayonM)) return depasse();
  const anneau = forme.type === "cercle" ? cercleWgs84(forme.centre, forme.rayonM) : anneauRectangle(forme);
  const dehors = anneau.some(([x, y]) => !(Math.abs(x) <= 180) || !(Math.abs(y) <= 90));
  // Un cercle qui franchit l'antiméridien revient de l'autre côté : le saut de longitude le montre. Sur un pôle aussi.
  const saut = anneau.some((p, i) => i > 0 && Math.abs(p[0] - anneau[i - 1]![0]) > 180);
  if (dehors || saut || new Set(anneau.map(String)).size < anneau.length - 1) return depasse();
  return { ok: true, forme, geometrie: { type: "Polygon", coordinates: [anneau] } };
}
