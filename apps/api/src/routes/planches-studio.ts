/**
 * Import de la Planche dans Studio (lot IP-1b) : les Planches enregistrées sur le compte, lues par Studio pour en tirer
 * une copie. Routes du compte, montées sous `/studio/api/planches` (compte connecté exigé, 401 sinon ; jamais mises en
 * cache), en lecture seule pour l'import : la Planche n'est jamais modifiée. Les commandes rendues
 * passent ensuite par le brouillon et les routes d'enregistrement ordinaires, seules juges du droit d'écrire.
 *
 *   GET /            → { planches: [{ id, nom, version, enregistreeLe, niveaux, vide }] } ;
 *   GET /:id/import  → { planche: { id, nom, version, enregistreeLe }, convertisseur, statut: "pret", empreinteSha256,
 *                       commandes, objets, bilan, aVerifier? }, ou { planche, convertisseur, statut: "refuse", motif } ;
 *                      Planche absente **ou d'un autre compte** → 404, sans distinction.
 *
 * Routes **du compte**, hors de `/projects/:projectId/studio` : la matrice des droits X.2-02 et l'inventaire G1-03, qui
 * jugent des rôles d'un projet, ne les portent pas (d'où le nom du fichier). Leur droit est la propriété de la Planche ;
 * leurs contrats versionnés sont déclarés ici et vérifiés par `planches-studio.test.ts`.
 *   GET /mises-a-jour?projectId&studyId&variantId → { planches: [{ id, version, enregistreeLe }] } : Planches **du compte** plus
 *                      récentes que leur copie dans cette variante, et dont la copie d'origine se retrouve (IP-2) ;
 *   POST /:id/mise-a-jour/apercu, POST /:id/mise-a-jour → aperçu, puis application (`lib/studio-planche-maj.ts`).
 *
 * Le propriétaire seul importe sa Planche. La réponse ne porte ni Emplacement, ni point de base, ni parcelle
 * (`lib/planche-vers-studio.ts`).
 */
import { createHash } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { IDENTIFIANT_PLANCHE, lireModelePlanche } from "@parcours/sandbox-planche-model";
import { z } from "zod";
import { pool } from "../db/client.js";
import { requireAuth } from "../middleware/require-auth.js";
import { CONVERTISSEUR_PLANCHE, convertirPlanche } from "../lib/planche-vers-studio.js";
import { avecContrat, contratRoute } from "../lib/studio-contrats.js";
import { StudioRequestError } from "../lib/studio-commands.js";
import { apercuMajPlanche, appliquerMajPlanche, marquePlanche, planchesAMettreAJour } from "../lib/studio-planche-maj.js";

interface Ligne { id: string; nom: string; version: number; modifie_le: Date }
const fiche = (l: Ligne) => ({ id: l.id, nom: l.nom, version: l.version, enregistreeLe: l.modifie_le.toISOString() });
const sha256 = (texte: string): string => createHash("sha256").update(texte).digest("hex");

const ficheReponse = { id: z.string(), nom: z.string(), version: z.number().int(), enregistreeLe: z.string() };
const ligneBilan = z.strictObject({ code: z.string(), nombre: z.number().int(), noms: z.array(z.string()).optional(), ecart: z.number().optional() });
export const CONTRAT_PLANCHES_LISTER = contratRoute({
  id: "studio-api-planches-lister/1", routes: ["GET /studio/api/planches"], objet: "Planches enregistrées sur le compte, sans leur contenu.",
  entree: "Aucune.", statuts: [200], corps: "json", reponse: z.strictObject({ planches: z.array(z.strictObject({ ...ficheReponse, niveaux: z.number().int(), vide: z.boolean() })) }),
});
const bilan = z.strictObject({ repris: z.array(ligneBilan), converti: z.array(ligneBilan), absent: z.array(ligneBilan) });
const commandes = z.array(z.looseObject({ toolId: z.string() }));
const enteteReponse = { planche: z.strictObject(ficheReponse), convertisseur: z.literal(CONVERTISSEUR_PLANCHE) };
export const CONTRAT_PLANCHE_IMPORT = contratRoute({
  id: "studio-api-planche-import/1", routes: ["GET /studio/api/planches/:id/import"], objet: "Copie d'une Planche du compte en commandes Studio, avec son bilan ; sans position.",
  entree: "`id` : identifiant de la Planche.", statuts: [200], corps: "json",
  reponse: z.discriminatedUnion("statut", [
    z.strictObject({ ...enteteReponse, statut: z.literal("refuse"), motif: z.enum(["illisible", "vide", "position", "limites"]) }),
    z.strictObject({ ...enteteReponse, statut: z.literal("pret"), empreinteSha256: z.string().regex(/^[0-9a-f]{64}$/), commandes, objets: z.number().int(),
      bilan,
      aVerifier: z.strictObject({ nombre: z.number().int().positive(), volumes: z.number().int(), objets: z.number().int(), noms: z.array(z.string()), commandes, bilan }).optional() }),
  ]),
});

