import { RAYON_MOYEN_M } from "./mesures.js";
import { validerGeoJSON } from "./geojson.js";

/** Format de la définition du plan de zone ; déclaré ici seulement. */
export const FORMAT_PLAN_ZONE = "geospatial-zone-plan/1" as const;

/** Définition du seul gabarit de contour ; la géométrie reste dans la zone référencée. */
export interface DefinitionPlanZone {
  readonly format: typeof FORMAT_PLAN_ZONE;
  readonly zoneId: string;
  readonly revision: number;
  readonly crsSource: "OGC:CRS84";
  readonly projection: "mercator";
}

export function lireDefinitionPlanZone(valeur: unknown): DefinitionPlanZone | null {
  if (!valeur || typeof valeur !== "object") return null;
  const v = valeur as Partial<DefinitionPlanZone>;
  if (v.format !== FORMAT_PLAN_ZONE || v.crsSource !== "OGC:CRS84" || v.projection !== "mercator") return null;
  if (typeof v.zoneId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(v.zoneId)) return null;
  if (typeof v.revision !== "number" || !Number.isSafeInteger(v.revision) || v.revision < 1) return null;
  return { format: v.format, zoneId: v.zoneId, revision: v.revision, crsSource: v.crsSource, projection: v.projection };
}

/** Vue transitoire d'une zone GeoData RFC 7946, sans droit d'export implicite. */
export function diagrammeZone(zone: { id: string; revision: number; geometrie: { type: string; coordinates: unknown } }) {
  const definition = lireDefinitionPlanZone({
    format: FORMAT_PLAN_ZONE, zoneId: zone.id, revision: zone.revision,
    crsSource: "OGC:CRS84", projection: "mercator",
  });
  if (!definition) return null;
  const type = zone.geometrie.type;
  if (type !== "Polygon" && type !== "MultiPolygon") return null;
  const lu = validerGeoJSON({ type: "Feature", properties: {}, geometry: zone.geometrie });
  if (!lu.ok || !lu.rapport.emprise) return null;
  const [ouest, sud, est, nord] = lu.rapport.emprise;
  // Domaine du premier gabarit : site hors antiméridien et hors pôles.
  if (est - ouest >= 180 || nord >= 85 || sud <= -85 || est <= ouest || nord <= sud) return null;
  const ordonnee = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180));
  const largeur = (est - ouest) * Math.PI / 180;
  const hauteur = ordonnee(nord) - ordonnee(sud);
  const facteur = 200 / Math.max(largeur, hauteur);
  const x0 = (220 - largeur * facteur) / 2;
  const y0 = (220 - hauteur * facteur) / 2;
  const coords = lu.objets[0]!.geometrie.coordinates;
  const polygones = (type === "Polygon" ? [coords] : coords) as [number, number][][][];
  function tracerAnneau(anneau: [number, number][]) {
    const points = anneau.map(([lon, lat], i) => {
      const x = x0 + (lon - ouest) * Math.PI / 180 * facteur;
      const y = y0 + (ordonnee(nord) - ordonnee(lat)) * facteur;
      return (i ? "L" : "M") + x.toFixed(4) + " " + y.toFixed(4);
    });
    return points.join(" ") + "Z";
  }
  const chemins = polygones.map(polygone => polygone.map(tracerAnneau).join(" "));
  const latitudeCentrale = Math.atan(Math.sinh((ordonnee(nord) + ordonnee(sud)) / 2));
  const barreMetres = 50 * RAYON_MOYEN_M * Math.cos(latitudeCentrale) / facteur;
  function projeter([lon,lat]:readonly [number,number]):[number,number] {
    return [x0+(lon-ouest)*Math.PI/180*facteur, y0+(ordonnee(nord)-ordonnee(lat))*facteur];
  }
  function inverser(x:number,y:number):[number,number] {
    return [ouest+(x-x0)/facteur*180/Math.PI, Math.atan(Math.sinh(ordonnee(nord)-(y-y0)/facteur))*180/Math.PI];
  }
  return { definition, barreMetres, chemins, projeter, inverser };
}
