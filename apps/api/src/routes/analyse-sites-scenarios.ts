/**
 * Studio 05, ASP-L11 : rattacher un segment physique d'une source Sandbox (00) ou Dessin et modélisation (01) à une
 * révision enregistrée d'une étude.
 *
 *   GET  /studio05/api/scenarios/sources/:producteur      → sources accessibles au compte et leur révision de tête
 *   GET  /studio05/api/scenarios/sources/:producteur/:id  → révision de tête, segments pris en charge (repère, unité, deux bouts), et le reste compté par motif
 *   GET  /studio05/api/scenarios/sources/:producteur/:id/contours → contours fermés placés dans le repère du site
 *   POST /studio05/api/studies/:id/scenarios              → reçu figé (201), rejeu (200), conflit de révision (409)
 *   GET  /studio05/api/studies/:id/scenarios              → reçus dont la source reste accessible au compte, avec son nom
 *                                                           d'aujourd'hui et si la version rattachée est encore la sienne
 *
 * Sandbox : planches du compte (propriétaire). Dessin : variantes d'un projet où le compte a le droit d'export
 * (`project_effective_access.can_export`). La source n'est jamais écrite.
 */
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { erreur, introuvable, requete, transaction } from "../lib/geodata/acces.js";
import { auteurInscriptible } from "../lib/studio05-scenarios-auteur.js";
import { contoursScenario } from "../lib/studio05-contours-scenarios.js";
import { lireSegmentsScenario, producteurScenario, segmentsScenario, type ProducteurScenario } from "../lib/studio05-scenarios.js";
import { requireAuth } from "../middleware/require-auth.js";

const ident = z.string().trim().min(1).max(200);
const idEtude = z.string().regex(/^[1-9]\d{0,17}$/);
const choix = z.strictObject({
  revisionEtude: z.int().positive().max(2147483647),
  producteur: producteurScenario,
  sourceId: ident,
  /** Identité de la planche lue (Sandbox seulement) : une planche recréée sous le même identifiant est refusée. */
  incarnationSource: z.uuid().nullable(),
  revisionSource: ident,
  objetId: ident,
}).refine(c => (c.producteur === "00") === (c.incarnationSource !== null));

const LISTES: Record<ProducteurScenario, string> = {
  "00": "SELECT id, nom, version::text AS revision FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY nom, id",
  "01": `SELECT v.id, v.name AS nom, v.head_revision_id AS revision FROM studio_variants v
           JOIN studio_studies s ON s.id = v.study_id
           JOIN project_effective_access a ON a.project_id = s.project_id
          WHERE a.user_id = $1 AND a.can_export ORDER BY v.name, v.id`,
};

async function ouvrirSource(producteur: ProducteurScenario, compte: string, id: string, tx?: PoolClient, verrou = false) {
  const sql = producteur === "00"
    ? `SELECT version::text AS revision, incarnation, proprietaire_id AS auteur, modele AS document
         FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2${verrou ? " FOR SHARE" : ""}`
    : `SELECT r.id AS revision, NULL::uuid AS incarnation, r.author_id AS auteur, r.document
         FROM studio_variants v
         JOIN studio_revisions r ON r.id = v.head_revision_id AND r.variant_id = v.id
         JOIN studio_studies s ON s.id = v.study_id
         JOIN project_effective_access a ON a.project_id = s.project_id
        WHERE a.user_id = $1 AND a.can_export AND v.id = $2${verrou ? " FOR SHARE OF v, r, s" : ""}`;
  return (await requete<{ revision: string; incarnation: string | null; auteur: string; document: unknown }>(sql, [compte, id], tx))[0];
}

/** Sources des scénarios, montées sous `/studio05/api/scenarios`. */
export const sourcesScenariosStudio05 = Router();
sourcesScenariosStudio05.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
sourcesScenariosStudio05.use(requireAuth);

sourcesScenariosStudio05.get("/sources/:producteur", async (req, res) => {
  const p = producteurScenario.safeParse(req.params.producteur);
  if (!p.success) return introuvable(res);
  res.json({ sources: await requete(LISTES[p.data], [req.user!.id]) });
});

sourcesScenariosStudio05.get("/sources/:producteur/:id", async (req, res) => {
  const p = producteurScenario.safeParse(req.params.producteur);
  const id = ident.safeParse(req.params.id);
  if (!p.success || !id.success) return introuvable(res);
  const source = await ouvrirSource(p.data, req.user!.id, id.data);
  if (!source) return introuvable(res);
  const { segments, ecartes } = lireSegmentsScenario(p.data, source.document);
  res.json({ revision: source.revision, incarnation: source.incarnation, segments: segments.map(s => ({ id: s.id, repere: s.repere, unite: s.unite, debut: s.debut, fin: s.fin })), ecartes });
});

