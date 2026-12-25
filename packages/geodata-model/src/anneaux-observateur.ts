/**
 * Observateur posé sur le terrain (GWS-237) : hauteur de l'œil bornée et anneaux de distance. Logique pure, sans carte.
 * La hauteur et les distances sont saisies par la personne : Fadi n'en propose aucune. Une saisie refusée rend un motif,
 * jamais une valeur ramenée à la borne.
 *
 * Les anneaux sont calculés par le problème direct de la géodésie sur l'ellipsoïde WGS 84 (T. Vincenty, « Direct and
 * inverse solutions of geodesics on the ellipsoid with application of nested equations », Survey Review XXIII, 176, 1975) :
 * leur distance ne dépend ni de la latitude, ni de la projection d'affichage. Ce sont des distances horizontales.
 */
import type { PointGeographique } from "./coordonnees.js";

/** Hauteurs admises pour l'œil au-dessus du terrain, en mètres (demande GWS-237). */
export const HAUTEUR_OBSERVATEUR_M = { min: 1, max: 300 } as const;
/** Limites d'affichage des anneaux : au-delà, la carte ne se lit plus. */
export const LIMITES_ANNEAUX = { distanceMinM: 1, distanceMaxM: 100_000, nombre: 8 } as const;

export type MotifObservateur = "hauteur-illisible" | "hauteur-hors-bornes" | "distance-illisible" | "distance-hors-bornes"
  | "distances-trop-nombreuses" | "pole";
export type LectureObservateur<T> = { readonly ok: true; readonly valeur: T } | { readonly ok: false; readonly motif: MotifObservateur };

/** Motifs de refus, lisibles à l'écran. */
export const MOTIFS_OBSERVATEUR: Readonly<Record<MotifObservateur, string>> = {
  "hauteur-illisible": "Hauteur illisible : écrivez un nombre de mètres.",
  "hauteur-hors-bornes": "Hauteur refusée : elle doit être comprise entre 1 et 300 m.",
  "distance-illisible": "Distance illisible : écrivez des nombres de mètres, séparés par des points-virgules.",
  "distance-hors-bornes": "Distance refusée : elle doit être comprise entre 1 m et 100 km.",
  "distances-trop-nombreuses": "Huit anneaux au plus.",
  "pole": "Anneaux non tracés : l'un d'eux entoure un pôle.",
};

/**
 * Nombre de mètres écrit à la main : virgule ou point décimal (deux décimales au plus), milliers séparés par une espace.
 * « 1,250 » se lit autrement en français et en anglais : l'écriture est refusée, jamais devinée.
 */
function lireMetres(texte: string): number | null {
  const t = texte.trim().replace(/[\u00a0\u202f]/g, " ").replace(/\s*m$/, "");
  return /^-?(\d+|\d{1,3}( \d{3})+)([.,]\d{1,2})?$/.test(t) ? Number(t.replace(/ /g, "").replace(",", ".")) : null;
}

/** Hauteur de l'œil saisie ; null si le champ est vide. */
export function lireHauteurObservateur(texte: string): LectureObservateur<number> | null {
  if (!texte.trim()) return null;
  const v = lireMetres(texte);
  if (v === null) return { ok: false, motif: "hauteur-illisible" };
  return v < HAUTEUR_OBSERVATEUR_M.min || v > HAUTEUR_OBSERVATEUR_M.max ? { ok: false, motif: "hauteur-hors-bornes" } : { ok: true, valeur: v };
}

/** Distances saisies, séparées par des points-virgules : triées, sans doublon ; null si le champ est vide. */
export function lireDistancesAnneaux(texte: string): LectureObservateur<readonly number[]> | null {
  const parts = texte.split(/[;\n]/).filter((p) => p.trim());
  if (!parts.length) return null;
  const lues = parts.map(lireMetres);
  if (lues.some((d) => d === null)) return { ok: false, motif: "distance-illisible" };
  const distances = [...new Set(lues as number[])].sort((a, b) => a - b);
  if (distances[0]! < LIMITES_ANNEAUX.distanceMinM || distances.at(-1)! > LIMITES_ANNEAUX.distanceMaxM) return { ok: false, motif: "distance-hors-bornes" };
  return distances.length > LIMITES_ANNEAUX.nombre ? { ok: false, motif: "distances-trop-nombreuses" } : { ok: true, valeur: distances };
}

