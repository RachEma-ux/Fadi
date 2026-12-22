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
import { decisionC5, deciderC5, refuserResteC5 } from "../lib/planche-c3-c5-decisions.js";
import express, { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { IDENTIFIANT_PLANCHE } from "@parcours/sandbox-planche-model";
import { eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import { db,pool } from "../db/client.js";
import { users } from "../db/schema.js";
import { verifyPassword } from "../lib/auth.js";
import { propositionsAgents,listerPropositionsAgent,rejouerPropositionAgent,refuserPropositionAgent,demandesVueAgent, repondreVueAgent, creerJetonAgentPlanche, jetonAgentPlancheSchema, journalAgentsPlanche, listerJetonsAgentPlanche, revoquerJetonAgentPlanche } from "../lib/sandbox-agents.js";
import { sandboxAssistantRouter } from "./sandbox-assistant.js";
import { requireAuth } from "../middleware/require-auth.js";
import { appliquerPropositionDansTransaction,refPropositionAgentSchema } from "../lib/sandbox-agents-propositions-commit.js";

/**
 * Connexion de la transaction d'acceptation. Point d'essai : le pool de test est figé (garde DB-3), un essai remplace
 * l'ouverture pour simuler un accusé de COMMIT perdu (revue de #767). En production : `pool.connect()`.
 */
export const connexionAcceptation: { ouvrir: () => Promise<PoolClient> } = { ouvrir: () => pool.connect() };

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
sandboxAgentsRouter.use("/assistant", sandboxAssistantRouter);
const versionVue = z.number().int().positive().safe();
const incarnationVue = z.string().uuid();
sandboxAgentsRouter.get("/vue/:planche", async (req,res)=>{
  const planche=String(req.params["planche"]), version=Number(req.query["version"]);
  if(!IDENTIFIANT_PLANCHE.test(planche)||!versionVue.safeParse(version).success) return void res.status(400).json({error:"invalid_input"});
  const incarnation=incarnationVue.safeParse(req.query["incarnation"]);
  // Ancien cache : ne présenter aucune demande sans l'édition exacte qu'il a chargée.
  if(!incarnation.success)return void res.json({demandes:[]});
  res.json({demandes:await demandesVueAgent(req.user!.id,planche,version,incarnation.data)});
});
sandboxAgentsRouter.post("/vue/:id/reponse",express.json({limit:"250kb"}),async (req,res)=>{
  const id=z.string().uuid().safeParse(String(req.params["id"]));
  const corps=z.object({version:versionVue,incarnation:incarnationVue.optional(),reponse:z.unknown()}).strict().safeParse(req.body);
  if(!id.success||!corps.success)return void res.status(400).json({error:"invalid_input"});
  if(!corps.data.incarnation||!await repondreVueAgent(req.user!.id,id.data,corps.data.version,corps.data.incarnation,corps.data.reponse))return void res.status(404).json({error:"not_found"});
  res.json({ok:true});
});

sandboxAgentsRouter.use(express.json({ limit: "16kb" }));

sandboxAgentsRouter.get("/propositions/:planche",async(req,res)=>{
  const planche=String(req.params["planche"]);
  if(!IDENTIFIANT_PLANCHE.test(planche))return void res.status(400).json({error:"invalid_input"});
  res.json({propositions:await listerPropositionsAgent(req.user!.id,planche)});
});
// Une réponse perdue se vérifie en lecture seule, sans renvoyer l'ordre.
const deciderSelection=(relire:boolean)=>async(req:Request,res:Response)=>{
  const lu=decisionC5.safeParse(req.body);
  if(!lu.success)return void res.status(400).json({error:"invalid_input"});
  const d=lu.data, compte=req.user!.id;
  const r=relire?null:propositionsAgents.reserver(compte,d.planche,d.id,d.empreinte);
  if(r?.indeterminee){r.fermer("indeterminee");return void res.status(409).json({error:"indeterminee"});}
  let c:PoolClient|undefined;
  let verdict:"attente"|"appliquee"|"refusee"|"partielle"="attente";
  try {
    c=await connexionAcceptation.ouvrir();
    await c.query("BEGIN");
    const resultat=await deciderC5(c,compte,d,r,relire);
    if(!resultat.ok){
      await c.query("ROLLBACK");
      return void res.status(resultat.motif==="limite"?413:409).json({error:resultat.motif});
    }
    await c.query("COMMIT");
    verdict=resultat.verdict;
    if(verdict!=="attente")propositionsAgents.cloreFraction(compte,d.planche,d.id,d.empreinte);
    res.json(resultat);
  } catch {
    await c?.query("ROLLBACK").catch(()=>undefined);
    c?.release(true);c=undefined;
    res.status(503).json({error:"indeterminee"});
  } finally {
    c?.release();
    r?.fermer("attente");
  }
};
// Deux adresses écrites en clair : le relevé des routes hors projet les lit dans le code.
sandboxAgentsRouter.post("/propositions/decider-selection",deciderSelection(false));
sandboxAgentsRouter.post("/propositions/relire-selection",deciderSelection(true));

sandboxAgentsRouter.post("/propositions/:planche/:id/refuser",async(req,res)=>{
  const planche=String(req.params["planche"]),id=z.string().uuid().safeParse(req.params["id"]);
  const d=z.object({empreinte:z.string().regex(/^[0-9a-f]{64}$/)}).strict().safeParse(req.body);
  if(!IDENTIFIANT_PLANCHE.test(planche)||!id.success||!d.success)return void res.status(400).json({error:"invalid_input"});
  // Une proposition déjà décidée en partie : seul son reste est retiré, périmé ou non.
  if((await pool.query("SELECT 1 FROM sandbox_agents_fractionnements WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3",[req.user!.id,planche,id.data])).rows.length){
    const c=await connexionAcceptation.ouvrir();
    let fait=false;
    try{
      await c.query("BEGIN");
      fait=await refuserResteC5(c,req.user!.id,planche,id.data,d.data.empreinte);
      await c.query("COMMIT");
    }catch(e){await c.query("ROLLBACK").catch(()=>undefined);throw e;}
    finally{c.release();}
    if(!fait)return void res.status(409).json({error:"indisponible"});
    propositionsAgents.cloreFraction(req.user!.id,planche,id.data,d.data.empreinte);
    return void res.json({ok:true});
  }
  const r=refuserPropositionAgent(req.user!.id,planche,id.data,d.data.empreinte);
  if(r==="absente")return void res.status(404).json({error:"not_found"});
  if(r==="indeterminee")return void res.status(409).json({error:"indeterminee"});
  res.json({ok:true});
});

// Réconciliation seule d'une issue indéterminée (contre-revue #767) : aucune écriture, aucun accord, aucun contrôle du
// dessin local. Elle dit si l'acceptation précédente a été appliquée (résultat, à adopter) ou non (proposition rouverte,
// à relire et accepter de nouveau), quels que soient l'échéance et le dessin rechargé entre-temps.
sandboxAgentsRouter.post("/propositions/reconcilier",async(req,res)=>{
  const lu=refPropositionAgentSchema.safeParse(req.body);
  if(!lu.success||lu.data.resultatScript!==undefined)return void res.status(400).json({error:"invalid_input"});
  const compte=req.user!.id,d=lu.data;
  const r=propositionsAgents.reserver(compte,d.planche,d.id,d.empreinte);
  if(!r)return void res.status(404).json({error:"not_found"});
  if(!r.indeterminee){r.fermer("attente");return void res.status(409).json({error:"non_indeterminee"});}
  const rec=await reconcilierAcceptation(compte,d,r.donnees.incarnation).catch(()=>undefined);
  if(rec===undefined){r.fermer("indeterminee");return void res.status(503).json({error:"indeterminee"});}
  if(rec==="autre"){r.fermer("perimee");return void res.status(409).json({error:"perimee"});}
  if(rec){r.fermer("appliquee");return void res.json({etat:"appliquee",planche:rec});}
  r.rouvrir();r.fermer("attente");
  res.json({etat:"absente"});
});

// L'accord humain fait sauver le résultat re-simulé et son journal dans la même transaction.
sandboxAgentsRouter.post("/propositions/accepter",async(req,res)=>{
  const lu=refPropositionAgentSchema.safeParse(req.body);
  if(!lu.success)return void res.status(400).json({error:"invalid_input"});
  const compte=req.user!.id,d=lu.data;
  const r=propositionsAgents.reserver(compte,d.planche,d.id,d.empreinte);
  if(!r)return void res.status(404).json({error:"not_found"});
  // Issue précédente indéterminée (COMMIT sans accusé ni relecture) : réconcilier sous le verrou du compte d'abord.
  if(r.indeterminee){
    const rec=await reconcilierAcceptation(compte,d,r.donnees.incarnation).catch(()=>undefined);
    if(rec===undefined){r.fermer("indeterminee");return void res.status(503).json({error:"indeterminee"});}
    // Planche retirée ou remplacée : son journal a pu disparaître avec elle, l'absence n'atteste plus rien. La
    // proposition visait une édition qui n'existe plus : périmée, jamais rouverte (contre-revue #767).
    if(rec==="autre"){r.fermer("perimee");return void res.status(409).json({error:"perimee"});}
    if(rec){r.fermer("appliquee");return void res.json(rec);}
    r.rouvrir();
  }
  let c:PoolClient|undefined,commitEnvoye=false;
  try{
    c=await connexionAcceptation.ouvrir();
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))",[compte]);
    const a=await appliquerPropositionDansTransaction(c,r,undefined,d.resultatScript);
    if(!a.ok){await c.query("ROLLBACK");r.fermer(a.motif==="perimee"?"perimee":"refusee");return void res.status(409).json({error:a.motif});}
    const texte=JSON.stringify(a.modele),taille=Buffer.byteLength(texte);
    if(taille>8*1024*1024){await c.query("ROLLBACK");r.fermer("refusee");return void res.status(413).json({error:"limite"});}
    const b=await c.query<{version:number;nom:string;modifie_le:Date;incarnation:string}>(
      "UPDATE sandbox_planches SET modele=$3::jsonb, taille=$4, version=version+1, modifie_le=now() WHERE proprietaire_id=$1 AND id=$2 RETURNING version,nom,modifie_le,incarnation",
      [compte,d.planche,texte,taille]);
    const l=b.rows[0];if(!l)throw new Error("Planche absente sous verrou");
    commitEnvoye=true;
    await c.query("COMMIT");r.fermer("appliquee");
    res.json({id:d.planche,version:l.version,nom:l.nom,modifieLe:l.modifie_le.toISOString(),incarnation:l.incarnation,modele:a.modele,libelle:a.libelle});
  }catch(e){
    // Rendre la connexion de la transaction perdue AVANT toute relecture : avec un pool d'une connexion, la relecture
    // attendrait sinon la connexion qu'elle-même retient (contre-revue #767). Une connexion en échec est détruite.
    const perdue=c;c=undefined;
    await perdue?.query("ROLLBACK").catch(()=>undefined);
    perdue?.release(true);
    // Accusé de COMMIT perdu (connexion coupée) : l'écriture a pu avoir lieu. Le journal est écrit dans la même
    // transaction que la Planche ; on le relit sur une connexion fraîche (compte, Planche, ID, empreinte) avant de
    // rouvrir la proposition, sinon un nouvel essai la dirait « périmée » alors qu'elle est appliquée (revue de #767).
    if(commitEnvoye){
      const ecrite=await reconcilierAcceptation(compte,d,r.donnees.incarnation).catch(()=>undefined);
      if(ecrite==="autre"){r.fermer("perimee");throw e;}
      if(ecrite){r.fermer("appliquee");return void res.json(ecrite);}
      // Relecture impossible : l'issue est inconnue, distincte d'une absence attestée. La proposition n'est ni rouverte
      // ni listée ; le prochain essai la réconcilie sous verrou avant toute nouvelle écriture.
      if(ecrite===undefined){r.fermer("indeterminee");throw e;}
    }
    r.fermer("attente");throw e;
  }finally{c?.release();}
});
/**
 * Relit, hors de la transaction perdue, si l'acceptation a été validée : la ligne du journal fait foi. Connexion fraîche
 * et verrou du compte (le même que l'acceptation) : une absence lue ici est attestée, pas une écriture encore en vol.
 * `null` = absence attestée sur l'incarnation d'origine ; `"autre"` = Planche retirée ou remplacée (rien d'attestable) ;
 * une erreur = issue inconnue.
 */