/** Contours prêts à devenir une variante. Sans position ni nord déclarés dans la source, aucun n'est placé. */
sourcesScenariosStudio05.get("/sources/:producteur/:id/contours", async (req, res) => {
  const p = producteurScenario.safeParse(req.params.producteur);
  const id = ident.safeParse(req.params.id);
  if (!p.success || !id.success) return introuvable(res);
  const source = await ouvrirSource(p.data, req.user!.id, id.data);
  if (!source) return introuvable(res);
  res.json({ revision: source.revision, ...contoursScenario(p.data, source.document) });
});

/** Reçus d'une étude, montés dans le routeur des études (`/studio05/api/studies`, session et cache privé hérités). */
export const scenariosEtudesStudio05 = Router();

scenariosEtudesStudio05.post("/:id/scenarios", async (req, res) => {
  const e = choix.safeParse(req.body);
  if (!e.success || !idEtude.safeParse(req.params.id).success) return erreur(res, 400, "invalid_input", "Rattachement invalide.");
  const { producteur, sourceId, incarnationSource, revisionSource, revisionEtude, objetId } = e.data;
  const compte = req.user!.id;
  const r = await transaction(async tx => {
    // Le compte de l'auteur se verrouille avant l'étude et la source, dans le même ordre que son anonymisation.
    const apercu = await ouvrirSource(producteur, compte, sourceId, tx);
    const auteur = apercu ? await auteurInscriptible(tx, apercu.auteur) : null;
    const [etude] = await requete<{ revision: number }>(
      "SELECT revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR SHARE", [req.params.id, compte], tx);
    if (!etude) return { code: 404, corps: { error: "not_found" } };
    const source = await ouvrirSource(producteur, compte, sourceId, tx, true);
    if (!source) return { code: 404, corps: { error: "not_found" } };
    if (source.auteur !== apercu?.auteur || source.incarnation !== incarnationSource || source.revision !== revisionSource || etude.revision !== revisionEtude) return { code: 409, corps: { error: "revision_conflict" } };
    const segment = segmentsScenario(producteur, source.document).find(s => s.id === objetId);
    if (!segment) return { code: 422, corps: { error: "unsupported_geometry" } };
    const cle = [req.params.id, revisionEtude, producteur, sourceId, incarnationSource, revisionSource, objetId];
    const [recu] = await requete<{ id: string }>(
      `INSERT INTO studio05_scenarios (etude_id, revision_etude, producteur, source_id, incarnation_source, revision_source, objet_id, segment, auteur_source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING RETURNING id`, [...cle, segment, auteur], tx);
    const existant = recu ?? (await requete<{ id: string }>(
      `SELECT id FROM studio05_scenarios
        WHERE (etude_id, revision_etude, producteur, source_id, revision_source, objet_id) = ($1, $2, $3, $4, $6, $7)
          AND incarnation_source IS NOT DISTINCT FROM $5::uuid`, cle, tx))[0];
    return { code: recu ? 201 : 200, corps: { id: existant!.id, segment, revisionEtude, revisionSource } };
  });
  res.status(r.code).json(r.corps);
});

scenariosEtudesStudio05.get("/:id/scenarios", async (req, res) => {
  if (!idEtude.safeParse(req.params.id).success) return introuvable(res);
  const compte = req.user!.id;
  const [etude] = await requete("SELECT id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [req.params.id, compte]);
  if (!etude) return introuvable(res);
  const scenarios = await requete(
    `SELECT l.id, l.revision_etude AS "revisionEtude", l.producteur, l.source_id AS "sourceId", l.revision_source AS "revisionSource",
            l.objet_id AS "objetId", l.segment,
            COALESCE(p.nom, d.name) AS "sourceNom",
            COALESCE(p.version::text, d.head_revision_id) = l.revision_source AS "sourceActuelle",
            l.auteur_source IS NOT NULL AS "auteurDisponible"
       FROM studio05_scenarios l
       LEFT JOIN sandbox_planches p ON l.producteur = '00' AND p.id = l.source_id AND p.proprietaire_id = $2 AND p.incarnation = l.incarnation_source
       LEFT JOIN studio_variants d ON l.producteur = '01' AND d.id = l.source_id
      WHERE l.etude_id = $1
        AND ((l.producteur = '00' AND EXISTS (SELECT 1 FROM sandbox_planches b WHERE b.id = l.source_id AND b.proprietaire_id = $2 AND b.incarnation = l.incarnation_source))
          OR (l.producteur = '01' AND EXISTS (SELECT 1 FROM studio_variants v JOIN studio_studies s ON s.id = v.study_id
                JOIN project_effective_access a ON a.project_id = s.project_id
               WHERE v.id = l.source_id AND a.user_id = $2 AND a.can_export)))
      ORDER BY l.id`, [req.params.id, compte]);
  res.json({ scenarios });
});
