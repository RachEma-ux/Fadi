import { z } from "zod";
import type { Executeur } from "./acces.js";
import { contourDeRevisionSql } from "./zone-contour.js";

/** GDE-L02, méthode 2D locale. Domaine volontairement borné, sans franchissement de l'antiméridien. */
export class RefusDecoupage extends Error {}
export function exiger(condition: unknown, motif = "indisponible"): asserts condition {
  if (!condition) throw new RefusDecoupage(motif);
}

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-85).max(85)]);
const anneau = z.array(position).min(4).max(10000).refine(a =>
  a[0]?.[0] === a.at(-1)?.[0] && a[0]?.[1] === a.at(-1)?.[1]);
const polygone = z.array(anneau).min(1);
const cercle = z.strictObject({ type: z.literal("Cercle"), centre: position,
  rayonM: z.number().positive().max(50000), toleranceM: z.number().positive() });
export const selectionGDE = z.strictObject({
  nom: z.string().trim().min(1).max(120),
  forme: z.discriminatedUnion("type", [
    cercle, z.strictObject({ type: z.literal("Rectangle"), sudOuest: position, nordEst: position }),
    z.strictObject({ type: z.literal("Polygon"), coordinates: polygone }),
    z.strictObject({ type: z.literal("MultiPolygon"), coordinates: z.array(polygone).min(1) }),
  ]),
});

export function segmentation(rayonM: number, toleranceM: number) {
  exiger(Number.isFinite(rayonM) && rayonM > 0 && Number.isFinite(toleranceM) && toleranceM > 0, "tolerance");
  // 2 r sin²(π/2n) est stable même pour les petites flèches. ST_Buffer prend des segments par quadrant.
  for (let quadrants = 1; quadrants <= 2048; quadrants++) {
    const flecheM = 2 * rayonM * Math.sin(Math.PI / (8 * quadrants)) ** 2;
    if (flecheM <= toleranceM) return { segments: 4 * quadrants, flecheM };
  }
  throw new RefusDecoupage("budget");
}

export function projectionLocale(lon: number, lat: number) {
  exiger(position.safeParse([lon, lat]).success, "emprise");
  return `+proj=laea +lat_0=${lat} +lon_0=${lon} +datum=WGS84 +units=m +no_defs`;
}

const prefixe = "gde-cercle/1:";
export function lireCercle(detail: string | null) {
  if (!detail?.startsWith(prefixe)) return null;
  try { return cercle.parse(JSON.parse(detail.slice(prefixe.length))); }
  catch { throw new RefusDecoupage("geometrie"); }
}

// L'origine du repère équivalent est le centre déclaré, jamais un point estimé à partir du dessin.
async function disque(db: Executeur, c: z.infer<typeof cercle>) {
  const { segments } = segmentation(c.rayonM, c.toleranceM);
  const { rows: [r] } = await db.query(
    "SELECT ST_Transform(ST_Buffer(ST_Point(0,0), $1::float8, $2::integer), $3::text, 4326) AS geom",
    [c.rayonM, segments / 4, projectionLocale(...c.centre)]);
  return r.geom as string;
}

export async function enregistrerZone(db: Executeur, id: string, espace: string, auteur: string, entree: unknown) {
  const demande = selectionGDE.safeParse(entree);
  exiger(demande.success, "geometrie");
  const { nom, forme } = demande.data;
  let geom: string, detail: string | null = null;
  if (forme.type === "Cercle") {
    geom = await disque(db,forme);
    detail = prefixe + JSON.stringify(forme);
  } else if (forme.type === "Rectangle") {
    const [x, y] = forme.sudOuest, [u, v] = forme.nordEst;
    exiger(x < u && y < v, "geometrie");
    const { rows: [r] } = await db.query("SELECT ST_MakeEnvelope($1,$2,$3,$4,4326) AS geom", [x,y,u,v]);
    geom = r.geom;
  } else {
    const { rows: [r] } = await db.query("SELECT ST_SetSRID(ST_GeomFromGeoJSON($1::text),4326) AS geom",
      [JSON.stringify(forme)]);
    geom = r.geom;
  }
  const { rows } = await db.query(`WITH entree AS (SELECT $1::geometry AS g)
    INSERT INTO geodata_zones (id, espace_id, auteur_id, nature, nom, provenance, provenance_detail, geom)
    SELECT $2, $3, $4, 'zone', $5, 'coordonnees', $6, g FROM entree
    WHERE ST_IsValid(g) AND NOT ST_IsEmpty(g) AND ST_NPoints(g) <= 10000
      AND ST_XMax(g)-ST_XMin(g) <= 2 AND ST_YMax(g)-ST_YMin(g) <= 2
      AND ST_YMin(g) >= -85 AND ST_YMax(g) <= 85
    RETURNING id, revision`, [geom, id, espace, auteur, nom, detail]);
  exiger(rows.length === 1, "geometrie");
  return { zoneId: id, revision: rows[0].revision as number, crsSource: "OGC:CRS84" };
}

