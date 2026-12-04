import { validerGeoJSON } from "./geojson.js";

/** Vue transitoire d'une zone GeoData RFC 7946, sans droit d'export implicite. */
export function diagrammeZone(zone: { id: string; revision: number; geometrie: { type: string; coordinates: unknown } }) {
  if (!zone.id.trim() || !Number.isSafeInteger(zone.revision) || zone.revision < 1) return null;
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
  const chemins = polygones.map(poly => poly.map(anneau => anneau.map(([lon,lat], i) => {
    const x = x0 + (lon - ouest) * Math.PI / 180 * facteur;
    const y = y0 + (ordonnee(nord) - ordonnee(lat)) * facteur;
    return (i ? "L" : "M") + x.toFixed(4) + " " + y.toFixed(4);
  }).join(" ") + "Z").join(" "));
  return { format: "geospatial-zone-plan/1" as const, zoneId: zone.id, revision: zone.revision, chemins };
}
