/**
 * Agents de la Planche, lot 1 (famille F23 ; point 44 accordé par le maître d'ouvrage le 29 novembre 2026) — routes de
 * la **personne** (session humaine, compte connecté exigé, 401 sinon ; jamais mises en cache), montées sous
 * `/sandbox/agents`. Un jeton d'agent n'est pas une session et ne peut atteindre aucune de ces routes.
 *
 *   GET  /jetons                → { jetons: [{ id, nom, plancheId, nomPlanche, creeLe, expireLe, revoqueLe, dernierUsageLe }] }
 *   POST /jetons                { nom, motDePasse, plancheId | null, joursValidite? } → 201 { id, nom, plancheId, jeton, expireLe } :
 *                               le jeton n'est rendu qu'ici ; mot de passe faux → 403 invalid_password ; 10 refus par
 *                               compte et par 15 min → 429 ;
 *   POST /jetons/:id/revoquer   → { id, revoque: true } ; jeton d'un autre compte ou inconnu → 404 ;
 *   GET  /journal               → { evenements: [...] } (200 derniers, du plus récent au plus ancien).
 */
import express, { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { IDENTIFIANT_PLANCHE } from "@parcours/sandbox-planche-model";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { users } from "../db/schema.js";
import { verifyPassword } from "../lib/auth.js";
import { demandesVueAgent, repondreVueAgent, creerJetonAgentPlanche, jetonAgentPlancheSchema, journalAgentsPlanche, listerJetonsAgentPlanche, revoquerJetonAgentPlanche } from "../lib/sandbox-agents.js";
import { requireAuth } from "../middleware/require-auth.js";

const prive = (_req: unknown, res: Response, next: () => void) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};

/**
 * Mot de passe redemandé à la création d'un jeton : les essais faux sont comptés par compte (10 par 15 min, seuls les
 * refus comptent), comme pour les jetons de Studio, pour qu'une session volée ne puisse pas deviner le mot de passe.
 */
const essaisMotDePasse = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `jeton-agent-planche:${req.user?.id ?? ""}`,
  message: { error: "too_many_attempts", message: "Trop de mots de passe essayés : réessayez dans quelques minutes." },
});

export const sandboxAgentsRouter = Router();
sandboxAgentsRouter.use(requireAuth);
sandboxAgentsRouter.use(prive);
const versionVue = z.number().int().positive().safe();
sandboxAgentsRouter.get("/vue/:planche", async (req,res)=>{
  const planche=String(req.params["planche"]), version=Number(req.query["version"]);
  if(!IDENTIFIANT_PLANCHE.test(planche)||!versionVue.safeParse(version).success) return void res.status(400).json({error:"invalid_input"});
  res.json({demandes:await demandesVueAgent(req.user!.id,planche,version)});
});
sandboxAgentsRouter.post("/vue/:id/reponse",express.json({limit:"250kb"}),async (req,res)=>{
  const id=z.string().uuid().safeParse(String(req.params["id"]));
  const corps=z.object({version:versionVue,reponse:z.unknown()}).strict().safeParse(req.body);
  if(!id.success||!corps.success)return void res.status(400).json({error:"invalid_input"});
  if(!await repondreVueAgent(req.user!.id,id.data,corps.data.version,corps.data.reponse))return void res.status(404).json({error:"not_found"});
  res.json({ok:true});
});

sandboxAgentsRouter.use(express.json({ limit: "16kb" }));

sandboxAgentsRouter.get("/jetons", async (req, res) => {
  res.json(await listerJetonsAgentPlanche(req.user!.id));
});

sandboxAgentsRouter.post("/jetons", essaisMotDePasse, async (req, res) => {
  const lu = jetonAgentPlancheSchema.safeParse(req.body);
  if (!lu.success) return void res.status(400).json({ error: "invalid_input", message: "Champs invalides.", champs: [...new Set(lu.error.issues.map((i) => String(i.path[0] ?? "")))] });
  const [compte] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, req.user!.id)).limit(1);
  if (!compte?.passwordHash || !(await verifyPassword(compte.passwordHash, lu.data.motDePasse))) {
    return void res.status(403).json({ error: "invalid_password", message: "Mot de passe incorrect." });
  }
  res.status(201).json(await creerJetonAgentPlanche(req.user!.id, lu.data.nom, lu.data.plancheId, lu.data.joursValidite));
});

sandboxAgentsRouter.post("/jetons/:id/revoquer", async (req, res) => {
  const r = await revoquerJetonAgentPlanche(req.user!.id, String(req.params["id"]));
  if (!r) return void res.status(404).json({ error: "not_found", message: "Jeton introuvable." });
  res.json(r);
});

sandboxAgentsRouter.get("/journal", async (req, res) => {
  res.json(await journalAgentsPlanche(req.user!.id));
});
