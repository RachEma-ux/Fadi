/**
 * Extension « Emplacement » (25 novembre 2026 ; d'après Add Location et Solar North de SketchUp, fusionnés par décision
 * du maître d'ouvrage) : la position de la Planche sur Terre, **saisie** — latitude, longitude, altitude, lieu — et la
 * direction du **nord vrai** par rapport aux axes du dessin. Les ombres lisent la latitude et le nord. Pur.
 *
 * Aucune donnée n'est fournie ni devinée : pas de carte, pas de terrain, pas de géocodage (ils demandent une source
 * qualifiée et le serveur). La longitude est conservée mais ne déplace pas le soleil : l'heure des ombres est l'heure
 * solaire du lieu (calcul commun de `core-geometry/soleil.ts`).
 */
import { estStatutValeur, type StatutValeur } from "./altitude-zero.js";
import type { Vec3 } from "./vecteur.js";

export interface Emplacement {
  /** Degrés décimaux, nord positif (−90 à 90). */
  readonly latitude: number;
  /** Degrés décimaux, est positif (−180 à 180). */
  readonly longitude: number;
  /** Altitude déclarée (m), sans effet sur la géométrie. */
  readonly altitude?: number;
  /** Source de l'altitude, telle qu'écrite par la personne ; absente = non précisée. Jamais sans altitude. */
  readonly altitudeSource?: string;
  /** Statut de l'altitude, choisi par la personne ; absent = non précisé, jamais supposé. Jamais sans altitude. */
  readonly altitudeStatut?: StatutValeur;
  /** Nord vrai : angle en degrés depuis l'axe vert (+y), dans le sens horaire vu de dessus (0 à 360 exclu). */
  readonly nord: number;
  /** Statut du nord, choisi par la personne ; absent = non précisé. */
  readonly nordStatut?: StatutValeur;
  /** Nom du lieu, libre. */
  readonly lieu?: string;
  /**
   * (Cas 2, lot 5, n° 105) Fuseau horaire du lieu, nom de la base des fuseaux (« Europe/Zurich ») choisi dans la liste du
   * navigateur ; absent = non déclaré, les ombres restent à l'heure solaire.
   */
  readonly fuseau?: string;
}

/** Nom de fuseau de la base des fuseaux (forme seulement ; la liste vient du navigateur). */
export const estNomFuseau = (v: unknown): v is string => typeof v === "string" && v.length <= 64 && /^[A-Za-z_]+(\/[A-Za-z0-9_+\-]+)*$/.test(v);

/** Longueur maximale de la source d'une altitude (celle de GeoData). */
export const SOURCE_ALTITUDE_EMPLACEMENT_MAX = 300;

export type ChampEmplacement = "latitude" | "longitude" | "altitude" | "nord";
const RAD = Math.PI / 180;

/** Angle ramené dans [0, 360) ; un angle déjà dedans est gardé tel que saisi (1,054 ne devient pas 1,0539999999999736). */
export const normaliserNord = (angle: number): number => (angle >= 0 && angle < 360 ? angle : (Math.round((((angle % 360) + 360) % 360) * 1e9) / 1e9) % 360);

const lireNombre = (s: string): number | null => {
  const n = Number(s.trim().replace(",", "."));
  return s.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** Emplacement lu d'une saisie (virgule ou point) ; le premier champ refusé est nommé, rien n'est corrigé en silence. Un nord laissé vide n'a pas de statut. */
export function lireEmplacement(s: { readonly latitude: string; readonly longitude: string; readonly altitude: string; readonly nord: string; readonly lieu: string; readonly nordStatut?: string }): { readonly emplacement: Emplacement } | { readonly erreur: ChampEmplacement } {
  const latitude = lireNombre(s.latitude);
  if (latitude === null || latitude < -90 || latitude > 90) return { erreur: "latitude" };
  const longitude = lireNombre(s.longitude);
  if (longitude === null || longitude < -180 || longitude > 180) return { erreur: "longitude" };
  const altitude = s.altitude.trim() === "" ? undefined : lireNombre(s.altitude);
  if (altitude === null) return { erreur: "altitude" };
  const nord = s.nord.trim() === "" ? 0 : lireNombre(s.nord);
  if (nord === null) return { erreur: "nord" };
  const lieu = s.lieu.trim().slice(0, 120);
  return { emplacement: { latitude, longitude, nord: normaliserNord(nord), ...(s.nord.trim() !== "" && estStatutValeur(s.nordStatut) ? { nordStatut: s.nordStatut } : {}), ...(altitude !== undefined ? { altitude } : {}), ...(lieu ? { lieu } : {}) } };
}

export function estEmplacement(v: unknown): v is Emplacement {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  return fini(e["latitude"]) && Math.abs(e["latitude"]) <= 90 && fini(e["longitude"]) && Math.abs(e["longitude"]) <= 180 && fini(e["nord"]) && e["nord"] >= 0 && e["nord"] < 360 && (e["nordStatut"] === undefined || estStatutValeur(e["nordStatut"])) && (e["altitude"] === undefined || fini(e["altitude"])) && (e["altitudeSource"] === undefined || (e["altitude"] !== undefined && typeof e["altitudeSource"] === "string" && e["altitudeSource"].length <= SOURCE_ALTITUDE_EMPLACEMENT_MAX)) && (e["altitudeStatut"] === undefined || (e["altitude"] !== undefined && estStatutValeur(e["altitudeStatut"]))) && (e["lieu"] === undefined || (typeof e["lieu"] === "string" && e["lieu"].length <= 120)) && (e["fuseau"] === undefined || estNomFuseau(e["fuseau"]));
}

/** Source et statut de l'altitude d'un emplacement, à garder tant que cette altitude ne change pas. */
export function qualiteAltitudeGardee(avant: Emplacement | null | undefined, altitude: number | undefined): Pick<Emplacement, "altitudeSource" | "altitudeStatut"> {
  if (!avant || altitude === undefined || avant.altitude !== altitude) return {};
  return { ...(avant.altitudeSource ? { altitudeSource: avant.altitudeSource } : {}), ...(avant.altitudeStatut ? { altitudeStatut: avant.altitudeStatut } : {}) };
}

/**
 * Nord réellement évalué : différent du 0° par défaut, ou accompagné d'un statut, ou déclaré à 0° par le site rattaché.
 * Un 0° sans statut ne se distingue pas du défaut : il reste « non évalué ».
 */
export const nordEstEvalue = (e: Emplacement | null, nordDuSite: { readonly valeur: number } | null | undefined): boolean =>
  e !== null && (e.nord !== 0 || e.nordStatut !== undefined || nordDuSite?.valeur === 0);

/** Direction horizontale du nord vrai dans le repère du dessin (unitaire). */
export const directionNord = (nord: number): Vec3 => ({ x: Math.sin(nord * RAD), y: Math.cos(nord * RAD), z: 0 });

/**
 * Nord aligné sur une arête (de `a` à `b`) : sa direction horizontale, dans le sens le plus proche du nord actuel (une
 * arête n'a pas de sens propre). `null` pour une arête verticale.
 */
export function nordDepuisArete(a: Vec3, b: Vec3, actuel = 0): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-9) return null;
  const angle = normaliserNord(Math.atan2(dx, dy) / RAD);
  const ecart = Math.abs(((angle - actuel + 540) % 360) - 180);
  return Number(normaliserNord(ecart <= 90 ? angle : angle + 180).toFixed(6));
}
