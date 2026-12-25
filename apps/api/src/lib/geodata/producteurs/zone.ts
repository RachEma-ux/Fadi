/**
 * Zone d'une fiche du catalogue : la zone exacte de l'espace personnel, à sa révision courante. Une zone archivée, réparée
 * par le serveur ou en plusieurs parties n'est jamais mesurée : le résultat décrirait un autre contour que celui du dessin.
 */
import type { Executeur } from "../acces.js";

export interface ZoneAnalyse {
  readonly id: string;
  readonly revision: number;
  /** Anneau extérieur puis trous, WGS 84. */
  readonly anneaux: readonly (readonly (readonly [number, number])[])[];
  /** Même contour en GeoJSON, pour les requêtes. */
  readonly geo: string;
}

export async function lireZoneAnalyse(ex: Executeur, espaceId: string, id: string, revision: number): Promise<ZoneAnalyse | null> {
  const { rows: [z] } = await ex.query(`SELECT ST_AsGeoJSON(geom, 15) AS geo FROM geodata_zones
    WHERE id=$1 AND espace_id=$2 AND revision=$3 AND nature='zone' AND etat='active' AND NOT geometrie_reparee`, [id, espaceId, revision]);
  if (!z) return null;
  const g = JSON.parse(z.geo as string) as { type: string; coordinates: unknown };
  const anneaux = g.type === "Polygon" ? g.coordinates
    : g.type === "MultiPolygon" && (g.coordinates as unknown[]).length === 1 ? (g.coordinates as unknown[])[0] : null;
  if (!anneaux) return null;
  return { id, revision, anneaux: anneaux as ZoneAnalyse["anneaux"], geo: JSON.stringify({ type: "Polygon", coordinates: anneaux }) };
}
