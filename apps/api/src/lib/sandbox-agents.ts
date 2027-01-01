/**
 * Agents de la Planche, lot 1 (famille F23 ; point 44 accordé par le maître d'ouvrage le 29 novembre 2026) — partie
 * serveur. Même règles que l'adaptateur de Studio (`lib/studio-agents.ts`) :
 *  - **jetons d'agent** créés par la personne (session humaine, mot de passe redemandé par la route), liés à son compte,
 *    montrés une seule fois (seule l'empreinte SHA-256 est gardée), expirants (1 à 90 jours) et révocables ; portée :
 *    une Planche ou toutes les Planches du compte. Un jeton n'ouvre que `/mcp/planche` ; il n'est jamais une session ;
 *  - l'agent lit la **version enregistrée sur le serveur** (`sandbox_planches`), jamais plus que sa portée ; une Planche
 *    hors de la portée est introuvable pour lui ;
 *  - **journal** `sandbox_agents_journal` : chaque appel d'outil (acteur `agent`) et chaque geste sur les jetons (acteur
 *    `humain`), relu par la personne dans la boîte « Agents ».
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  catalogueMcpProposition,creerFilePropositionsAgents,simulerPropositionAgent,lireDemandeProposition,lireDemandeScriptAgent,ciblesPorteeProposition,empreintePlanche,
  presentationPourAgent,simulerPresentationAgent,ESSAIS_MAX,type DemandePresentationAgent,
  type ClePropositionAgent,
  dansPorteeJeton, emprisesPourAgent, lireModelePlanche, quantitesPourAgent, IDENTIFIANT_PLANCHE, JOURS_JETON_AGENT, MAX_NOM_JETON_AGENT, PREFIXE_JETON_AGENT_PLANCHE,
  type GestionnairesMcpPlanche, type NomOutilMcpPlanche, type PorteeJetonAgent, type ResultatOutilMcpPlanche,
} from "@parcours/sandbox-planche-model";
import { pool } from "../db/client.js";
import { LEGENDE_APERCU } from "./apercu-agent.js";
import { calculerPourAgent } from "./calcul-agent.js";
import { newId } from "./ids.js";
import { pourAgentAPart } from "./quantites-a-part.js";
import { pontAgents, reponsePontSchema, type ClePont, type TypePont } from "./sandbox-agents-pont.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Création d'un jeton : nom, mot de passe du compte, portée (une Planche ou `null` = toutes), validité en jours. */
export const jetonAgentPlancheSchema = z.object({
  nom: z.string().trim().min(1).max(MAX_NOM_JETON_AGENT),
  motDePasse: z.string().min(1).max(1024),
  plancheId: z.string().regex(IDENTIFIANT_PLANCHE).nullable(),
  joursValidite: z.number().int().min(JOURS_JETON_AGENT.min).max(JOURS_JETON_AGENT.max).optional(),
}).strict();

export interface ContexteAgentPlanche {
  readonly proprietaireId: string;
  readonly jetonId: string;
  readonly portee: PorteeJetonAgent;
}

type Acteur = "agent" | "humain";
type Action = "jeton.creer" | "jeton.revoquer" | "outil.appeler";
async function journal(proprietaireId: string, acteur: Acteur, action: Action, x: { jetonId?: string | null; outil?: string | null; plancheId?: string | null } = {}): Promise<void> {
  await pool.query(
    "INSERT INTO sandbox_agents_journal (id, proprietaire_id, jeton_id, acteur, action, outil, planche_id) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    [newId("sandbox_agent_evenement"), proprietaireId, x.jetonId ?? null, acteur, action, x.outil ?? null, x.plancheId ?? null],
  );
}

// ——— Jetons ———

interface LigneJeton {
  id: string;
  nom: string;
  planche_id: string | null;
  cree_le: Date;
  expire_le: Date;
  revoque_le: Date | null;
  dernier_usage_le: Date | null;
  nom_planche: string | null;
}
const vueJeton = (l: LigneJeton) => ({
  id: l.id, nom: l.nom, plancheId: l.planche_id, nomPlanche: l.nom_planche, creeLe: l.cree_le.toISOString(), expireLe: l.expire_le.toISOString(),
  revoqueLe: iso(l.revoque_le), dernierUsageLe: iso(l.dernier_usage_le),
});
export type VueJetonAgentPlanche = ReturnType<typeof vueJeton>;

