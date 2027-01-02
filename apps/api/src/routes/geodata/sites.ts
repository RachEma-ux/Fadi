/**
 * Sites privés de GeoData (lot SU-3 « Site de projet », programme Source universelle) : `/geodata/api/sites`.
 *
 * Le site est l'emprise d'un lieu étudié, posée par l'utilisateur dans son espace personnel, avec ses périmètres d'analyse
 * déclarés (`validerSitePrive` du modèle pur : repère `geographic` exigé, portée toujours privée, rayon absent = non
 * défini). Le serveur ne reçoit jamais de fichier KML / KMZ : seulement la géométrie retenue dans le navigateur. Un site
 * est visible de son seul espace (404 sinon) ; modifier exige la révision attendue (409 si périmée). Le journal ne garde
 * jamais de coordonnée ni de nom de site.
 *
 * Garde de confidentialité : `gardeSitesPrives` lit, pour chaque requête GeoData, si l'espace du demandeur a un site actif
 * et ouvre le contexte de `lib/geodata/confidentialite.ts` ; tant qu'il l'est, le serveur ne fait aucune lecture distante
 * vers un fournisseur (terrain distant). L'état est mis en cache quelques secondes par compte et invalidé à chaque
 * activation ou désactivation faite ici.
 */
import { Router, type NextFunction, type Request, type Response } from "express";
import express from "express";
import { validerSitePrive, geojsonSite, MOTIF_SITE_PRIVE_ACTIF, type GeometrieSite } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { erreur, espacePersonnel, introuvable, journal, requete, transaction } from "../../lib/geodata/acces.js";
import { calculBorne } from "../../lib/geodata/calcul-borne.js";
import { dansContexteConfidentiel, sitePriveActifDuCompte } from "../../lib/geodata/confidentialite.js";

export const sitesRouter = Router();
const corps = express.json({ limit: "2mb" });

const espaceDe = async (req: Request) => (await espacePersonnel(req.user!.id)).id;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const vue = (l: Record<string, unknown>) => ({
  id: l["id"], nom: l["nom"], origine: l["origine"], portee: l["portee"],
  geometrie: { repere: "geographic", ...(l["geometrie"] as object) } as GeometrieSite,
  perimetres: l["perimetres"], actif: l["actif"], revision: l["revision"], creeLe: l["cree_le"], modifieLe: l["modifie_le"],
});

// ——— Garde de confidentialité ———

const DUREE_CACHE_MS = 5_000;
const cache = new Map<string, { actif: boolean; le: number }>();
const oublier = (userId: string) => cache.delete(userId);

/** Vrai si l'espace personnel du compte a un site privé actif (lu en base, mis en cache quelques secondes). */
export async function sitePriveActif(userId: string, maintenant = Date.now()): Promise<boolean> {
  const c = cache.get(userId);
  if (c && maintenant - c.le < DUREE_CACHE_MS) return c.actif;
  const actif = await sitePriveActifDuCompte(pool, userId);
  if (cache.size > 10_000) cache.clear();
  cache.set(userId, { actif, le: maintenant });
  return actif;
}

/** Intergiciel monté sur toute l'API GeoData (après l'authentification) : ouvre le contexte de la requête. */
export async function gardeSitesPrives(req: Request, res: Response, next: NextFunction) {
  const actif = req.user ? await sitePriveActif(req.user.id) : false;
  if (actif) res.setHeader("X-GeoData-Site-Prive", "actif");
  dansContexteConfidentiel(actif, () => next());
}

// ——— Routes ———

const MESSAGE_CHAMP = { nom: "Nom", origine: "Origine", portee: "Portée", geometrie: "Géométrie", perimetres: "Périmètres" } as const;

