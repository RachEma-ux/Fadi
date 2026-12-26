/**
 * GDE-L04b · Lecture du fond 2D du diagramme pour son repli SVG (navigateur sans WebGL).
 *
 * `GET /diagrammes/fond?zone=<id>&revision=<n>&couches=<coucheId:versionId>,…` rend, pour chaque calque visible de la
 * composition, les objets de la fenêtre du plan (carré entier de 220 unités autour de la zone, même projection que le
 * plan de zone), découpés à cette fenêtre et simplifiés à une demi-unité du plan. Mêmes contrôles que les tuiles :
 * couche consultable de l'espace, version publiée attendue, droit « tuiles » (et « consultation » par la version
 * consultable). Ce n'est pas un export : aucun fichier, aucun droit « export », rien d'enregistré.
 *
 * Le filtre d'un calque (`filtres`, JSON, même forme que celui de la composition) est appliqué ici, comme à l'export,
 * avant la borne : un calque filtré n'est jugé qu'à ses objets retenus.
 *
 * Rien n'est inventé ni omis en silence : un calque matriciel n'est jamais servi (état `raster`, aucun pixel) ; au-delà
 * de `OBJETS_MAX_FOND` objets retenus dans la fenêtre, le calque n'est pas servi (état `volume`). Un calque non
 * consultable, d'une autre version ou sans droit « tuiles » est `refuse`, sans motif : la réponse est la même qu'il
 * existe ou non, et elle ne fait pas tomber les autres calques. L'interface les déclare « non évalués ».
 */
import { Router } from "express";
import { z } from "zod";
import { lireDroits, projectionFond, verifierUsage } from "@parcours/geodata-model";
import { erreur, espacePersonnel, introuvable, requete } from "../../lib/geodata/acces.js";
import { SQL_FORME_ZONE } from "../../lib/geodata/forme-zone.js";
import { coucheConsultable } from "./consultation.js";

export const fondDiagrammeRouter = Router();

/** Borne des objets d'un calque dans la fenêtre (celle de l'export du diagramme). */
export const OBJETS_MAX_FOND = 5000;
/** Borne des calques d'une demande. */
export const COUCHES_MAX_FOND = 24;

/** Emprise WGS 84 de la forme de la zone ; `SQL_FORME_ZONE` est un texte fixe, les valeurs sont liées. */
const sqlEmpriseForme = () => `SELECT ST_XMin(geom) AS ouest, ST_YMin(geom) AS sud, ST_XMax(geom) AS est, ST_YMax(geom) AS nord FROM (${SQL_FORME_ZONE}) AS forme`;

const identifiant = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const demande = z.strictObject({
  zone: identifiant,
  revision: z.coerce.number().int().positive(),
  couches: z.string().max(COUCHES_MAX_FOND * 131).transform((s) => s.split(",")).pipe(
    z.array(z.string().regex(/^[A-Za-z0-9_.-]{1,64}:[A-Za-z0-9_.-]{1,64}$/)).min(1).max(COUCHES_MAX_FOND)),
  filtres: z.string().max(COUCHES_MAX_FOND * 400).optional(),
});
/** Filtre d'un calque : celui de la composition (`lireFiltre` de geodata-model), rattaché à son calque. */
const filtres = z.array(z.strictObject({
  coucheId: identifiant,
  propriete: z.string().regex(/^[\p{L}\p{N}_ -]{1,64}$/u),
  operateur: z.enum(["egal", "contient"]),
  valeur: z.string().max(200),
})).max(COUCHES_MAX_FOND);
type FiltreFond = z.infer<typeof filtres>[number];
const lireFiltres = (brut: string | undefined): FiltreFond[] | null => {
  if (brut === undefined) return [];
  try { const r = filtres.safeParse(JSON.parse(brut)); return r.success ? r.data : null; } catch { return null; }
};

type CalqueLu =
  | { coucheId: string; versionId: string; etat: "dessine"; objets: { code: string; geometrie: unknown }[] }
  | { coucheId: string; versionId: string; etat: "raster" | "volume" | "refuse" };