export async function creerJetonAgentPlanche(proprietaireId: string, nom: string, plancheId: string | null, jours: number = JOURS_JETON_AGENT.defaut, maintenant = new Date()) {
  const jeton = `${PREFIXE_JETON_AGENT_PLANCHE}${randomBytes(32).toString("base64url")}`;
  const id = newId("sandbox_agent_jeton");
  const expire = new Date(maintenant.getTime() + jours * 86_400_000);
  const sql = "INSERT INTO sandbox_agents_jetons (id, proprietaire_id, nom, empreinte, planche_id, cree_le, expire_le) VALUES ($1, $2, $3, $4, $5, $6, $7)";
  const args = [id, proprietaireId, nom, sha(jeton), plancheId, maintenant, expire];
  if (plancheId === null) await pool.query(sql, args);
  else {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Même verrou que le retrait : un nouveau jeton ne peut se glisser dans sa liste de révocations.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('sandbox_planches:' || $1))", [proprietaireId]);
      await client.query(sql, args);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw e;
    } finally { client.release(); }
  }
  await journal(proprietaireId, "humain", "jeton.creer", { jetonId: id, plancheId });
  // Le jeton n'est rendu qu'ici, une fois.
  return { id, nom, plancheId, jeton, expireLe: expire.toISOString() };
}

export async function listerJetonsAgentPlanche(proprietaireId: string) {
  const r = await pool.query<LigneJeton>(
    `SELECT j.id, j.nom, j.planche_id, j.cree_le, j.expire_le, j.revoque_le, j.dernier_usage_le, p.nom AS nom_planche
       FROM sandbox_agents_jetons j
       LEFT JOIN sandbox_planches p ON p.proprietaire_id = j.proprietaire_id AND p.id = j.planche_id
      WHERE j.proprietaire_id = $1
        AND (j.revoque_le IS NULL AND j.expire_le > now()
             OR j.id IN (SELECT id FROM sandbox_agents_jetons WHERE proprietaire_id = $1 AND (revoque_le IS NOT NULL OR expire_le <= now())
                         ORDER BY cree_le DESC, id LIMIT 100))
      ORDER BY j.cree_le DESC, j.id`,
    [proprietaireId],
  );
  // Tous les jetons encore actifs sont rendus (chacun doit rester révocable dans la boîte) ; des jetons révoqués ou
  // expirés, seuls les 100 plus récents.
  return { jetons: r.rows.map(vueJeton) };
}

/** Révocation par la personne ; `null` si le jeton n'est pas le sien (rien n'est divulgué). */
export async function revoquerJetonAgentPlanche(proprietaireId: string, id: string): Promise<{ id: string; revoque: true } | null> {
  const r = await pool.query<{ revoque_le: Date | null }>("SELECT revoque_le FROM sandbox_agents_jetons WHERE proprietaire_id = $1 AND id = $2", [proprietaireId, id]);
  const l = r.rows[0];
  if (!l) return null;
  if (!l.revoque_le) {
    await pool.query("UPDATE sandbox_agents_jetons SET revoque_le = now() WHERE proprietaire_id = $1 AND id = $2 AND revoque_le IS NULL", [proprietaireId, id]);
    pontAgents.retireJeton(proprietaireId,id);
    propositionsAgents.revoquer(proprietaireId,id);
    presentationsAgents.revoquer(proprietaireId,id);
    await journal(proprietaireId, "humain", "jeton.revoquer", { jetonId: id });
  }
  return { id, revoque: true };
}