/** Ellipsoïde WGS 84 (EPSG:7030). */
const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F);
const RAD = Math.PI / 180;

/** Point atteint depuis `depart` à `distanceM` mètres dans l'azimut donné (degrés, horaire depuis le nord). Longitude non repliée. */
export function pointGeodesique(depart: PointGeographique, azimutDeg: number, distanceM: number): PointGeographique {
  const alpha = azimutDeg * RAD, sinA1 = Math.sin(alpha), cosA1 = Math.cos(alpha);
  const tanU1 = (1 - F) * Math.tan(depart.lat * RAD), cosU1 = 1 / Math.hypot(1, tanU1), sinU1 = tanU1 * cosU1;
  const sigma1 = Math.atan2(tanU1, cosA1), sinA = cosU1 * sinA1, cos2A = 1 - sinA * sinA;
  const u2 = (cos2A * (A * A - B * B)) / (B * B);
  const kA = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const kB = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const base = distanceM / (B * kA);
  let sigma = base, c2 = 0;
  // Convergence en quelques tours aux distances admises ; le plafond évite seulement une boucle sans fin.
  for (let i = 0; i < 50; i++) {
    c2 = Math.cos(2 * sigma1 + sigma);
    const s = Math.sin(sigma), c = Math.cos(sigma);
    const ecart = kB * s * (c2 + (kB / 4) * (c * (-1 + 2 * c2 * c2) - (kB / 6) * c2 * (-3 + 4 * s * s) * (-3 + 4 * c2 * c2)));
    const suivant = base + ecart;
    const fini = Math.abs(suivant - sigma) < 1e-13;
    sigma = suivant;
    if (fini) break;
  }
  c2 = Math.cos(2 * sigma1 + sigma);
  const s = Math.sin(sigma), c = Math.cos(sigma);
  const lat = Math.atan2(sinU1 * c + cosU1 * s * cosA1, (1 - F) * Math.hypot(sinA, sinU1 * s - cosU1 * c * cosA1));
  const lambda = Math.atan2(s * sinA1, cosU1 * c - sinU1 * s * cosA1);
  const k = (F / 16) * cos2A * (4 + F * (4 - 3 * cos2A));
  const l = lambda - (1 - k) * F * sinA * (sigma + k * s * (c2 + k * c * (-1 + 2 * c2 * c2)));
  return { repere: "geographic", lon: depart.lon + l / RAD, lat: lat / RAD };
}

export interface AnneauDistance {
  readonly distanceM: number;
  /** Ligne fermée `[lon, lat]` WGS 84, partant du nord ; longitudes continues, même au passage de l'antiméridien. */
  readonly ligne: readonly (readonly [number, number])[];
}

/** Côtés de chaque anneau : entre deux sommets, la corde rentre de moins de 0,004 % de la distance. */
export const COTES_ANNEAU = 360;

/** Anneaux aux distances données autour du point ; refus si l'un d'eux atteint ou entoure un pôle. */
export function anneauxObservateur(centre: PointGeographique, distances: readonly number[]): LectureObservateur<readonly AnneauDistance[]> {
  const versLePole = centre.lat < 0 ? 180 : 0;
  const anneaux: AnneauDistance[] = [];
  for (const distanceM of distances) {
    // En marchant vers le pôle le plus proche, la longitude ne change que si on le dépasse.
    const bout = pointGeodesique(centre, versLePole, distanceM);
    if (Math.abs(bout.lon - centre.lon) > 90 || Math.abs(bout.lat) >= 90) return { ok: false, motif: "pole" };
    const ligne: [number, number][] = [];
    for (let i = 0; i < COTES_ANNEAU; i++) {
      const p = pointGeodesique(centre, (i * 360) / COTES_ANNEAU, distanceM);
      ligne.push([p.lon, p.lat]);
    }
    ligne.push(ligne[0]!);
    anneaux.push({ distanceM, ligne });
  }
  return { ok: true, valeur: anneaux };
}
