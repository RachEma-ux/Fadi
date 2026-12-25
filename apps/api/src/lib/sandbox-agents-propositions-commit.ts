import type { PoolClient } from "pg";
import { empreintePlanche,lireModelePlanche,modelePartage,simulerPropositionAgent,type Modele } from "@parcours/sandbox-planche-model";
import { propositionsAgents } from "./sandbox-agents.js";

import { z } from "zod";
import { IDENTIFIANT_PLANCHE } from "@parcours/sandbox-planche-model";
export const refPropositionAgentSchema=z.object({planche:z.string().regex(IDENTIFIANT_PLANCHE),id:z.string().uuid(),empreinte:z.string().regex(/^[0-9a-f]{64}$/),resultatScript:z.string().regex(/^[0-9a-f]{16}$/).optional()}).strict();

type Reservation=NonNullable<ReturnType<typeof propositionsAgents.reserver>>;
type ResultatApplication={readonly ok:false;readonly motif:"perimee"|"indisponible"|"portee"}|{
  readonly ok:true;readonly modele:Modele;readonly journalId:string;readonly libelle:string;
};

/** Le verrou de jeton sérialise la révocation face à l'acceptation, et au jeton aucun client ne peut s'auto-confirmer. */
export async function appliquerPropositionDansTransaction(c:Pick<PoolClient,"query">,r:Reservation,modele?:Modele,resultatScript?:string):Promise<ResultatApplication>{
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
  // Lecture distincte après le verrou de planche. Couvre aussi les opérations en session,
  // y compris un premier refus partiel qui ne fait pas avancer la version du dessin.
  if((await c.query("SELECT 1 FROM sandbox_agents_fractionnements WHERE id=$1",[d.id])).rows.length)
    return {ok:false,motif:"indisponible"};
  const source=lireModelePlanche(b.modele);
  // En session, le dessin transmis n'a pas ce que l'hôte garde pour lui (adresse, parcelle, position non annoncée…) : il est comparé sans, et la
  // proposition s'applique à la Planche enregistrée de l'hôte, celle dont l'empreinte a été examinée.
  if(!source||(modele&&empreintePlanche(modelePartage(modele,null))!==empreintePlanche(modelePartage(source,null)))||(d.incarnation!==undefined&&b.incarnation!==d.incarnation)||b.version!==d.demande.versionBase||empreintePlanche(source)!==d.base)return {ok:false,motif:"perimee"};
  const a=simulerPropositionAgent(source,b.version,d.demande);
  if(!a.ok)return {ok:false,motif:a.raison==="portee"?"portee":"perimee"};
  if(d.demande.script!==undefined){
    // Ce résultat est un contrôle d'identité, pas une attestation : le serveur garde son propre modèle recalculé.
    if(!resultatScript||empreintePlanche(a.modele)!==resultatScript)return {ok:false,motif:"perimee"};
  }else if(JSON.stringify(a.bilan)!==JSON.stringify(d.bilan)||resultatScript!==undefined)return {ok:false,motif:"perimee"};

  if(!r.courante())return {ok:false,motif:"indisponible"};
  await c.query(
    "INSERT INTO sandbox_agents_propositions_acceptees (id,proprietaire_id,planche_id,jeton_id,empreinte,demande) VALUES ($1,$2,$3,$4,$5,$6::jsonb)",
    [d.id,d.compte,d.planche,d.jeton,d.empreinte,JSON.stringify(a.demande)]);
  return {ok:true,modele:a.modele,journalId:d.id,libelle:a.demande.proposition.nom};
}