/** Jeton présenté (`Authorization: Bearer …`) → contexte ; null : absent, inconnu, expiré, révoqué ou compte inactif. */
export async function resoudreJetonAgentPlanche(entete: string | undefined, maintenant = new Date()): Promise<ContexteAgentPlanche | null> {
  const m = /^Bearer\s+(\S+)$/.exec(entete ?? "");
  if (!m || !m[1]!.startsWith(PREFIXE_JETON_AGENT_PLANCHE)) return null;
  const r = await pool.query<{ id: string; proprietaire_id: string; planche_id: string | null }>(
    `SELECT j.id, j.proprietaire_id, j.planche_id
       FROM sandbox_agents_jetons j JOIN users u ON u.id = j.proprietaire_id
      WHERE j.empreinte = $1 AND j.revoque_le IS NULL AND j.expire_le > $2 AND u.status = 'active' AND u.deletion_requested_at IS NULL`,
    [sha(m[1]!), maintenant],
  );
  const l = r.rows[0];
  if (!l) return null;
  await pool.query("UPDATE sandbox_agents_jetons SET dernier_usage_le = $2 WHERE id = $1", [l.id, maintenant]);
  return { proprietaireId: l.proprietaire_id, jetonId: l.id, portee: l.planche_id };
}

// ——— Journal ———

export async function journalAgentsPlanche(proprietaireId: string) {
  const r = await pool.query<{ id: string; jeton_id: string | null; nom_jeton: string | null; acteur: Acteur; action: Action; outil: string | null; planche_id: string | null; nom_planche: string | null; le: Date }>(
    `SELECT e.id, e.jeton_id, j.nom AS nom_jeton, e.acteur, e.action, e.outil, e.planche_id, p.nom AS nom_planche, e.le
       FROM sandbox_agents_journal e
       LEFT JOIN sandbox_agents_jetons j ON j.id = e.jeton_id
       LEFT JOIN sandbox_planches p ON p.proprietaire_id = e.proprietaire_id AND p.id = e.planche_id
      WHERE e.proprietaire_id = $1
      ORDER BY e.le DESC, e.id
      LIMIT 200`,
    [proprietaireId],
  );
  return {
    evenements: r.rows.map((e) => ({ id: e.id, jetonId: e.jeton_id, nomJeton: e.nom_jeton, acteur: e.acteur, action: e.action, outil: e.outil, plancheId: e.planche_id, nomPlanche: e.nom_planche, le: e.le.toISOString() })),
  };
}

// ——— Outils MCP ———

interface LignePlanche { id: string; nom: string; version: number; modifie_le: Date }
const fiche = (l: LignePlanche) => ({ id: l.id, nom: l.nom, version: l.version, modifieLe: l.modifie_le.toISOString() });

