/**
 * Import de la Planche dans Studio (lot IP-1b) : les Planches enregistrées sur le compte, lues par Studio pour en tirer
 * une copie. Routes du compte, montées sous `/studio/api/planches` (compte connecté exigé, 401 sinon ; jamais mises en
 * cache), en lecture seule : la Planche n'est jamais modifiée, rien n'est écrit dans Studio. Les commandes rendues
 * passent ensuite par le brouillon et les routes d'enregistrement ordinaires, seules juges du droit d'écrire.
 *
 *   GET /            → { planches: [{ id, nom, version, enregistreeLe, niveaux, vide }] } ;
 *   GET /:id/import  → { planche: { id, nom, version, enregistreeLe }, convertisseur, statut: "pret", empreinteSha256,
 *                       commandes, objets, bilan }, ou { planche, convertisseur, statut: "refuse", motif } ;
 *                      Planche absente **ou d'un autre compte** → 404, sans distinction.
 *
 * Le propriétaire seul importe sa Planche. La réponse ne porte ni Emplacement, ni point de base, ni parcelle
 * (`lib/planche-vers-studio.ts`).
 */
import { createHash } from "node:crypto";
import { Router, type Response } from "express";
import { IDENTIFIANT_PLANCHE, lireModelePlanche } from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { requireAuth } from "../middleware/require-auth.js";
import { CONVERTISSEUR_PLANCHE, convertirPlanche } from "../lib/planche-vers-studio.js";

interface Ligne { id: string; nom: string; version: number; modifie_le: Date }
const fiche = (l: Ligne) => ({ id: l.id, nom: l.nom, version: l.version, enregistreeLe: l.modifie_le.toISOString() });
const sha256 = (texte: string): string => createHash("sha256").update(texte).digest("hex");

export const studioPlanchesRouter = Router();
studioPlanchesRouter.use(requireAuth);
studioPlanchesRouter.use((_req, res, next) => { res.setHeader("Cache-Control", "private, no-store"); next(); });

const introuvable = (res: Response) => void res.status(404).json({ error: "not_found", message: "Planche introuvable." });

studioPlanchesRouter.get("/", async (req, res) => {
  const r = await pool.query<Ligne & { niveaux: number; vide: boolean }>(
    `SELECT id, nom, version, modifie_le,
       (SELECT count(*)::int FROM jsonb_object_keys(CASE jsonb_typeof(modele #> '{annotations,niveaux}') WHEN 'object' THEN modele #> '{annotations,niveaux}' ELSE '{}'::jsonb END)) AS niveaux,
       COALESCE(modele #> '{racine,occurrences}', '{}'::jsonb) = '{}'::jsonb AND COALESCE(modele #> '{racine,faces}', '{}'::jsonb) = '{}'::jsonb AS vide
     FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id`, [req.user!.id]);
  res.json({ planches: r.rows.map((l) => ({ ...fiche(l), niveaux: l.niveaux, vide: l.vide })) });
});

studioPlanchesRouter.get("/:id/import", async (req, res) => {
  const id = String(req.params["id"]);
  if (!IDENTIFIANT_PLANCHE.test(id)) return introuvable(res);
  const l = (await pool.query<Ligne & { modele: unknown }>(
    "SELECT id, nom, version, modifie_le, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [req.user!.id, id])).rows[0];
  if (!l) return introuvable(res);
  const entete = { planche: fiche(l), convertisseur: CONVERTISSEUR_PLANCHE };
  const modele = lireModelePlanche(l.modele);
  if (!modele) return void res.json({ ...entete, statut: "refuse", motif: "illisible" });
  // Identifiants Studio stables d'un import à l'autre, sans recopier l'identifiant de la Planche dans chaque objet.
  const r = convertirPlanche(modele, `pl-${sha256(l.id).slice(0, 8)}`);
  if (r.statut === "refuse") return void res.json({ ...entete, statut: "refuse", motif: r.motif });
  res.json({ ...entete, statut: "pret", empreinteSha256: sha256(JSON.stringify(l.modele)), commandes: r.commandes, objets: r.objets, bilan: r.bilan });
});
