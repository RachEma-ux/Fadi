/** Mission Dot 05 : passage explicite du SIG vers la scène native de la Planche, sans nouvelle projection. */
import { estEmplacement, type Emplacement } from "./emplacement.js";
import { controlerReferences, depuisDessin, versDessin, type SourceTerrainLue } from "./terrain-site.js";

export const RAYON_PILOTE_DIAGRAMME_M = 1000;
export interface PositionSiteCE {
  readonly crs: "OGC:CRS84";
  /** Longitude, latitude (degrés). Jamais une paire UTM ni EPSG:4326 aux axes non déclarés. */
  readonly lon: number;
  readonly lat: number;
  readonly altitude: number | null;
}
export interface RepereDiagrammeSite {
  readonly emplacement: Emplacement;
  readonly versionPlanche: string;
  readonly zero: number | null;
  readonly vertical: string | null;
}
export type IssueRepereDiagrammeSite =
  | { readonly genre: "refus"; readonly cause: "repere" | "source" | "position" | "hors-site" | "vertical" }
  | { readonly genre: "pret"; readonly versionSource: string; readonly versionPlanche: string;
      readonly repere: "dessin"; readonly unite: "m"; readonly x: number; readonly y: number; readonly z: number | null };

const cle = /^[A-Za-z0-9_.-]{1,128}$/;
export function placerPositionDiagrammeSite(ref: RepereDiagrammeSite, source: SourceTerrainLue, p: PositionSiteCE): IssueRepereDiagrammeSite {
  if (!estEmplacement(ref.emplacement) || Math.abs(ref.emplacement.latitude) > 85 || !cle.test(ref.versionPlanche))
    return { genre: "refus", cause: "repere" };
  if (typeof source.versionId !== "string" || !cle.test(source.versionId)) return { genre: "refus", cause: "source" };
  if (p.crs !== "OGC:CRS84" || !Number.isFinite(p.lon) || !Number.isFinite(p.lat) || Math.abs(p.lon) > 180 || Math.abs(p.lat) > 85 ||
      (p.altitude !== null && !Number.isFinite(p.altitude))) return { genre: "refus", cause: "position" };
  const { x, y } = versDessin(ref.emplacement, p.lon, p.lat);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x, y) > RAYON_PILOTE_DIAGRAMME_M)
    return { genre: "refus", cause: "hors-site" };
  // Une position horizontale n'invente pas la valeur d'altitude. Pour une altitude réelle, même datum obligatoire.
  if (p.altitude !== null && (ref.zero === null || !Number.isFinite(ref.zero) || controlerReferences([source], ref.vertical)))
    return { genre: "refus", cause: "vertical" };
  const z = p.altitude === null || ref.zero === null ? null : p.altitude - ref.zero;
  if (z !== null && !Number.isFinite(z)) return { genre: "refus", cause: "vertical" };
  return { genre: "pret", versionSource: source.versionId, versionPlanche: ref.versionPlanche, repere: "dessin", unite: "m", x, y, z };
}

/** Contrôle instrumenté de l'inverse dans le domaine local, sans promesse de précision topographique en dehors du pilote. */
export function deriverPositionHorizontaleDiagramme(ref: RepereDiagrammeSite, x: number, y: number): PositionSiteCE | null {
  if (!estEmplacement(ref.emplacement) || Math.abs(ref.emplacement.latitude) > 85 ||
      !Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x, y) > RAYON_PILOTE_DIAGRAMME_M) return null;
  const [lon, lat] = depuisDessin(ref.emplacement, x, y);
  if (Math.abs(lon) > 180 || Math.abs(lat) > 85) return null;
  return { crs: "OGC:CRS84", lon, lat, altitude: null };
}