async function listerPlanches(ctx: ContexteAgentPlanche) {
  const r = ctx.portee === null
    ? await pool.query<LignePlanche>("SELECT id, nom, version, modifie_le FROM sandbox_planches WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id", [ctx.proprietaireId])
    : await pool.query<LignePlanche>("SELECT id, nom, version, modifie_le FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [ctx.proprietaireId, ctx.portee]);
  return { portee: ctx.portee === null ? "toutes" : "une", planches: r.rows.map(fiche) };
}

async function lirePlanche(ctx: ContexteAgentPlanche, plancheId: string, quantites = false): Promise<ResultatOutilMcpPlanche> {
  const introuvable = { contenu: { error: "not_found", message: "Planche introuvable dans la portée du jeton, ou pas encore enregistrée sur le serveur." }, erreur: true };
  if (!dansPorteeJeton(ctx.portee, plancheId)) return introuvable;
  const r = await pool.query<LignePlanche & { modele: unknown }>("SELECT id, nom, version, modifie_le, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [ctx.proprietaireId, plancheId]);
  const l = r.rows[0];
  if (!l) return introuvable;
  if (!quantites) return { contenu: { ...fiche(l), unite: "m", modele: l.modele }, erreur: false };
  const modele = lireModelePlanche(l.modele);
  if (!modele) return { contenu: { ...fiche(l), source: "version_enregistree", etat: "non_evalue", motif: "modele_non_lisible", quantites: null }, erreur: false };
  // Au-delà de la garde tenue dans l'API, le calcul se refait dans un processus à part, avec la garde de l'écran.
  const court = quantitesPourAgent(modele);
  const mesures = court.etat === "non_evalue" && court.motif === "budget_metres_depasse" ? await pourAgentAPart(ctx.proprietaireId, modele, { tache: "quantites" }) : court;
  return { contenu: { ...fiche(l), source: "version_enregistree", ...mesures, ...(mesures.etat === "non_evalue" ? { quantites: null } : {}) }, erreur: false };
}

/**
 * A15.1, `planche_emprises` : boîtes englobantes calculées sur la version enregistrée (décision D2), jamais sur la copie
 * du navigateur. Traçabilité : identifiant, version et empreinte de la Planche lue. Hors portée ou absente : introuvable.
 */
async function lireEmprises(ctx: ContexteAgentPlanche, plancheId: string, objets: readonly string[] | undefined): Promise<ResultatOutilMcpPlanche> {
  const introuvable = { contenu: { error: "not_found", message: "Planche introuvable dans la portée du jeton, ou pas encore enregistrée sur le serveur." }, erreur: true };
  if (!dansPorteeJeton(ctx.portee, plancheId)) return introuvable;
  const r = await pool.query<LignePlanche & { modele: unknown }>("SELECT id, nom, version, modifie_le, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [ctx.proprietaireId, plancheId]);
  const l = r.rows[0];
  if (!l) return introuvable;
  const modele = lireModelePlanche(l.modele);
  if (!modele) return { contenu: { ...fiche(l), source: "version_enregistree", etat: "non_evalue", motif: "modele_non_lisible" }, erreur: false };
  const court = emprisesPourAgent(modele, objets);
  const emprises = court.etat === "non_evalue" && court.motif === "budget_metres_depasse" ? await pourAgentAPart(ctx.proprietaireId, modele, { tache: "emprises", objets }) : court;
  return { contenu: { ...fiche(l), source: "version_enregistree", empreinte: empreintePlanche(modele), unite: "m",
    coordonnees: "locales_planche", ...emprises }, erreur: false };
}

async function versionJetonPont(cle:Omit<ClePont,"version"|"incarnation">):Promise<{version:number;incarnation:string;nom_jeton:string}|null>{
  const q=await pool.query<{version:number;incarnation:string;nom_jeton:string}>(
    `SELECT p.version, p.incarnation, j.nom AS nom_jeton
       FROM sandbox_planches p JOIN sandbox_agents_jetons j ON j.proprietaire_id=p.proprietaire_id
       JOIN users u ON u.id=p.proprietaire_id
      WHERE p.proprietaire_id=$1 AND p.id=$2 AND j.id=$3 AND (j.planche_id IS NULL OR j.planche_id=p.id)
        AND j.revoque_le IS NULL AND j.expire_le>now() AND u.status='active'`,
    [cle.compte,cle.planche,cle.destinataire]);
  return q.rows[0]??null;
}

export async function demandesVueAgent(compte:string,planche:string,version:number,incarnation:string){
  const ds=pontAgents.enAttente(compte,planche,version,incarnation);
  const etats=await Promise.all(ds.map(d=>versionJetonPont(d)));
  return ds.flatMap((d,i)=>etats[i]?.version===version&&etats[i]?.incarnation===incarnation?
    [{id:d.id,nomJeton:etats[i]!.nom_jeton,type:d.type,version,incarnation,expiration:d.expiration}]:[]);
}

export async function repondreVueAgent(compte:string,id:string,version:number,incarnation:string,brut:unknown):Promise<boolean>{
  const reponse=reponsePontSchema.safeParse(brut), d=pontAgents.demande(compte,id);
  if(!reponse.success||!d||d.version!==version||d.incarnation!==incarnation)return false;
  const actif=await versionJetonPont(d);
  return actif?.version===d.version&&actif.incarnation===incarnation&&pontAgents.repondre(d,id,reponse.data);
}

async function lireVueAgent(ctx:ContexteAgentPlanche,type:TypePont,plancheId:string,id?:string):Promise<ResultatOutilMcpPlanche>{
  const absent={contenu:{error:"not_found",message:"Planche introuvable dans la portée du jeton, ou pas encore enregistrée sur le serveur."},erreur:true};
  if(!dansPorteeJeton(ctx.portee,plancheId))return absent;
  const k={compte:ctx.proprietaireId,destinataire:ctx.jetonId,planche:plancheId,type};
  const ouvert=await versionJetonPont(k);
  if(!ouvert)return absent;
  const cle={...k,version:ouvert.version,incarnation:ouvert.incarnation};
  const base={source:"vue_autorisee",type,plancheId,version:cle.version};
  const manque={contenu:{...base,etat:"non_evalue",resultat:null},erreur:false};
  if(!id){
    const d=pontAgents.ouvrir(cle,ouvert.nom_jeton);
    if(!d)return manque;
    return {contenu:{...base,etat:"en_attente",demandeId:d.id,expiration:d.expiration},erreur:false};
  }
  const e=pontAgents.prendre(cle,id);
  if(e.etat==="attente")return {contenu:{...base,etat:"en_attente",demandeId:id},erreur:false};
  if(e.etat==="incarnation_modifiee")return {contenu:{...manque.contenu,motif:"incarnation_modifiee"},erreur:false};
  if(e.etat!=="pret"||e.reponse.type==="refus")return manque;
  if(e.reponse.type==="selection")return {contenu:{...base,etat:"evalue",resultat:{ids:e.reponse.ids,chemin:e.reponse.chemin}},erreur:false};
  return {contenu:{...base,etat:"evalue",resultat:{mimeType:"image/png"}},imagePng:e.reponse.png,erreur:false};
}

// Horloge lue à chaque appel (une référence capturée ignorerait l'horloge simulée des tests).
export const propositionsAgents=creerFilePropositionsAgents({maintenant:()=>Date.now(),id:randomUUID,
  programmer:(fn,ms)=>{setTimeout(fn,ms).unref();}});
/** Propositions de présentation (AP-1) : même file bornée, à part, car la personne les lit dans « Plan de vol ». */
export const presentationsAgents=creerFilePropositionsAgents<DemandePresentationAgent,null>({maintenant:()=>Date.now(),id:randomUUID,
  programmer:(fn,ms)=>{setTimeout(fn,ms).unref();}});
async function donnerBaseProposition(cle:ClePropositionAgent){
  const r=await pool.query<{version:number;modele:unknown;nom_jeton:string;incarnation:string}>(
    `SELECT p.version,p.modele,p.incarnation,j.nom AS nom_jeton
       FROM sandbox_planches p JOIN sandbox_agents_jetons j ON j.proprietaire_id=p.proprietaire_id
       JOIN users u ON u.id=p.proprietaire_id
      WHERE p.proprietaire_id=$1 AND p.id=$2 AND j.id=$3 AND (j.planche_id IS NULL OR j.planche_id=p.id)
        AND j.revoque_le IS NULL AND j.expire_le>now() AND u.status='active'`,
    [cle.compte,cle.planche,cle.jeton]);
  return r.rows[0]??null;
}
async function proposer(ctx:ContexteAgentPlanche,planche:string,brut:unknown,script=false,incarnationAttendue?:string):Promise<ResultatOutilMcpPlanche>{
  const absent={contenu:{error:"not_found"},erreur:true};
  if(!dansPorteeJeton(ctx.portee,planche))return absent;
  const cle={compte:ctx.proprietaireId,planche,jeton:ctx.jetonId};
  // Vérifier la file avant la simulation, puis une seconde fois au dépôt.
  if(propositionsAgents.lister(cle.compte,cle.planche).length>=4)return {contenu:{etat:"indisponible"},erreur:false};
  const b=await donnerBaseProposition(cle);
  if(!b)return absent;
  if(incarnationAttendue!==undefined&&b.incarnation!==incarnationAttendue)return {contenu:{etat:"refusee",motif:"perimee"},erreur:false};
  const m=lireModelePlanche(b.modele);
  if(!m)return {contenu:{etat:"refusee",motif:"modele"},erreur:false};
  let p;
  if(script){
    // Avant l'accord, ne calculer aucun geste : seulement syntaxe, portée, version et empreinte de départ.
    const demande=lireDemandeScriptAgent(brut);
    if(!demande||demande.versionBase!==b.version||!ciblesPorteeProposition(m,demande.portee))
      return {contenu:{etat:"refusee",motif:!demande?"invalide":demande.versionBase!==b.version?"perimee":"portee"},erreur:false};
    p=propositionsAgents.ajouter({...cle,empreinte:sha(JSON.stringify(demande)),nomJeton:b.nom_jeton,incarnation:b.incarnation,
      base:empreintePlanche(m),demande,bilan:{crees:[],modifies:[],effaces:[]}});
  }else{
    const a=simulerPropositionAgent(m,b.version,brut);
    if(!a.ok)return {contenu:{etat:"refusee",motif:a.raison},erreur:false};
    p=propositionsAgents.ajouter({...cle,empreinte:sha(JSON.stringify(a.demande)),nomJeton:b.nom_jeton,incarnation:b.incarnation,base:a.base,demande:a.demande,bilan:a.bilan});
  }

  return {contenu:p?{etat:"attente",propositionId:p.id,expiration:p.expiration}:{etat:"indisponible"},erreur:false};
}
const PRESENTATION_ABSENTE:ResultatOutilMcpPlanche={contenu:{error:"not_found",message:"Planche introuvable dans la portée du jeton, ou pas encore enregistrée sur le serveur."},erreur:true};
/** AP-1 : plan de vol accepté, ambiance et chiffres citables. Ni le dessin, ni son emplacement (`presentationPourAgent`). */
async function lirePresentation(ctx:ContexteAgentPlanche,planche:string):Promise<ResultatOutilMcpPlanche>{
  if(!dansPorteeJeton(ctx.portee,planche))return PRESENTATION_ABSENTE;
  const b=await donnerBaseProposition({compte:ctx.proprietaireId,planche,jeton:ctx.jetonId});
  if(!b)return PRESENTATION_ABSENTE;
  const m=lireModelePlanche(b.modele);
  const base={id:planche,version:b.version,source:"version_enregistree"};
  return {contenu:m?{...base,etat:"evalue",...presentationPourAgent(m)}:{...base,etat:"non_evalue",motif:"modele_non_lisible"},erreur:false};
}
/** AP-1 : dépôt contrôlé par le modèle. Le serveur compte les essais lui-même ; un essai remplace le précédent du jeton. */
async function proposerPresentation(ctx:ContexteAgentPlanche,planche:string,brut:unknown):Promise<ResultatOutilMcpPlanche>{
  if(!dansPorteeJeton(ctx.portee,planche))return PRESENTATION_ABSENTE;
  const cle={compte:ctx.proprietaireId,planche,jeton:ctx.jetonId};
  const b=await donnerBaseProposition(cle);
  if(!b)return PRESENTATION_ABSENTE;
  const refus=(motif:string,x:object={}):ResultatOutilMcpPlanche=>({contenu:{etat:"refusee",motif,...x},erreur:false});
  const m=lireModelePlanche(b.modele);
  if(!m)return refus("modele");
  const essai=presentationsAgents.essais(cle,d=>d.versionBase===b.version)+1;
  if(essai>ESSAIS_MAX)return refus("essai",{message:"Trois essais déposés : attendre la décision de la personne."});
  const a=simulerPresentationAgent(m,b.version,brut);
  if(!a.ok)return refus(a.raison,a.problemes?{problemes:a.problemes}:{});
  const demande:DemandePresentationAgent={...a.demande,presentation:{...a.demande.presentation,essai}};
  // Aucune attente entre le compte des essais et le dépôt : deux appels simultanés ne passent pas la limite.
  const p=presentationsAgents.remplacer({...cle,empreinte:sha(JSON.stringify(demande)),nomJeton:b.nom_jeton,
    incarnation:b.incarnation,base:a.base,demande,bilan:null});
  return {contenu:p?{etat:"attente",propositionId:p.id,expiration:p.expiration,essai,essaisMax:ESSAIS_MAX}:{etat:"indisponible"},erreur:false};
}
/** Propositions de présentation de la personne ; un jeton révoqué ou expiré retire les siennes, relu en base à chaque lecture. */
export async function listerPresentationsAgent(compte:string,planche:string){
  const ds=presentationsAgents.lister(compte,planche);
  const b=await Promise.all(ds.map(d=>versionJetonPont({compte:d.compte,planche:d.planche,destinataire:d.jeton,type:"selection"})));
  return ds.flatMap((d,i)=>b[i]?[{id:d.id,nomJeton:d.nomJeton,empreinte:d.empreinte,expiration:d.expiration,base:d.base,demande:d.demande,
    ...(d.indeterminee?{indeterminee:true as const,perimee:false}:{perimee:b[i]!.version!==d.demande.versionBase||b[i]!.incarnation!==d.incarnation})}]:[]);
}
/**
 * Aperçu d'une proposition en attente de CE jeton (A15, manque M3) : le lot rejoué à blanc sur la version enregistrée,
 * comme au dépôt mais dans un programme à part (`calcul-agent.ts`) ; ni la Planche ni la proposition ne changent. Une version avancée depuis ne donne pas d'aperçu.
 */
async function apercuProposition(ctx:ContexteAgentPlanche,planche:string,id:string):Promise<ResultatOutilMcpPlanche>{
  const absent={contenu:{etat:"indisponible"},erreur:false};
  if(!dansPorteeJeton(ctx.portee,planche))return absent;
  const d=propositionsAgents.lister(ctx.proprietaireId,planche).find(x=>x.id===id&&x.jeton===ctx.jetonId);
  if(!d)return absent;
  const non=(motif:string)=>({contenu:{etat:"non_evalue",propositionId:id,motif},erreur:false});
  // Avant l'accord, aucun geste d'un script n'est calculé.
  if(d.demande.script!==undefined)return non("script");
  const b=await donnerBaseProposition({compte:ctx.proprietaireId,planche,jeton:ctx.jetonId});
  if(!b)return absent;
  if(b.version!==d.demande.versionBase||b.incarnation!==d.incarnation)return non("perimee");
  const c=await calculerPourAgent(ctx.proprietaireId,{genre:"apercu-planche",modele:b.modele,version:b.version,demande:d.demande});
  if(c.etat!=="image")return non(c.etat==="non_evalue"?c.motif:c.etat==="trop_lourd"?"dessin_trop_lourd":c.etat==="occupe"?"calcul_occupe":"calcul_indisponible");
  const {dessin,...bilan}=c.image,commun={propositionId:id,versionBase:b.version,empreinte:c.empreinte,unite:"m",...bilan};
  if(!dessin)return {contenu:{etat:"vide",...commun},erreur:false};
  return {contenu:{etat:"evalue",vue:"dessus",legende:LEGENDE_APERCU,metresParPixel:dessin.metresParPixel,...commun},imagePng:dessin.png,erreur:false};
}
export async function listerPropositionsAgent(compte:string,planche:string){
  const ds=propositionsAgents.lister(compte,planche);
  const b=await Promise.all(ds.map(d=>versionJetonPont({compte:d.compte,planche:d.planche,destinataire:d.jeton,type:"selection"})));
  return ds.flatMap((d,i)=>b[i]?[{id:d.id,nomJeton:d.nomJeton,empreinte:d.empreinte,expiration:d.expiration,base:d.base,
    demande:d.demande,bilan:d.bilan,
    // Issue indéterminée : la version a pu avancer par cette acceptation même ; seul le serveur tranche (réconciliation).
    ...(d.indeterminee?{indeterminee:true as const,perimee:false}:{perimee:b[i]!.version!==d.demande.versionBase})}]:[]);
}
/** Rejouer ne donne jamais un nouvel accord : revalide les droits du jeton et dépose une nouvelle proposition. */
export async function rejouerPropositionAgent(compte:string,planche:string,id:string):Promise<boolean>{
  const journal=await pool.query<{jeton_id:string|null;demande:unknown}>(
    "SELECT jeton_id,demande FROM sandbox_agents_propositions_acceptees WHERE proprietaire_id=$1 AND planche_id=$2 AND id=$3",
    [compte,planche,id]);
  const ligne=journal.rows[0];
  if(!ligne?.jeton_id||!ligne.demande||typeof ligne.demande!=="object"||Array.isArray(ligne.demande))return false;
  const cle={compte,planche,jeton:ligne.jeton_id};
  const b=await donnerBaseProposition(cle);if(!b)return false;
  const m=lireModelePlanche(b.modele);if(!m)return false;
  const demande=lireDemandeProposition({...ligne.demande,versionBase:b.version});
  if(!demande)return false;
  if(demande.script!==undefined){
    if(!ciblesPorteeProposition(m,demande.portee))return false;
    return !!propositionsAgents.ajouter({...cle,empreinte:sha(JSON.stringify(demande)),nomJeton:b.nom_jeton,incarnation:b.incarnation,
      base:empreintePlanche(m),demande,bilan:{crees:[],modifies:[],effaces:[]}});
  }
  const a=simulerPropositionAgent(m,b.version,demande);
  if(!a.ok)return false;
  return !!propositionsAgents.ajouter({...cle,empreinte:sha(JSON.stringify(a.demande)),nomJeton:b.nom_jeton,incarnation:b.incarnation,base:a.base,
    demande:a.demande,bilan:a.bilan});
}

// Contre-revue #767 (0bd90c42, point 3) : une issue indéterminée ne se refuse pas. Son COMMIT a peut-être été appliqué ;
// la refuser masquerait l'issue (« refusee » pour l'agent alors que le journal porte l'application). Seule la
// réconciliation la clôt.
export function refuserPropositionAgent(compte:string,planche:string,id:string,empreinte:string,
  file:Pick<typeof propositionsAgents,"reserver">|Pick<typeof presentationsAgents,"reserver">=propositionsAgents):"refusee"|"absente"|"indeterminee"{
  const a=file.reserver(compte,planche,id,empreinte);if(!a)return "absente";
  if(a.indeterminee){a.fermer("indeterminee");return "indeterminee";}
  a.fermer("refusee");return "refusee";
}

function etatProposition(ctx:ContexteAgentPlanche,planche:string,id:string){
  if(!dansPorteeJeton(ctx.portee,planche))return "indisponible";
  const cle={compte:ctx.proprietaireId,planche,jeton:ctx.jetonId},v=propositionsAgents.statut(cle,id);
  return v==="indisponible"?presentationsAgents.statut(cle,id):v;
}

/** L’assistant peut en plus verrouiller l’incarnation consentie. Elle ne vient pas des arguments MCP publics. */
export function gestionnairesMcpPlanche(ctx: ContexteAgentPlanche, incarnationProposition?: string): GestionnairesMcpPlanche {
  return {
    appelerOutil: async (nom: NomOutilMcpPlanche, args) => {
      // Chaque appel est noté au journal ; une Planche n'y est nommée que si l'agent l'a effectivement lue (une demande
      // hors de la portée ou d'une Planche absente est notée sans Planche).
      const planche=String(args["plancheId"]);
      const r: ResultatOutilMcpPlanche = nom==="planche_catalogue" ? {contenu:{actions:catalogueMcpProposition()},erreur:false}
        : nom==="planche_proposer"||nom==="planche_proposer_script" ? await proposer(ctx,planche,args["lot"],nom==="planche_proposer_script",incarnationProposition)
        : nom==="planche_presentation_lire" ? await lirePresentation(ctx,planche)
        : nom==="planche_presentation_proposer" ? await proposerPresentation(ctx,planche,args["lot"])
        : nom==="planche_proposition_etat" ? {contenu:{etat:etatProposition(ctx,planche,String(args["propositionId"]))},erreur:false}
        : nom==="planche_apercu_proposition" ? await apercuProposition(ctx,planche,String(args["propositionId"]))
        : nom === "planche_lister" ? { contenu: await listerPlanches(ctx), erreur: false }
        : nom === "planche_emprises" ? await lireEmprises(ctx, planche, Array.isArray(args["objets"]) ? args["objets"].map(String) : undefined)
        : nom === "planche_selection" || nom === "planche_capture"
          ? await lireVueAgent(ctx, nom === "planche_capture" ? "capture" : "selection", String(args["plancheId"]), typeof args["demandeId"]==="string"?args["demandeId"]:undefined)
          : await lirePlanche(ctx, String(args["plancheId"]), nom === "planche_quantites");
      await journal(ctx.proprietaireId, "agent", "outil.appeler", { jetonId: ctx.jetonId, outil: nom, plancheId: nom!=="planche_lister"&&nom!=="planche_catalogue"&&nom!=="planche_proposition_etat"&&nom!=="planche_apercu_proposition"&&!r.erreur?planche:null });
      return r;
    },
  };
}