sitesRouter.get("/sites", async (req, res) => {
  const espaceId = await espaceDe(req);
  const lignes = await requete(`SELECT id, nom, origine, portee, ST_AsGeoJSON(geom, 9)::jsonb AS geometrie, perimetres, actif, revision, cree_le, modifie_le FROM geodata_sites WHERE espace_id = $1 ORDER BY actif DESC, modifie_le DESC, id LIMIT 200`, [espaceId]);
  res.json({ sites: lignes.map(vue), garde: { actif: lignes.some((l) => l["actif"] === true), motif: MOTIF_SITE_PRIVE_ACTIF } });
});

/**
 * A05 : place de chaque site par rapport aux zones d'étude de l'espace. Une information, jamais un refus : un site hors
 * de toute zone reste valable. Quatre cas : `sans-zone`, `dedans`, `partiel` (part du site hors de la zone nommée),
 * `hors` (zone la plus proche et sa distance). La zone nommée est celle qui couvre le plus le site ; à égalité, la plus
 * petite ; `autresZones` dit que le reste du site est dans les autres zones. Un écart sous `TOLERANCE_M` le long du contour n'est pas un débord : les contours sont repris à sept décimales.
 */
const TOLERANCE_M = 0.02;
export const SQL_SITES_ZONES = `WITH s AS MATERIALIZED (
    SELECT id, CASE WHEN ST_IsValid(geom) THEN geom ELSE ST_MakeValid(geom) END AS g FROM geodata_sites WHERE espace_id = $1 ORDER BY actif DESC, modifie_le DESC, id LIMIT 200),
  z AS MATERIALIZED (SELECT id, nom, geom, ST_Area(geom::geography) AS aire FROM geodata_zones WHERE espace_id = $1 AND etat = 'active' AND nature = 'zone'),
  m AS MATERIALIZED (SELECT id, g, ST_Dimension(g) = 0 AS point, ST_Area(g::geography) AS aire FROM s)
  SELECT m.id, (SELECT count(*)::int FROM z) AS zones, m.aire, c.zone_id, c.zone_nom, c.dedans, c.hors,
    c.autres_zones, p.zone_id AS proche_id, p.zone_nom AS proche_nom, p.distance
    FROM m
    LEFT JOIN LATERAL (
      WITH intersections AS MATERIALIZED (
        SELECT z.id, z.nom, z.geom, z.aire,
          CASE WHEN m.point THEN 0 ELSE ST_Area(ST_CollectionExtract(ST_Intersection(z.geom, m.g), 3)::geography) END AS dans
        FROM z WHERE ST_Intersects(z.geom, m.g)),
      zone AS (
        SELECT * FROM intersections WHERE m.point OR dans > 0 ORDER BY ST_Covers(geom, m.g) DESC, dans DESC, aire, id LIMIT 1),
      place AS (
        SELECT id AS zone_id, nom AS zone_nom,
          CASE WHEN m.point OR ST_Covers(geom, m.g) THEN true ELSE ST_Covers((
            SELECT ST_Union(ST_Buffer(piece.geom::geography, $2::float8)::geometry)
            FROM ST_Dump(ST_CollectionExtract(zone.geom, 3)) AS piece), m.g) END AS dedans,
          CASE WHEN NOT m.point THEN ST_Area(ST_CollectionExtract(ST_Difference(m.g, geom), 3)::geography) ELSE 0 END AS hors
        FROM zone)
      SELECT place.*, CASE WHEN NOT dedans THEN (
        SELECT CASE WHEN ST_Covers(ST_Union(piece.geom), m.g) THEN true
          ELSE ST_Covers(ST_Union(ST_Buffer(piece.geom::geography, $2::float8)::geometry), m.g) END
        FROM intersections
        CROSS JOIN LATERAL ST_Dump(ST_CollectionExtract(intersections.geom, 3)) AS piece
        WHERE dans > 0)
      ELSE false END AS autres_zones
      FROM place) c ON true
    LEFT JOIN LATERAL (
      SELECT z.id AS zone_id, z.nom AS zone_nom, ST_Distance(z.geom::geography, m.g::geography) AS distance
        FROM z ORDER BY 3, z.id LIMIT 1) p ON c.zone_id IS NULL`;

