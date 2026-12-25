/** État de proposition borné. Le journal durable est écrit uniquement dans la transaction d'application. */
import type { BilanProposition } from "./agents-planche.js";
import type { DemandePropositionAgent } from "./agents-propositions.js";

export const DUREE_PROPOSITION_AGENT_MS=10*60*1000;
export const MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE=4;
/** Issues gardées par compte pour répondre à « où en est ma proposition ? » ; au-delà, la plus ancienne du même compte part. */
export const MAX_PROPOSITION_TERMINEE_PAR_COMPTE=32;
export interface ClePropositionAgent {
  readonly compte:string;
  readonly jeton:string;
  readonly planche:string;
}
export interface PropositionEnAttente<D=DemandePropositionAgent,B=BilanProposition> extends ClePropositionAgent {
  readonly id:string;
  readonly empreinte:string;
  readonly expiration:number;
  readonly nomJeton:string;
  readonly base:string;
  /** Incarnation de la Planche lue à la proposition : seule elle permet d'attester l'absence d'une écriture (revue #767). */
  readonly incarnation?:string;
  readonly demande:D;
  readonly bilan:B;
}
/**
 * `indeterminee` (revue de #767) : COMMIT envoyé, accusé perdu et relecture impossible. L'issue n'est ni « appliquée » ni
 * « absente » : la proposition reste listée, marquée, pour que la personne puisse réessayer ; la prochaine acceptation la
 * réconcilie d'abord sous le verrou du compte. Vers l'agent, elle reste « attente » (aucun verdict humain connu).
 */
