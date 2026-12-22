/**
 * Degrés d'un point donné dans le système de sa parcelle, pour la garde de position : elle doit reconnaître le terrain écrit
 * en longitude et latitude, quel que soit le système dans lequel il a été saisi. Les définitions viennent de la base
 * (`spatial_ref_sys`, livrée avec PostGIS), après celles que l'application emploie déjà ; aucune n'est écrite ici.
 *
 * `toWgs84` reste la conversion montrée à l'écran, limitée aux systèmes admis : ce module ne sert qu'à masquer.
 */
import proj4 from "proj4";
import type { QueryResultRow } from "pg";
import { pool } from "../db/client.js";
import { SITE_CRS_DEFINITIONS } from "./site-context.js";

type Point = readonly [number, number];
interface Systeme extends QueryResultRow { code: string; nom: string; definition: string }

/** Définitions déjà lues, par la façon dont le projet nomme son système ; `null` : la base ne le connaît pas. */
const lues = new Map<string, string | null>();
const LUES_MAX = 500;
const codeDe = (crs: string): string | null => { const m = /EPSG\D{0,3}(\d{4,6})/i.exec(crs); return m ? `EPSG:${m[1]}` : null; };

async function definitions(systemes: readonly string[]): Promise<void> {
  const inconnus = systemes.filter((s) => !lues.has(s));
  if (!inconnus.length) return;
  const codes = inconnus.flatMap((s) => codeDe(s) ?? []);
  const r = await pool.query<Systeme>(
    `SELECT auth_name || ':' || auth_srid AS code, split_part(srtext, '"', 2) AS nom, proj4text AS definition FROM spatial_ref_sys
      WHERE auth_name || ':' || auth_srid = ANY($1::text[]) OR lower(split_part(srtext, '"', 2)) = ANY($2::text[]) ORDER BY auth_srid`, [codes, inconnus.map((s) => s.toLowerCase())]);
  if (lues.size > LUES_MAX) lues.clear();
  for (const s of inconnus) lues.set(s, r.rows.find((l) => l.code === codeDe(s) || l.nom.toLowerCase() === s.toLowerCase())?.definition || null);
}

export async function degresDe(points: readonly { readonly crs: unknown; readonly point: Point }[]): Promise<Point[]> {
  const nommes = points.flatMap(({ crs, point }) => (typeof crs === "string" && crs.trim() ? [{ crs: crs.trim(), point }] : []));
  const fournie = (crs: string): string | undefined => SITE_CRS_DEFINITIONS[codeDe(crs) ?? crs];
  await definitions([...new Set(nommes.map((q) => q.crs))].filter((c) => !fournie(c)));
  return nommes.flatMap(({ crs, point }) => {
    const definition = fournie(crs) ?? lues.get(crs);
    if (!definition) return [];
    try {
      const [lon, lat] = proj4(definition, "EPSG:4326", [point[0], point[1]]);
      return Number.isFinite(lon) && Number.isFinite(lat) ? [[lon!, lat!] as const] : [];
    } catch {
      return [];
    }
  });
}
