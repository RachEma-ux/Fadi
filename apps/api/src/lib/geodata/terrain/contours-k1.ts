import { z } from "zod";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { resoudreK1 } from "./raccord-k1.js";
import { projectionLocale, ServiceRefuse, transformer, type Executeur } from "./services.js";
import type { EnveloppeSiteGeoData } from "@parcours/geodata-model";

/**
 * G21-b (22.12.2026) : contours d'une couche du contexte d'un document K1, pour la découpe laser dans la Planche.
 *
 * Le document est relu comme pour le relief (`resoudreK1`, sans terrain : site, droits de transmission du compte), puis :
 *  - la version demandée doit faire partie du contexte du document (rubrique autre que « terrain ») ;
 *  - ses six usages (consultation, calcul, stockage, partage, export, téléchargement) sont relus en base, aucun n'est inconnu ;
 *  - ses couches vectorielles sont lues (seuls les polygones se découpent), à l'emprise du site (carré de côté 2 × rayon, centré sur le point du site,
 *    dans la projection locale du K1), découpées par cette emprise au serveur. Rien n'est réparé : un objet invalide est
 *    compté et refuse la découpe côté Planche ; une ligne ou un point est compté « non découpé ».
 * Au-delà de `max` objets, refus 413 sans objet : aucune troncature.
 */
const demande = z.strictObject({
  document: z.unknown(),
  versionId: z.string().min(1).max(256),
  empreinteVersion: z.string().regex(/^[a-f0-9]{64}$/),
});

const USAGES = ["consultation", "calcul", "stockage", "partage", "export", "telechargement"] as const;

export interface ContoursK1 {
  readonly versionId: string;
  readonly empreinteVersion: string;
  readonly titre: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  /** Coins de l'emprise du site (lon, lat), dans l'ordre : sud-ouest, sud-est, nord-est, nord-ouest. */
  readonly emprise: readonly (readonly [number, number])[];
  /** Polygones découpés : chacun est une liste d'anneaux (le premier extérieur, puis ses trous), en (lon, lat). */
  readonly polygones: readonly (readonly (readonly (readonly [number, number])[])[])[];
  readonly nonDecoupes: number;
  readonly invalides: number;
}

type Anneau = [number, number][];
const polygonesDe = (g: unknown): Anneau[][] => {
  const o = g as { type?: string; coordinates?: unknown; geometries?: unknown[] } | null;
  if (!o) return [];
  if (o.type === "Polygon") return [o.coordinates as Anneau[]];
  if (o.type === "MultiPolygon") return o.coordinates as Anneau[][];
  if (o.type === "GeometryCollection") return (o.geometries ?? []).flatMap(polygonesDe);
  return [];
};

export async function resoudreContoursK1(ex: Executeur, brut: unknown, autoriser: (site: EnveloppeSiteGeoData) => Promise<void>,
  max: number): Promise<ContoursK1> {
  const d = demande.safeParse(brut);
  if (!d.success) throw new ServiceRefuse(422, "k1_incompatible", "Document K1 et version de la couche attendus.");
  const doc = d.data.document as { site?: unknown; nord?: unknown } | null;
  // Relecture du site seul : le relief n'entre pas dans la découpe.
  const { contrat } = await resoudreK1(ex, null, { site: doc?.site, nord: doc?.nord, zero: null, terrain: null }, autoriser);
  const { versionId, empreinteVersion } = d.data;
  const source = contrat.contexte.map((i) => contrat.site.sources[i]!).find((s) => s.versionId === versionId && s.empreinteVersion === empreinteVersion);
  if (!source) throw new ServiceRefuse(422, "hors_contexte", "Cette version ne fait pas partie du contexte du document.");
  const { rows: [v] } = await ex.query<{ droits: unknown; titre: string | null; licence: string | null; attribution: string | null }>(
    `SELECT v.droits, s.titre, v.licence, v.attribution FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
      WHERE v.id = $1 AND v.empreinte = $2 AND v.espace_id IS NULL AND v.etat = 'publiee'`, [versionId, empreinteVersion]);
  if (!v) throw new ServiceRefuse(403, "usage_refuse", "Version de la couche non transmissible.");
  const droits = lireDroits(v.droits);
  for (const usage of USAGES) {
    if (!droits || !verifierUsage(droits, usage).ok) throw new ServiceRefuse(403, "usage_refuse", `Usage « ${usage} » non accordé pour cette version.`);
  }
  const { point, rayonM } = contrat.site.reference.entree;
  if (!point || !rayonM || !(rayonM > 0 && rayonM <= 10000)) throw new ServiceRefuse(422, "k1_incompatible", "Emprise du site non déterminée.");
  const coins = await transformer(ex, [[-rayonM, -rayonM], [rayonM, -rayonM], [rayonM, rayonM], [-rayonM, rayonM]], projectionLocale(point.lon, point.lat), 4326);
  const anneau = [...coins, coins[0]!].map(([x, y]) => `${x} ${y}`).join(",");
  const { rows } = await ex.query<{ g: string | null; surfacique: boolean; valide: boolean }>(
    `SELECT CASE WHEN ST_IsValid(o.geom) THEN ST_AsGeoJSON(ST_CollectionExtract(ST_Intersection(o.geom, q.g), 3), 9) END AS g,
            GeometryType(o.geom) LIKE '%POLYGON%' AS surfacique, ST_IsValid(o.geom) AS valide
       FROM geodata_objets o JOIN geodata_couches c ON c.id = o.couche_id,
            (SELECT ST_GeomFromText('POLYGON((' || $2 || '))', 4326) AS g) q
      WHERE c.version_id = $1 AND c.type_geometrie <> 'raster' AND o.geom && q.g AND ST_Intersects(o.geom, q.g) AND NOT ST_IsEmpty(o.geom)
      ORDER BY o.code LIMIT $3`, [versionId, anneau, max + 1]);
  if (rows.length > max) throw new ServiceRefuse(413, "volume", `Plus de ${max} objets dans l'emprise du site.`);
  const polygones: Anneau[][] = [];
  let nonDecoupes = 0, invalides = 0;
  for (const r of rows) {
    if (!r.surfacique) { nonDecoupes++; continue; }
    if (!r.valide) { invalides++; continue; }
    polygones.push(...polygonesDe(r.g ? JSON.parse(r.g) : null));
  }
  return { versionId, empreinteVersion, titre: v.titre, licence: v.licence, attribution: v.attribution, emprise: coins, polygones, nonDecoupes, invalides };
}
