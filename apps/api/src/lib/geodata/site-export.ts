/**
 * Site privé actif et export (SU-3 C7) : l'export reste permis, sans le site. Une zone d'étude de même étendue suit la même
 * règle : elle n'est pas dessinée, et un filtre par cette zone est refusé avec son motif.
 */
import { requete } from "./acces.js";

export interface SiteDansExport { readonly zonesMasquees: readonly string[] }
/** Écart admis entre deux emprises, en degrés : les contours sont repris à sept décimales. */
const TOLERANCE = 5e-7;
export const SQL_ZONES_DU_SITE = `SELECT s.id, z.id AS zone_id FROM geodata_sites s
  LEFT JOIN geodata_zones z ON z.espace_id = s.espace_id AND z.etat = 'active'
    AND abs(ST_XMin(z.geom) - ST_XMin(s.geom)) <= $2 AND abs(ST_YMin(z.geom) - ST_YMin(s.geom)) <= $2
    AND abs(ST_XMax(z.geom) - ST_XMax(s.geom)) <= $2 AND abs(ST_YMax(z.geom) - ST_YMax(s.geom)) <= $2
  WHERE s.espace_id = $1 AND s.actif`;

/** `null` : aucun site privé actif. Lu en base à chaque export, jamais en mémoire. */
export async function siteDansExport(espaceId: string): Promise<SiteDansExport | null> {
  const lignes = await requete<{ id: string; zone_id: string | null }>(SQL_ZONES_DU_SITE, [espaceId, TOLERANCE]);
  return lignes.length ? { zonesMasquees: lignes.flatMap((l) => (l.zone_id ? [l.zone_id] : [])) } : null;
}