fondDiagrammeRouter.get("/diagrammes/fond", async (req, res) => {
  const d = demande.safeParse(req.query);
  if (!d.success) return erreur(res, 400, "invalid_input", "Zone, révision et calques (coucheId:versionId) attendus.", { champs: ["zone", "revision", "couches"] });
  const couples = d.data.couches.map((c) => { const [coucheId, versionId] = c.split(":") as [string, string]; return { coucheId, versionId }; });
  if (new Set(couples.map((c) => c.coucheId)).size !== couples.length) return erreur(res, 400, "invalid_input", "Calque en double.", { champs: ["couches"] });
  const parCalque = lireFiltres(d.data.filtres);
  if (!parCalque || new Set(parCalque.map((f) => f.coucheId)).size !== parCalque.length || parCalque.some((f) => !couples.some((c) => c.coucheId === f.coucheId))) {
    return erreur(res, 400, "invalid_input", "Filtres attendus : un au plus par calque demandé.", { champs: ["filtres"] });
  }
  const espaceId = (await espacePersonnel(req.user!.id)).id;
  const [z0] = await requete<{ ouest: number; sud: number; est: number; nord: number }>(
    sqlEmpriseForme(),
    [d.data.zone, espaceId, d.data.revision]);
  // La révision peut être celle de l'époque (PLA-517). Zone d'un autre espace, inactive ou forme non conservée : même réponse, l'existence n'est pas révélée.
  if (!z0) return introuvable(res);
  const projection = projectionFond([Number(z0.ouest), Number(z0.sud), Number(z0.est), Number(z0.nord)]);
  if (!projection) return erreur(res, 422, "geometrie", "Plan indisponible pour cette géométrie.");
  const [ouest, sud, est, nord] = projection.vue;
  const tolerance = projection.degreParUnite / 2;
  // Propriétés de filtre : celles de la route des codes (nom, code, propriétés exposées). Les calques refusés ne sont
  // pas examinés : rien de leur contenu ne transparaît.
  const lus: { coucheId: string; versionId: string; couche: Record<string, unknown> | null }[] = [];
  for (const { coucheId, versionId } of couples) {
    const c = await coucheConsultable(espaceId, coucheId);
    const admis = !!c && c["version_id"] === versionId && verifierUsage(lireDroits(c["droits"]), "tuiles").ok;
    lus.push({ coucheId, versionId, couche: admis ? c : null });
    const f = parCalque.find((x) => x.coucheId === coucheId);
    if (admis && f && !["nom", "code", ...((c["proprietes_exposees"] as string[] | null) ?? [])].includes(f.propriete)) {
      return erreur(res, 400, "invalid_input", "Propriété de filtre non autorisée.", { champs: ["filtres"] });
    }
  }
  const calques: CalqueLu[] = [];
  for (const { coucheId, versionId, couche } of lus) {
    if (!couche) { calques.push({ coucheId, versionId, etat: "refuse" }); continue; }
    if (couche["raster"] !== null && couche["raster"] !== undefined) { calques.push({ coucheId, versionId, etat: "raster" }); continue; }
    const f = parCalque.find((x) => x.coucheId === coucheId);
    // Même condition que l'export du diagramme : propriété, opérateur et valeur restent des paramètres,
    // y compris pour une clé JSON ; la requête ne change jamais de texte.
    const objets = await requete<{ code: string; g: string | null }>(
      `SELECT code, ST_AsGeoJSON(ST_SimplifyPreserveTopology(ST_ClipByBox2D(geom, ST_MakeEnvelope($2, $3, $4, $5, 4326)), $6), 6) AS g
         FROM (
           SELECT o.code, o.geom, CASE $8::text
             WHEN 'nom' THEN coalesce(o.nom, '')
             WHEN 'code' THEN o.code
             ELSE coalesce(o.proprietes ->> $8::text, '')
           END AS attribut
           FROM geodata_objets o
          WHERE o.couche_id = $1 AND o.geom && ST_MakeEnvelope($2, $3, $4, $5, 4326) AND NOT ST_IsEmpty(o.geom)
         ) AS candidats
        WHERE $8::text IS NULL
           OR ($9::text = 'egal' AND lower(attribut) = lower($10::text))
           OR ($9::text = 'contient' AND lower(attribut) LIKE '%' || lower($10::text) || '%')
        ORDER BY code LIMIT $7`,
      [coucheId, ouest, sud, est, nord, tolerance, OBJETS_MAX_FOND + 1,
        f?.propriete ?? null, f?.operateur ?? null, f?.valeur ?? null]);
    if (objets.length > OBJETS_MAX_FOND) { calques.push({ coucheId, versionId, etat: "volume" }); continue; }
    calques.push({ coucheId, versionId, etat: "dessine", objets: objets.flatMap((o) => (o.g ? [{ code: String(o.code), geometrie: JSON.parse(o.g) as unknown }] : [])) });
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ zone: { id: d.data.zone, revision: d.data.revision }, vue: projection.vue, calques });
});