export type VerdictPropositionAgent="attente"|"appliquee"|"refusee"|"perimee"|"indeterminee"|"indisponible";
const meme=(a:ClePropositionAgent,b:ClePropositionAgent)=>a.compte===b.compte&&a.jeton===b.jeton&&a.planche===b.planche;
export function creerFilePropositionsAgents<D=DemandePropositionAgent,B=BilanProposition>(o:{maintenant:()=>number;id:()=>string;programmer:(fn:()=>void,ms:number)=>void}){
  // `echeance` : échéance effective. Une issue indéterminée reçoit une échéance de reprise : l'accord humain a été donné
  // avant l'échéance initiale, une absence attestée plus tard doit laisser réessayer (contre-revue #767).
  type Etat={d:PropositionEnAttente<D,B>;v:Exclude<VerdictPropositionAgent,"indisponible">;reservation:symbol|null;echeance:number};
  const demandes=new Map<string,Etat>();
  const nettoyer=()=>{
    const maintenant=o.maintenant();
    // Une issue indéterminée n'expire pas : elle attend sa réconciliation (bornée par la limite du compte).
    for(const [id,e] of demandes)if(!e.reservation&&e.v!=="indeterminee"&&e.echeance<=maintenant)demandes.delete(id);
  };
  /** Dépôt ; `anciennes` : propositions qu'il remplace. Elles gardent leur place tant que la nouvelle n'est pas admise. */
  const deposer=(d:Omit<PropositionEnAttente<D,B>,"id"|"expiration">,anciennes:readonly Etat[]):PropositionEnAttente<D,B>|null=>{
    // Chaque compte a sa place : ce qu'un autre dépose, refuse ou laisse expirer n'y change rien.
    const siennes=[...demandes].filter(([,e])=>e.d.compte===d.compte),terminees=siennes.filter(([,e])=>!e.reservation&&e.v!=="attente"&&e.v!=="indeterminee");
    if(siennes.length-terminees.length-anciennes.length>=MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE)return null;
    const id=o.id(),expiration=o.maintenant()+DUREE_PROPOSITION_AGENT_MS;
    if(demandes.has(id))return null;
    for(const [ancienne] of terminees.slice(0,Math.max(0,terminees.length-MAX_PROPOSITION_TERMINEE_PAR_COMPTE+1)))demandes.delete(ancienne);
    for(const e of anciennes)e.v="perimee";
    const p={...d,id,expiration};
    demandes.set(id,{d:p,v:"attente",reservation:null,echeance:expiration});
    o.programmer(nettoyer,DUREE_PROPOSITION_AGENT_MS);
    return p;
  };
  return {
    ajouter(d:Omit<PropositionEnAttente<D,B>,"id"|"expiration">):PropositionEnAttente<D,B>|null{
      nettoyer();return deposer(d,[]);
    },
    /** Dépose à la place de l'essai précédent du même jeton ; `null` (rien ne bouge) si une décision est en cours ou attend sa réconciliation. */
    remplacer(d:Omit<PropositionEnAttente<D,B>,"id"|"expiration">):PropositionEnAttente<D,B>|null{
      nettoyer();
      const anciennes=[...demandes.values()].filter(e=>meme(e.d,d)&&(e.v==="attente"||e.v==="indeterminee"));
      return anciennes.some(e=>e.reservation||e.v==="indeterminee")?null:deposer(d,anciennes);
    },
    /** Les issues indéterminées restent listées (marquées) : le panneau garde la proposition et son bouton de reprise. */
    lister(compte:string,planche:string):(PropositionEnAttente<D,B>&{readonly indeterminee?:true})[]{
      nettoyer();
      return [...demandes.values()].flatMap(e=>(e.v==="attente"||e.v==="indeterminee")&&!e.reservation&&e.d.compte===compte&&e.d.planche===planche?
        [e.v==="indeterminee"?{...e.d,expiration:e.echeance,indeterminee:true as const}:{...e.d,expiration:e.echeance}]:[]);
    },
    statut(cle:ClePropositionAgent,id:string):VerdictPropositionAgent{
      nettoyer();const e=demandes.get(id);
      return e&&meme(e.d,cle)?(e.v==="indeterminee"?"attente":e.v):"indisponible";
    },
    /** Dépôts du jeton sur cette Planche depuis la dernière décision de la personne, parmi ceux que `compter` retient. */
    essais(cle:ClePropositionAgent,compter:(d:D)=>boolean):number{
      nettoyer();let n=0;
      for(const e of demandes.values())if(meme(e.d,cle)&&compter(e.d.demande))n=e.v==="refusee"||e.v==="appliquee"?0:n+1;
      return n;
    },
    revoquer(compte:string,jeton:string){
      for(const e of demandes.values())if(e.d.compte===compte&&e.d.jeton===jeton&&e.v==="attente")e.v="refusee";
    },
    reserver(compte:string,planche:string,id:string,empreinte:string){
      nettoyer();const e=demandes.get(id);
      if(!e||(e.v!=="attente"&&e.v!=="indeterminee")||e.reservation||e.d.compte!==compte||e.d.planche!==planche||e.d.empreinte!==empreinte)return null;
      const reservation=Symbol();e.reservation=reservation;
      return {
        donnees:e.d,
        /** Issue d'une acceptation précédente inconnue : à réconcilier avant tout nouvel essai. */
        indeterminee:e.v==="indeterminee",
        /** Absence de l'écriture attestée sous verrou (même incarnation) : la proposition redevient applicable. */
        // Le nouvel accord humain ouvre une fenêtre neuve : une absence attestée après l'échéance initiale laisse
        // appliquer, au lieu d'un « indisponible » sans appel (contre-revue #767).
        rouvrir:()=>{if(e.reservation===reservation&&e.v==="indeterminee"){e.v="attente";e.echeance=Math.max(e.echeance,o.maintenant()+DUREE_PROPOSITION_AGENT_MS);}},
        courante:()=>e.reservation===reservation&&e.v==="attente"&&o.maintenant()<e.echeance,
        fermer:(v:Exclude<VerdictPropositionAgent,"indisponible">)=>{
          if(e.reservation!==reservation)return;
          e.reservation=null;
          if(e.v==="attente"||e.v==="indeterminee"){
            if(v==="indeterminee"&&e.v==="attente")e.echeance=Math.max(e.echeance,o.maintenant()+DUREE_PROPOSITION_AGENT_MS);
            e.v=v;
          }
          nettoyer();
        },
      };
    },
  };
}