export type PlaceSite =
  | { readonly etat: "sans-zone" } | { readonly etat: "dedans"; readonly zone: { id: string; nom: string } }
  | { readonly etat: "partiel"; readonly zone: { id: string; nom: string }; readonly partHors: number; readonly autresZones: boolean }
  | { readonly etat: "hors"; readonly zone: { id: string; nom: string }; readonly distanceM: number };

export function placeSite(l: Record<string, unknown>): PlaceSite {
  if (!l["zones"]) return { etat: "sans-zone" };
  if (l["proche_id"]) return { etat: "hors", zone: { id: l["proche_id"] as string, nom: l["proche_nom"] as string }, distanceM: Number(l["distance"]) };
  const zone = { id: l["zone_id"] as string, nom: l["zone_nom"] as string };
  return l["dedans"] === true ? { etat: "dedans", zone } :
    { etat: "partiel", zone, partHors: Number(l["hors"]) / Number(l["aire"]), autresZones: l["autres_zones"] === true };
}

sitesRouter.get("/sites-zones", async (req, res) => {
  const espaceId = await espaceDe(req);
  const issue = await calculBorne(req.user!.id, res, async (client) => (await client.query(SQL_SITES_ZONES, [espaceId, TOLERANCE_M])).rows);
  if (issue.etat === "abandonne") return;
  if (issue.etat === "delai") return erreur(res, 422, "calcul_trop_long", "Non évaluée : le calcul dépasse le délai accordé.");
  if (issue.etat !== "fait") return erreur(res, 429, "calcul_en_cours", "Un autre calcul est en cours. Réessayez dans quelques secondes.");
  res.json({ places: Object.fromEntries(issue.valeur.map((l) => [l["id"], placeSite(l)])) });
});

sitesRouter.get("/sites/:id", async (req, res) => {
  if (!UUID.test(req.params.id)) return introuvable(res);
  const [l] = await requete(`SELECT id, nom, origine, portee, ST_AsGeoJSON(geom, 9)::jsonb AS geometrie, perimetres, actif, revision, cree_le, modifie_le FROM geodata_sites WHERE id = $1 AND espace_id = $2`, [req.params.id, await espaceDe(req)]);
  if (!l) return introuvable(res);
  res.json(vue(l));
});

sitesRouter.post("/sites", corps, async (req, res) => {
  const espaceId = await espaceDe(req);
  const v = validerSitePrive(req.body);
  if (!v.ok) return erreur(res, 400, "invalid_input", `${MESSAGE_CHAMP[v.champ]} : ${v.motif}`, { champs: [v.champ] });
  const s = v.site;
  const [l] = await requete(
    `INSERT INTO geodata_sites (espace_id, auteur_id, nom, origine, geom, perimetres) VALUES ($1, $2, $3, $4, ST_SetSRID(ST_GeomFromGeoJSON($5), 4326), $6) RETURNING id, nom, origine, portee, ST_AsGeoJSON(geom, 9)::jsonb AS geometrie, perimetres, actif, revision, cree_le, modifie_le`,
    [espaceId, req.user!.id, s.nom, s.origine, JSON.stringify(geojsonSite(s.geometrie)), JSON.stringify(s.perimetres)],
  );
  await journal(req.user!.id, "site.cree", l!["id"] as string, "succes", { origine: s.origine });
  res.status(201).json(vue(l!));
});