/** Centre de la projection locale d'une zone : le centre déclaré d'un cercle, sinon le milieu de l'emprise. */
const centreDeZone = (z: { provenance_detail: string | null; lon: number; lat: number }): [number, number] =>
  lireCercle(z.provenance_detail)?.centre ?? [z.lon, z.lat];

/** Le même centre que `perimetre`, pour poser un point dans le repère local d'un résultat déjà relu. */
export async function centreLocal(db: Executeur, espace: string, id: string): Promise<[number, number]> {
  const { rows: [z] } = await db.query(`SELECT provenance_detail,
    (ST_XMin(geom)+ST_XMax(geom))/2 AS lon, (ST_YMin(geom)+ST_YMax(geom))/2 AS lat
    FROM geodata_zones WHERE espace_id=$1 AND id=$2`, [espace, id]);
  exiger(z);
  return centreDeZone(z);
}

export async function perimetre(db: Executeur, espace: string, id: string, revision: number, toleranceM: number) {
  const { rows: [z] } = await db.query(`SELECT geom, provenance_detail, geometrie_reparee,
    (ST_XMin(geom)+ST_XMax(geom))/2 AS lon, (ST_YMin(geom)+ST_YMax(geom))/2 AS lat,
    ST_IsValid(geom) AND ST_NDims(geom)=2 AND GeometryType(geom) IN ('POLYGON','MULTIPOLYGON')
      AND NOT ST_IsEmpty(geom) AND ST_NPoints(geom)<=10000
      AND ST_XMin(geom)>=-180 AND ST_XMax(geom)<=180 AND ST_YMin(geom)>=-85 AND ST_YMax(geom)<=85
      AND ST_XMax(geom)-ST_XMin(geom)<=2 AND ST_YMax(geom)-ST_YMin(geom)<=2 AS valide
    FROM geodata_zones z WHERE espace_id=$1 AND id=$2 AND ${contourDeRevisionSql("z","$3")} AND etat='active'
      AND nature='zone' AND crs='EPSG:4326' FOR SHARE`, [espace,id,revision]);
  exiger(z);
  exiger(z.valide && !z.geometrie_reparee, "geometrie");
  const c = lireCercle(z.provenance_detail);
  const projection = projectionLocale(...centreDeZone(z));
  if (c) {
    // Le texte libre de V1 n'est pas une preuve. Comparer la géométrie complète avant toute utilisation.
    const { rows: [preuve] } = await db.query("SELECT ST_Equals($1::geometry,$2::geometry) AS ok",
      [await disque(db,c), z.geom]);
    exiger(preuve?.ok, "geometrie");
    const precision = segmentation(c.rayonM, toleranceM);
    const { rows: [zone] } = await db.query(`SELECT ST_Buffer(ST_Point(0,0),$1::float8,$2::integer) AS geom`,
      [c.rayonM, precision.segments / 4]);
    return { geom: zone.geom as string, projection, cercle: { centre: c.centre, rayonM: c.rayonM, ...precision } };
  }
  const { rows: [zone] } = await db.query("SELECT ST_Transform($1::geometry,$2::text) AS geom", [z.geom, projection]);
  return { geom: zone.geom as string, projection, cercle: null };
}