async function reconcilierAcceptation(compte:string,d:{planche:string;id:string;empreinte:string},incarnation:string|undefined){
  const c=await connexionAcceptation.ouvrir();
  try{
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))",[compte]);
    let r:Awaited<ReturnType<typeof lireAcceptation>>|"autre"=await lireAcceptation(c,compte,d);
    if(r===null){
      // L'absence du journal n'atteste une non-écriture que sur l'incarnation d'origine (même ligne de Planche).
      const p=await c.query<{incarnation:string}>("SELECT incarnation FROM sandbox_planches WHERE proprietaire_id=$1 AND id=$2",[compte,d.planche]);
      if(incarnation===undefined||p.rows[0]?.incarnation!==incarnation)r="autre";
    }
    await c.query("COMMIT");
    return r;
  }catch(e){await c.query("ROLLBACK").catch(()=>undefined);throw e;}
  finally{c.release();}
}
async function lireAcceptation(db:PoolClient,compte:string,d:{planche:string;id:string;empreinte:string}){
  const j=await db.query("SELECT 1 FROM sandbox_agents_propositions_acceptees WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3 AND empreinte=$4",
    [compte,d.planche,d.id,d.empreinte]);
  if(!j.rowCount)return null;
  const p=await db.query<{version:number;nom:string;modifie_le:Date;incarnation:string;modele:unknown}>(
    "SELECT version,nom,modifie_le,incarnation,modele FROM sandbox_planches WHERE proprietaire_id=$1 AND id=$2",[compte,d.planche]);
  const l=p.rows[0];if(!l)return null;
  const demande=await db.query<{demande:{proposition?:{nom?:string}}}>(
    "SELECT demande FROM sandbox_agents_propositions_acceptees WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3",[compte,d.planche,d.id]);
  return {id:d.planche,version:l.version,nom:l.nom,modifieLe:l.modifie_le.toISOString(),incarnation:l.incarnation,modele:l.modele,
    libelle:demande.rows[0]?.demande?.proposition?.nom??"",reconciliee:true};
}
sandboxAgentsRouter.get("/propositions/:planche/journal",async(req,res)=>{
  const planche=String(req.params["planche"]);
  if(!IDENTIFIANT_PLANCHE.test(planche))return void res.status(400).json({error:"invalid_input"});
  const r=await pool.query<{id:string;empreinte:string;demande:unknown;cree_le:Date}>(
    "SELECT id,empreinte,demande,cree_le FROM sandbox_agents_propositions_acceptees WHERE proprietaire_id=$1 AND planche_id=$2 ORDER BY cree_le DESC,id LIMIT 50",
    [req.user!.id,planche]);
  // Une proposition décidée en partie n'est pas « acceptée » : ses décisions, elles, se retrouvent ici.
  const parties=await pool.query<{id:string;empreinte:string;demande:unknown;cree_le:Date;acceptes:number;refuses:number}>(
    `SELECT f.id,f.empreinte,f.demande,max(d.cree_le) AS cree_le,
       (count(a.indice) FILTER (WHERE d.choix='accepter'))::int AS acceptes,(count(a.indice) FILTER (WHERE d.choix='refuser'))::int AS refuses
     FROM sandbox_agents_fractionnements f JOIN sandbox_agents_decisions d ON d.proposition=f.id
       JOIN sandbox_agents_actions_decidees a ON a.proposition=d.proposition AND a.decision=d.decision
     WHERE f.proprietaire_id=$1 AND f.planche_id=$2 GROUP BY f.id ORDER BY max(d.cree_le) DESC,f.id LIMIT 50`,[req.user!.id,planche]);
  const entrees=[...r.rows,...parties.rows.map(({acceptes,refuses,...x})=>({...x,partielle:{acceptes,refuses}}))]
    .sort((a,b)=>b.cree_le.getTime()-a.cree_le.getTime()).slice(0,50);
  res.json({propositions:entrees.map(x=>({...x,acteur:"agent",date:x.cree_le.toISOString()}))});
});

sandboxAgentsRouter.post("/propositions/:planche/:id/rejouer",async(req,res)=>{
  const planche=String(req.params["planche"]),id=z.string().uuid().safeParse(req.params["id"]);
  if(!IDENTIFIANT_PLANCHE.test(planche)||!id.success)return void res.status(400).json({error:"invalid_input"});
  if(!await rejouerPropositionAgent(req.user!.id,planche,id.data))return void res.status(409).json({error:"indisponible"});
  res.json({ok:true});
});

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
