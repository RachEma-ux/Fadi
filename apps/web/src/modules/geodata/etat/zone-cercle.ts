import { formatNombre, libelleDistance } from "@parcours/geodata-model";
import type { ZoneRecue } from "../client";
import { lirePoint } from "./outils-ops";

/** Zone en cercle (GDE-L02) : le centre, le rayon et l'écart déclarés, gardés avec la zone par le serveur. */
export interface FormeCercle { readonly type: "Cercle"; readonly centre: readonly [number, number]; readonly rayonM: number; readonly toleranceM: number }

const PREFIXE = "gde-cercle/1:";
const positif = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

export function cercleDeZone(z: Pick<ZoneRecue, "provenanceDetail">): FormeCercle | null {
  if (!z.provenanceDetail?.startsWith(PREFIXE)) return null;
  try {
    const c = JSON.parse(z.provenanceDetail.slice(PREFIXE.length)) as Partial<FormeCercle>;
    return c.type === "Cercle" && Array.isArray(c.centre) && positif(c.rayonM) && positif(c.toleranceM) ? c as FormeCercle : null;
  } catch { return null; }
}

/** Rayon saisi avec des décimales : au centimètre près, comme les autres formes, jamais arrondi au mètre. */
export const libelleCercle = ({ rayonM: r }: Pick<FormeCercle, "rayonM">) => `cercle de ${Number.isInteger(r) ? libelleDistance(r) : `${formatNombre(r, 2)} m`} de rayon`;

/** Bornes du serveur (GDE-L02) : latitude, rayon et nombre de segments du contour. */
const LATITUDE_MAX = 85, RAYON_MAX_M = 50_000, QUADRANTS_MAX = 2048;
/** « 50 000 » s'écrit avec une espace, insécable comprise, entre les milliers seulement. */
const nombre = (v: string): number => /^(?:\d+|\d{1,3}(?:\s\d{3})+)(?:[.,]\d+)?$/.test(v.trim()) ? Number(v.replace(/\s/g, "").replace(",", ".")) : NaN;

export function lireCercleSaisi(s: { lon: string; lat: string; rayon: string; ecart: string }): { forme: FormeCercle } | { erreur: string } {
  const centre = lirePoint(`${s.lon.trim().replace(",", ".")} ${s.lat.trim().replace(",", ".")}`);
  if (!centre) return { erreur: "Longitude −180 à 180 et latitude −90 à 90, en degrés décimaux." };
  if (Math.abs(centre[1]) > LATITUDE_MAX) return { erreur: "Le découpage se calcule entre 85° sud et 85° nord." };
  const rayonM = nombre(s.rayon), toleranceM = nombre(s.ecart);
  if (!positif(rayonM) || rayonM > RAYON_MAX_M) return { erreur: "Rayon : un nombre de mètres plus grand que 0, au plus 50 km." };
  if (!positif(toleranceM) || toleranceM >= rayonM) return { erreur: "Écart : un nombre de mètres, plus grand que 0 et plus petit que le rayon." };
  if (2 * rayonM * Math.sin(Math.PI / (8 * QUADRANTS_MAX)) ** 2 > toleranceM) return { erreur: "Écart trop petit pour ce rayon : le contour aurait trop de points." };
  return { forme: { type: "Cercle", centre, rayonM, toleranceM } };
}