const portee = "`projectId`, `studyId`, `variantId`";
export const CONTRAT_PLANCHES_MISES_A_JOUR = contratRoute({
  id: "studio-api-planches-mises-a-jour/1", routes: ["GET /studio/api/planches/mises-a-jour"], objet: "Planches du compte plus récentes que leur copie dans une variante, ou dont l'import est resté interrompu.",
  entree: `Requête : ${portee}.`, statuts: [200], corps: "json", reponse: z.strictObject({ planches: z.array(z.strictObject({ ...ficheReponse, interrompu: z.literal(true).optional() })) }),
});
export const CONTRAT_PLANCHE_MAJ_APERCU = contratRoute({
  id: "studio-api-planche-mise-a-jour-apercu/1", routes: ["POST /studio/api/planches/:id/mise-a-jour/apercu"], objet: "Ce que la mise à jour changerait dans la variante ; rien n'est écrit.",
  entree: `Corps : ${portee}, \`prendre\` (désaccords tranchés pour la Planche), \`aVerifier\` (import interrompu : copier aussi les éléments à vérifier).`, statuts: [200], corps: "json",
  reponse: z.looseObject({ planche: z.strictObject(ficheReponse), copieLe: z.string().nullable(), baseRevisionId: z.string(), canWrite: z.boolean(), convertisseurChange: z.boolean(), sourceEnDouble: z.boolean(), empreinte: z.string() }),
});
export const CONTRAT_PLANCHE_MAJ = contratRoute({
  id: "studio-api-planche-mise-a-jour/1", routes: ["POST /studio/api/planches/:id/mise-a-jour"], objet: "Mise à jour acceptée de la variante : une révision, sous les droits d'écriture du projet.",
  entree: `Corps : ${portee}, \`prendre\`, \`aVerifier\`, \`requestId\`, \`baseRevisionId\`, \`empreinte\` de l'aperçu accepté.`, statuts: [200], corps: "json", reponse: z.strictObject({ replayed: z.boolean(), revision: z.strictObject({ id: z.string() }), fusion: z.looseObject({ type: z.literal("planche") }) }),
});

export const planchesStudioRouter = Router();
planchesStudioRouter.use(requireAuth);
planchesStudioRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const introuvable = (res: Response) => void res.status(404).json({ error: "not_found", message: "Planche introuvable." });

planchesStudioRouter.get("/", avecContrat(CONTRAT_PLANCHES_LISTER), async (req, res) => {
  const r = await pool.query<Ligne & { niveaux: number; vide: boolean }>(
    `SELECT id, nom, version, modifie_le,
       (SELECT count(*)::int FROM jsonb_object_keys(CASE jsonb_typeof(modele #> '{annotations,niveaux}') WHEN 'object' THEN modele #> '{annotations,niveaux}' ELSE '{}'::jsonb END)) AS niveaux,
       COALESCE(modele #> '{racine,occurrences}', '{}'::jsonb) = '{}'::jsonb AND COALESCE(modele #> '{racine,faces}', '{}'::jsonb) = '{}'::jsonb AS vide
     FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id`, [req.user!.id]);
  res.json({ planches: r.rows.map((l) => ({ ...fiche(l), niveaux: l.niveaux, vide: l.vide })) });
});

planchesStudioRouter.get("/:id/import", avecContrat(CONTRAT_PLANCHE_IMPORT), async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return introuvable(res);
  const l = (await pool.query<Ligne & { modele: unknown }>(
    "SELECT id, nom, version, modifie_le, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id])).rows[0];
  if (!l) return introuvable(res);
  const entete = { planche: fiche(l), convertisseur: CONVERTISSEUR_PLANCHE };
  const modele = lireModelePlanche(l.modele);
  if (!modele) return void res.json({ ...entete, statut: "refuse", motif: "illisible" });
  // Identifiants Studio stables d'un import à l'autre, sans recopier l'identifiant de la Planche dans chaque objet.
  const r = convertirPlanche(modele, marquePlanche(l.id));
  if (r.statut === "refuse") return void res.json({ ...entete, statut: "refuse", motif: r.motif });
  const { elements: _elements, ...aVerifier } = r.aVerifier ?? {};
  res.json({ ...entete, statut: "pret", empreinteSha256: sha256(JSON.stringify(l.modele)), commandes: r.commandes, objets: r.objets, bilan: r.bilan, ...(r.aVerifier ? { aVerifier } : {}) });
});

// Mise à jour d'une variante depuis sa Planche (IP-2). Refus de Studio (droits, archive, tête changée) rendus tels quels.
const studio = (rendre: (req: Request) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try { res.json(await rendre(req)); }
  catch (e) { if (e instanceof StudioRequestError) res.status(e.status).json(e.body); else next(e); }
};
planchesStudioRouter.get("/mises-a-jour", avecContrat(CONTRAT_PLANCHES_MISES_A_JOUR), studio(async (req) => ({ planches: await planchesAMettreAJour(req.user!.id, req.query) })));
planchesStudioRouter.post("/:id/mise-a-jour/apercu", avecContrat(CONTRAT_PLANCHE_MAJ_APERCU), studio((req) => apercuMajPlanche(String(req.params["id"]), req.user!.id, req.body)));
planchesStudioRouter.post("/:id/mise-a-jour", avecContrat(CONTRAT_PLANCHE_MAJ), studio((req) => appliquerMajPlanche(String(req.params["id"]), req.user!.id, req.body)));
