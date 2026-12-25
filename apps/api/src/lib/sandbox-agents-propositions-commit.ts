import type { PoolClient } from "pg";
import { accepterPresentation,CLE_CHANGEMENT_PRESENTATION,empreintePlanche,lireModelePlanche,modelePartage,simulerPropositionAgent,type Modele } from "@parcours/sandbox-planche-model";
import { presentationsAgents,propositionsAgents } from "./sandbox-agents.js";

import { z } from "zod";
import { IDENTIFIANT_PLANCHE } from "@parcours/sandbox-planche-model";
export const refPropositionAgentSchema=z.object({planche:z.string().regex(IDENTIFIANT_PLANCHE),id:z.string().uuid(),empreinte:z.string().regex(/^[0-9a-f]{64}$/),resultatScript:z.string().regex(/^[0-9a-f]{16}$/).optional()}).strict();

/** Accord d'une présentation : les changements décochés par la personne accompagnent la référence de ce qu'elle a lu. */
export const refPresentationAgentSchema=refPropositionAgentSchema.omit({resultatScript:true}).extend({
  ecartes:z.array(z.string().max(40).regex(CLE_CHANGEMENT_PRESENTATION)).max(800).optional()}).strict();

type Reservation=NonNullable<ReturnType<typeof propositionsAgents.reserver>>;
type ReservationPresentation=NonNullable<ReturnType<typeof presentationsAgents.reserver>>;
type ResultatApplication={readonly ok:false;readonly motif:"perimee"|"indisponible"|"portee"}|{
  readonly ok:true;readonly modele:Modele;readonly journalId:string;readonly libelle:string;
};

/**
 * Planche sous verrou et modèle enregistré, seulement si la proposition vise encore cette version et si le jeton tient.
 * Le verrou de jeton sérialise la révocation face à l'acceptation, et au jeton aucun client ne peut s'auto-confirmer.
 */
async function ouvrirBase(c:Pick<PoolClient,"query">,r:Pick<Reservation|ReservationPresentation,"courante">&{readonly donnees:{readonly compte:string;readonly planche:string;readonly jeton:string;readonly base:string;readonly incarnation?:string;readonly demande:{readonly versionBase:number}}}):Promise<{readonly ok:false;readonly motif:"perimee"|"indisponible"}|{readonly ok:true;readonly source:Modele;readonly version:number}>{
  const d=r.donnees;if(!r.courante())return {ok:false,motif:"indisponible"};
  const q=await c.query<{version:number;modele:unknown;incarnation:string}>(
    `SELECT p.version,p.modele,p.incarnation
       FROM sandbox_planches p JOIN sandbox_agents_jetons j ON j.proprietaire_id=p.proprietaire_id
       JOIN users u ON u.id=p.proprietaire_id
      WHERE p.proprietaire_id=$1 AND p.id=$2 AND j.id=$3 AND (j.planche_id IS NULL OR j.planche_id=p.id)
        AND j.revoque_le IS NULL AND j.expire_le>now() AND u.status='active'
      FOR UPDATE OF p FOR SHARE OF j,u`,
    [d.compte,d.planche,d.jeton]);
  const b=q.rows[0];if(!b||!r.courante())return {ok:false,motif:"indisponible"};
  const source=lireModelePlanche(b.modele);
  if(!source||(d.incarnation!==undefined&&b.incarnation!==d.incarnation)||b.version!==d.demande.versionBase||empreintePlanche(source)!==d.base)return {ok:false,motif:"perimee"};
  return {ok:true,source,version:b.version};
}

async function noterAcceptation(c:Pick<PoolClient,"query">,d:{readonly id:string;readonly compte:string;readonly planche:string;readonly jeton:string;readonly empreinte:string},demande:unknown):Promise<void>{
  await c.query(
    "INSERT INTO sandbox_agents_propositions_acceptees (id,proprietaire_id,planche_id,jeton_id,empreinte,demande) VALUES ($1,$2,$3,$4,$5,$6::jsonb)",
    [d.id,d.compte,d.planche,d.jeton,d.empreinte,JSON.stringify(demande)]);
}

export async function appliquerPropositionDansTransaction(c:Pick<PoolClient,"query">,r:Reservation,modele?:Modele,resultatScript?:string):Promise<ResultatApplication>{
  const b=await ouvrirBase(c,r);if(!b.ok)return b;
  const d=r.donnees;
  // En session, le dessin transmis n'a pas ce que l'hôte garde pour lui (adresse, parcelle, position non annoncée…) : il est comparé sans, et la
  // proposition s'applique à la Planche enregistrée de l'hôte, celle dont l'empreinte a été examinée.
  if(modele&&empreintePlanche(modelePartage(modele,null))!==empreintePlanche(modelePartage(b.source,null)))return {ok:false,motif:"perimee"};
  const a=simulerPropositionAgent(b.source,b.version,d.demande);
  if(!a.ok)return {ok:false,motif:a.raison==="portee"?"portee":"perimee"};
  if(d.demande.script!==undefined){
    // Ce résultat est un contrôle d'identité, pas une attestation : le serveur garde son propre modèle recalculé.
    if(!resultatScript||empreintePlanche(a.modele)!==resultatScript)return {ok:false,motif:"perimee"};
  }else if(JSON.stringify(a.bilan)!==JSON.stringify(d.bilan)||resultatScript!==undefined)return {ok:false,motif:"perimee"};

  if(!r.courante())return {ok:false,motif:"indisponible"};
  await noterAcceptation(c,d,a.demande);
  return {ok:true,modele:a.modele,journalId:d.id,libelle:a.demande.proposition.nom};
}

/** AP-2 : présentation acceptée, changements décochés retirés ; le journal garde ce qui a été écrit, pas ce qui a été écarté. */
export async function appliquerPresentationDansTransaction(c:Pick<PoolClient,"query">,r:ReservationPresentation,ecartes:readonly string[]):Promise<ResultatApplication>{
  const b=await ouvrirBase(c,r);if(!b.ok)return b;
  const d=r.donnees,a=accepterPresentation(b.source,d.demande.presentation,ecartes);
  if(!a)return {ok:false,motif:"portee"};
  if(!r.courante())return {ok:false,motif:"indisponible"};
  await noterAcceptation(c,d,{versionBase:d.demande.versionBase,presentation:a.presentation});
  return {ok:true,modele:a.modele,journalId:d.id,libelle:""};
}
