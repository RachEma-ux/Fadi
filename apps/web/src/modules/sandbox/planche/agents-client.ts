/**
 * Client des agents de la Planche (famille F23, lot 1) : seul appelant de `/sandbox/agents` (jetons de la personne,
 * journal de ce que ses agents ont lu). Le jeton n'est rendu qu'à la création ; il n'est gardé nulle part ici.
 */
import { CHEMIN_MCP_PLANCHE,type BilanProposition,type DemandePropositionAgent,type Modele } from "@parcours/sandbox-planche-model";

export const ADRESSE_AGENTS = "/sandbox/agents";

export interface DemandeVueAgent {
  readonly id:string; readonly nomJeton:string; readonly type:"capture"|"selection";
  readonly version:number; readonly incarnation:string; readonly expiration:number;
}
export type ReponseVueAgent= {readonly type:"refus"}
  | {readonly type:"capture";readonly png:string}
  | {readonly type:"selection";readonly ids:readonly string[];readonly chemin:readonly string[]};

export type VerdictC5="attente"|"appliquee"|"refusee"|"partielle";
export type ChoixC5 = { choix:"accepter"|"refuser"; indice:number; decision:string; relire?:true; surVerdict?:(v:VerdictC5)=>void };
export interface PropositionAgentLue {
  /** Preuve des parties séparables, faite une fois par le serveur. */
  readonly preuve?:"en-cours"|"separable"|"indivisible"|"trop-longue";
  readonly ensembles?: readonly {indice:number;elements:readonly string[]}[];
  readonly version?:number;
  readonly incarnation?:string;
  readonly fractionnee?:boolean;
  readonly id:string;readonly empreinte:string;readonly base:string;readonly expiration:number;readonly nomJeton:string;
  readonly demande:DemandePropositionAgent;readonly bilan:BilanProposition;readonly perimee:boolean;
  /** Acceptation précédente d'issue inconnue : le serveur la réconcilie avant tout nouvel essai. */
  readonly indeterminee?:true;
}
export interface JournalPropositionAgent {
  readonly id:string;readonly empreinte:string;readonly demande:DemandePropositionAgent;readonly acteur:"agent";readonly date:string;
  /** Décidée en partie : nombre d'ensembles acceptés et refusés. */
  readonly partielle?:{readonly acceptes:number;readonly refuses:number};
}
export interface PropositionAgentAppliquee {
  readonly id:string;readonly version:number;readonly nom:string;readonly modifieLe:string;readonly incarnation?:string;readonly modele:Modele;readonly libelle:string;
}
export interface JetonAgentLu {
  readonly id: string;
  readonly nom: string;
  readonly plancheId: string | null;
  readonly nomPlanche: string | null;
  readonly creeLe: string;
  readonly expireLe: string;
  readonly revoqueLe: string | null;
  readonly dernierUsageLe: string | null;
}
export interface JetonAgentCree {
  readonly id: string;
  readonly nom: string;
  readonly plancheId: string | null;
  readonly jeton: string;
  readonly expireLe: string;
}
export interface EvenementAgentLu {
  readonly id: string;
  readonly nomJeton: string | null;
  readonly acteur: "agent" | "humain";
  readonly action: "jeton.creer" | "jeton.revoquer" | "outil.appeler";
  readonly outil: string | null;
  readonly plancheId: string | null;
  readonly nomPlanche: string | null;
  readonly le: string;
}

/** Refus du serveur : code (`invalid_password`, `too_many_attempts`, `authentication_required`…) ou `hors-ligne`. */
export class RefusAgents extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

