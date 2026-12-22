import { Router } from "express";
import { z } from "zod";
import { verifierUsage } from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { erreur, introuvable, requete, type Executeur } from "../../lib/geodata/acces.js";
import { resoudreRetenues } from "../../lib/geodata/source-retenues.js";
import { dateCivile, lireConstat } from "../../lib/geodata/contraintes-documentaires.js";

const identifiant = z.string().regex(/^[\p{L}\p{N}_.:-]{1,128}$/u);
const entree = z.strictObject({
  zone: identifiant,
  revision: z.string().regex(/^[1-9]\d{0,8}$/).transform(Number),
  couche: identifiant,
  version: identifiant,
  famille: z.enum(["regles", "eau-risques"]),
  date: z.string().refine(dateCivile),
});
type Demande = z.infer<typeof entree>;

const LIMITE_OBJETS = 500;
const LIRE_ESPACE_DE_LA_ZONE = `
  SELECT e.id AS espace_id
  FROM geodata_zones z JOIN geodata_espaces e ON e.id = z.espace_id
  WHERE e.proprietaire_id = $1 AND e.type = 'personnel' AND e.etat = 'actif'
    AND z.id = $2 AND z.nature = 'zone' AND z.etat = 'active'
    AND z.crs = 'EPSG:4326' AND GeometryType(z.geom) IN ('POLYGON', 'MULTIPOLYGON') AND NOT ST_IsEmpty(z.geom)
`;

const LIRE_CONSTATS = `
  SELECT z.revision, v.id AS version, v.source_id AS source, v.licence, v.attribution,
    COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.code) FROM (
      SELECT o.code, validite.motif, CASE WHEN validite.motif IS NULL THEN (
        SELECT jsonb_object_agg(k.key, k.value) FROM jsonb_each(o.proprietes) k
        WHERE c.proprietes_exposees ? k.key AND k.key IN (
          'studio05_nature', 'document', 'repere_document', 'constat', 'juridiction',
          'debut_validite', 'fin_validite', 'scenario_source', 'non_compensable'
        )
      ) END AS p
      FROM geodata_objets o
      CROSS JOIN LATERAL (
        SELECT CASE WHEN o.proprietes->>'fin_validite' IS NOT NULL
          AND NOT (c.proprietes_exposees ? 'fin_validite') THEN 'fin_validite_masquee' END AS motif
      ) validite
      WHERE o.couche_id = c.id AND o.proprietes->>'studio05_nature' = ANY($6::text[])
        AND c.proprietes_exposees ? 'studio05_nature' AND z.revision = $3
        AND ST_Dimension(o.geom) = 2
        AND ST_Intersects(o.geom, z.geom) AND ST_Relate(o.geom, z.geom, '2********')
      ORDER BY o.code LIMIT $7
    ) h), '[]'::jsonb) AS objets
  FROM geodata_zones z
  JOIN geodata_couches c ON c.id = $4
  JOIN geodata_versions v ON v.id = c.version_id AND v.id = $5
  WHERE z.espace_id = $1 AND z.id = $2 AND z.nature = 'zone' AND z.etat = 'active'
    AND v.qualification = 'qualifiee' AND NOT v.synthetique
`;

interface Lecture {
  revision: number;
  version: string;
  source: string;
  licence: string;
  attribution: string;
  objets: { code: string; p: Record<string, unknown> | null; motif: "fin_validite_masquee" | null }[];
}

export async function lireContraintesDansInstantane(ex: Executeur, utilisateur: string, demande: Demande): Promise<Lecture | null> {
  const [zone] = await requete<{ espace_id: string }>(LIRE_ESPACE_DE_LA_ZONE, [utilisateur, demande.zone], ex);
  if (!zone) return null;

  const [source] = await resoudreRetenues(zone.espace_id, [
    { type: "couche", coucheId: demande.couche, versionId: demande.version },
  ], ex);
  // Une édition plus récente ne rend pas le couple demandé inaccessible.
  if (!source?.droits || (source.etat !== "consultable" && source.etat !== "obsolete") ||
      !verifierUsage(source.droits, "consultation").ok || !verifierUsage(source.droits, "calcul").ok) return null;

  const natures = demande.famille === "regles" ? ["clause"] : ["risque", "eau"];
  const [lecture] = await requete<Lecture>(LIRE_CONSTATS, [
    zone.espace_id, demande.zone, demande.revision, demande.couche, demande.version, natures, LIMITE_OBJETS + 1,
  ], ex);
  return lecture ?? null;
}

async function lireContraintes(utilisateur: string, demande: Demande) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const lecture = await lireContraintesDansInstantane(client, utilisateur, demande);
    await client.query("COMMIT");
    return lecture;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

export const contraintesSiteRouter = Router();

contraintesSiteRouter.get("/contraintes-site", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const saisie = entree.safeParse(req.query);
  if (!saisie.success) return erreur(res, 400, "invalid_input", "Périmètre, révision, couche, version, famille et date requis.");

  const demande = saisie.data;
  const lecture = await lireContraintes(req.user!.id, demande);
  if (!lecture) return introuvable(res);
  if (lecture.revision !== demande.revision) return erreur(res, 409, "revision_modifiee", "La révision du périmètre a changé.");
  if (lecture.objets.length > LIMITE_OBJETS) return erreur(res, 422, "portee_trop_large", "Réduisez le périmètre pour examiner toutes les références.");

  const constats = lecture.objets.flatMap(({ code, p, motif }) => {
    if (motif === "fin_validite_masquee" || p === null) return [];
    const constat = lireConstat(p, demande.famille, demande.date);
    return constat ? [{ code, ...constat }] : [];
  });
  const finsMasquees = lecture.objets.filter(({ motif }) => motif === "fin_validite_masquee").length;
  res.json({
    zone: demande.zone, revision: lecture.revision, couche: demande.couche, version: lecture.version,
    source: lecture.source, licence: lecture.licence, attribution: lecture.attribution,
    date: demande.date, constats, ecartes: lecture.objets.length - constats.length,
    ...(finsMasquees > 0 ? { motifsEcartes: { fin_validite_masquee: finsMasquees } } : {}),
  });
});
