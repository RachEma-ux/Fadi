/** État de proposition borné. Le journal durable est écrit uniquement dans la transaction d'application. */
import type { BilanProposition } from "./agents-planche.js";
import type { DemandePropositionAgent } from "./agents-propositions.js";
import type { PreuveC5 } from "./planche-c3-c5-selection.js";

export const DUREE_PROPOSITION_AGENT_MS=10*60*1000;
export const MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE=4;
export const MAX_PROPOSITION_EN_ATTENTE_GLOBALE=64;
export interface ClePropositionAgent {
  readonly compte:string;
  readonly jeton:string;
  readonly planche:string;
}
export interface PropositionEnAttente extends ClePropositionAgent {
  readonly id:string;
  readonly empreinte:string;
  readonly expiration:number;
  readonly nomJeton:string;
  readonly base:string;
  /** Incarnation de la Planche lue à la proposition : seule elle permet d'attester l'absence d'une écriture (revue #767). */
  readonly incarnation?:string;
  readonly demande:DemandePropositionAgent;
  readonly bilan:BilanProposition;
  /** Parties séparables de la proposition, prouvées une seule fois pour le dessin `base` ; absente : preuve en cours. */
  readonly preuve?:PreuveC5;
}
/**
 * `indeterminee` (revue de #767) : COMMIT envoyé, accusé perdu et relecture impossible. L'issue n'est ni « appliquée » ni
 * « absente » : la proposition reste listée, marquée, pour que la personne puisse réessayer ; la prochaine acceptation la
 * réconcilie d'abord sous le verrou du compte. Vers l'agent, elle reste « attente » (aucun verdict humain connu).
 */
export type VerdictPropositionAgent="attente"|"appliquee"|"refusee"|"perimee"|"indeterminee"|"indisponible";
const meme=(a:ClePropositionAgent,b:ClePropositionAgent)=>a.compte===b.compte&&a.jeton===b.jeton&&a.planche===b.planche;
export function creerFilePropositionsAgents(o:{maintenant:()=>number;id:()=>string;programmer:(fn:()=>void,ms:number)=>void}){
  // `echeance` : échéance effective. Une issue indéterminée reçoit une échéance de reprise : l'accord humain a été donné
  // avant l'échéance initiale, une absence attestée plus tard doit laisser réessayer (contre-revue #767).
  type Etat={d:PropositionEnAttente;v:Exclude<VerdictPropositionAgent,"indisponible">;reservation:symbol|null;echeance:number};
  const demandes=new Map<string,Etat>();
  const nettoyer=()=>{
    const maintenant=o.maintenant();
    // Une issue indéterminée n'expire pas : elle attend sa réconciliation (bornée par le plafond global).
    for(const [id,e] of demandes)if(!e.reservation&&e.v!=="indeterminee"&&e.echeance<=maintenant)demandes.delete(id);
  };
  return {
    ajouter(d:Omit<PropositionEnAttente,"id"|"expiration">):PropositionEnAttente|null{
      nettoyer();
      if(demandes.size>=MAX_PROPOSITION_EN_ATTENTE_GLOBALE||[...demandes.values()].filter(e=>e.d.compte===d.compte&&e.v==="attente").length>=MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE)return null;
      const id=o.id(),expiration=o.maintenant()+DUREE_PROPOSITION_AGENT_MS;
      if(demandes.has(id))return null;
      const p={...d,id,expiration};
      demandes.set(id,{d:p,v:"attente",reservation:null,echeance:expiration});
      o.programmer(nettoyer,DUREE_PROPOSITION_AGENT_MS);
      return p;
    },
    /** Résultat de la preuve jouée hors du fil des requêtes ; sans effet si la proposition n'est plus là. */
    noterPreuve(id:string,preuve:PreuveC5){
      const e=demandes.get(id);
      if(e)e.d={...e.d,preuve};
    },
    /** Les issues indéterminées restent listées (marquées) : le panneau garde la proposition et son bouton de reprise. */
    lister(compte:string,planche:string):(PropositionEnAttente&{readonly indeterminee?:true})[]{
      nettoyer();
      return [...demandes.values()].flatMap(e=>(e.v==="attente"||e.v==="indeterminee")&&!e.reservation&&e.d.compte===compte&&e.d.planche===planche?
        [e.v==="indeterminee"?{...e.d,expiration:e.echeance,indeterminee:true as const}:{...e.d,expiration:e.echeance}]:[]);
    },
    statut(cle:ClePropositionAgent,id:string):VerdictPropositionAgent{
      nettoyer();const e=demandes.get(id);
      return e&&meme(e.d,cle)?(e.v==="indeterminee"?"attente":e.v):"indisponible";
    },
    revoquer(compte:string,jeton:string){
      for(const e of demandes.values())if(e.d.compte===compte&&e.d.jeton===jeton&&e.v==="attente")e.v="refusee";
    },
    // Uniquement après confirmation durable. Une autre requête peut détenir
    // la réservation et attendre encore sa connexion au moment du COMMIT.
    cloreFraction(compte:string,planche:string,id:string,empreinte:string){
      const e=demandes.get(id);
      if(!e||e.d.compte!==compte||e.d.planche!==planche||e.d.empreinte!==empreinte)return;
      e.reservation=null;
      demandes.delete(id);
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