async function appeler<T>(chemin: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${ADRESSE_AGENTS}${chemin}`, { credentials: "include", ...init });
  } catch {
    throw new RefusAgents("hors-ligne");
  }
  const corps = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok) throw new RefusAgents(typeof corps?.["error"] === "string" ? (corps["error"] as string) : r.status === 401 ? "authentication_required" : "hors-ligne");
  return corps as T;
}

export const apiAgentsPlanche = {
  propositions:(planche:string,signal?:AbortSignal)=>appeler<{propositions:PropositionAgentLue[]}>(`/propositions/${encodeURIComponent(planche)}`,signal?{signal}:{}).then(r=>r.propositions),
  journalPropositions:(planche:string,signal?:AbortSignal)=>appeler<{propositions:JournalPropositionAgent[]}>(`/propositions/${encodeURIComponent(planche)}/journal`,signal?{signal}:{}).then(r=>r.propositions),
  rejouerProposition:(planche:string,id:string)=>appeler<{ok:true}>(`/propositions/${encodeURIComponent(planche)}/${encodeURIComponent(id)}/rejouer`,{method:"POST"}),
  refuserProposition:(planche:string,p:PropositionAgentLue)=>appeler<{ok:true}>(`/propositions/${encodeURIComponent(planche)}/${encodeURIComponent(p.id)}/refuser`,{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({empreinte:p.empreinte}),
  }),
  async deciderSelection(planche:string,p:PropositionAgentLue,selection:ChoixC5){
    const corps={planche,id:p.id,empreinte:p.empreinte,versionBase:p.demande.versionBase,version:p.version,
      decision:selection.decision,choix:selection.choix,indices:[selection.indice]};
    const init={method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(corps)};
    const transmettre=<T extends {id:string;incarnation?:string;verdict?:VerdictC5}>(r:T)=>{
      if(r.id===planche&&p.incarnation&&r.incarnation===p.incarnation&&r.verdict&&
        ["attente","appliquee","refusee","partielle"].includes(r.verdict))selection.surVerdict?.(r.verdict);
      return r;
    };
    if(!selection.relire)try{
      const r=await appeler<PropositionAgentAppliquee>("/propositions/decider-selection",init);
      if(r)return transmettre(r);
    }catch(e){
      if(!(e instanceof RefusAgents)||!["indeterminee","hors-ligne"].includes(e.code))throw e;
    }
    // Même id et même intention. Ne jamais redonner l’ordre après perte de l’accusé.
    try{
      const r=await appeler<PropositionAgentAppliquee|{verdictSeul:true;id:string;incarnation:string;version:number}>("/propositions/relire-selection",init);
      if(r)return transmettre(r);
    }catch(e){
      if(e instanceof RefusAgents&&["perimee","portee"].includes(e.code))throw e;
    }
    throw new RefusAgents("indeterminee");
  },
  accepterProposition:(planche:string,p:PropositionAgentLue,resultatScript?:string)=>appeler<PropositionAgentAppliquee>("/propositions/accepter",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({planche,id:p.id,empreinte:p.empreinte,...(resultatScript===undefined?{}:{resultatScript})}),
  }),
  /** Réconciliation seule d'une issue indéterminée (aucune écriture, aucun accord) : appliquée, ou absente et rouverte. */
  reconcilierProposition:(planche:string,p:PropositionAgentLue)=>appeler<{etat:"appliquee";planche:PropositionAgentAppliquee}|{etat:"absente"}>("/propositions/reconcilier",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({planche,id:p.id,empreinte:p.empreinte}),
  }),
  demandesVue: (plancheId:string,version:number,incarnation:string,signal?:AbortSignal) => appeler<{demandes:DemandeVueAgent[]}>(`/vue/${encodeURIComponent(plancheId)}?version=${version}&incarnation=${encodeURIComponent(incarnation)}`,signal?{signal}:{}).then(x=>x.demandes),
  repondreVue: (id:string,version:number,incarnation:string,reponse:ReponseVueAgent) => appeler<{ok:true}>(`/vue/${encodeURIComponent(id)}/reponse`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({version,incarnation,reponse})}),
  jetons: () => appeler<{ jetons: JetonAgentLu[] }>("/jetons").then((r) => r.jetons),
  journal: () => appeler<{ evenements: EvenementAgentLu[] }>("/journal").then((r) => r.evenements),
  creer: (nom: string, motDePasse: string, plancheId: string | null, joursValidite: number) =>
    appeler<JetonAgentCree>("/jetons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom, motDePasse, plancheId, joursValidite }) }),
  revoquer: (id: string) => appeler<{ id: string; revoque: true }>(`/jetons/${encodeURIComponent(id)}/revoquer`, { method: "POST" }),
};

/** Adresse du serveur MCP de la Planche à donner à son assistant. */
export const adresseServeurAgents = (origine: string): string => `${origine.replace(/\/$/, "")}${CHEMIN_MCP_PLANCHE}`;
/** Ligne de commande du relais local (assistants de bureau sans adresse web). */
export const commandeRelaisLocal = (origine: string): string =>
  `FADI_MCP_URL=${adresseServeurAgents(origine)} FADI_MCP_JETON=fadi_pl_… node apps/api/scripts/studio-mcp-stdio.mjs`;