sitesRouter.put("/sites/:id", corps, async (req, res) => {
  if (!UUID.test(req.params.id)) return introuvable(res);
  const espaceId = await espaceDe(req);
  const { revisionAttendue } = (req.body ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(revisionAttendue)) return erreur(res, 400, "invalid_input", "Révision attendue obligatoire.", { champs: ["revisionAttendue"] });
  const v = validerSitePrive(req.body);
  if (!v.ok) return erreur(res, 400, "invalid_input", `${MESSAGE_CHAMP[v.champ]} : ${v.motif}`, { champs: [v.champ] });
  const [actuel] = await requete(`SELECT revision FROM geodata_sites WHERE id = $1 AND espace_id = $2`, [req.params.id, espaceId]);
  if (!actuel) return introuvable(res);
  const s = v.site;
  const [l] = await requete(
    `UPDATE geodata_sites SET nom = $4, origine = $5, geom = ST_SetSRID(ST_GeomFromGeoJSON($6), 4326), perimetres = $7, revision = revision + 1, modifie_le = now()
      WHERE id = $1 AND espace_id = $2 AND revision = $3 RETURNING id, nom, origine, portee, ST_AsGeoJSON(geom, 9)::jsonb AS geometrie, perimetres, actif, revision, cree_le, modifie_le`,
    [req.params.id, espaceId, revisionAttendue, s.nom, s.origine, JSON.stringify(geojsonSite(s.geometrie)), JSON.stringify(s.perimetres)],
  );
  if (!l) return erreur(res, 409, "revision_conflict", "Le site a été modifié ailleurs : rechargez-le.", { revisionCourante: actuel["revision"] });
  await journal(req.user!.id, "site.revise", req.params.id, "succes");
  res.json(vue(l));
});

/** Active un site (un seul actif par espace) : la garde de confidentialité s'applique dès la requête suivante. */
sitesRouter.post("/sites/:id/activer", async (req, res) => {
  if (!UUID.test(req.params.id)) return introuvable(res);
  const espaceId = await espaceDe(req);
  const l = await transaction(async (c) => {
    const [s] = (await c.query(`SELECT id FROM geodata_sites WHERE id = $1 AND espace_id = $2 FOR UPDATE`, [req.params.id, espaceId])).rows;
    if (!s) return null;
    await c.query(`UPDATE geodata_sites SET actif = false WHERE espace_id = $1 AND actif AND id <> $2`, [espaceId, req.params.id]);
    return (await c.query(`UPDATE geodata_sites SET actif = true WHERE id = $1 RETURNING id, nom, origine, portee, ST_AsGeoJSON(geom, 9)::jsonb AS geometrie, perimetres, actif, revision, cree_le, modifie_le`, [req.params.id])).rows[0] as Record<string, unknown>;
  });
  oublier(req.user!.id);
  if (!l) return introuvable(res);
  await journal(req.user!.id, "site.active", req.params.id, "succes");
  res.json(vue(l));
});

/** Désactive le site actif de l'espace (s'il y en a un) : les sorties gardées reprennent. */
sitesRouter.post("/sites-desactiver", async (req, res) => {
  const espaceId = await espaceDe(req);
  const lignes = await requete(`UPDATE geodata_sites SET actif = false WHERE espace_id = $1 AND actif RETURNING id`, [espaceId]);
  oublier(req.user!.id);
  if (lignes.length) await journal(req.user!.id, "site.desactive", lignes[0]!["id"] as string, "succes");
  res.json({ desactives: lignes.length });
});

sitesRouter.delete("/sites/:id", async (req, res) => {
  if (!UUID.test(req.params.id)) return introuvable(res);
  // T12 : le déclencheur de 0127 efface le centre des jeux de contexte posés sur ce site (compté ici pour le journal).
  const [jeux] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_jeux_contexte WHERE site_id = $1", [req.params.id]);
  const lignes = await requete(`DELETE FROM geodata_sites WHERE id = $1 AND espace_id = $2 RETURNING id`, [req.params.id, await espaceDe(req)]);
  oublier(req.user!.id);
  if (!lignes.length) return introuvable(res);
  await journal(req.user!.id, "site.supprime", req.params.id, "succes", { jeuxContexteRecentres: Number(jeux?.n ?? 0) });
  res.status(204).end();
});
