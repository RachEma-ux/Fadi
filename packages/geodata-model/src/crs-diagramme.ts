/**
 * Repère d'une source de diagramme (GDE, contrat `geospatial-diagram/1`) : la chaîne `crs_source` d'une version publiée
 * ramenée au code admis par le contrat (OGC:CRS84, EPSG:4326, EPSG:3857). L'import enregistre une chaîne descriptive :
 * « WGS 84 (CRS84) » pour un GeoJSON, « EPSG:4326 (GeoTIFF) » pour un raster, « EPSG:4326 (GeoPackage, table …) » pour un
 * GeoPackage. Un repère non reconnu rend null : la source est refusée, rien n'est deviné. Partagé par l'API (preuves des
 * sources) et l'interface (gabarits de plan, `resoudrePlan`).
 */
const CRS84 = new Set(["OGC:CRS84", "CRS84", "WGS 84 (CRS84)", "WGS 84 (CRS84, RFC 7946)"]);
const CODE = /^(EPSG:(?:4326|3857))(?: \([^()]*\))?$/;

export type CrsDiagramme = "OGC:CRS84" | "EPSG:4326" | "EPSG:3857";

export function crsDiagramme(crsSource: unknown): CrsDiagramme | null {
  if (typeof crsSource !== "string") return null;
  if (CRS84.has(crsSource)) return "OGC:CRS84";
  return (CODE.exec(crsSource)?.[1] as CrsDiagramme | undefined) ?? null;
}
