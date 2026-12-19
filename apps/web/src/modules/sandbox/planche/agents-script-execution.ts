import type { DemandePropositionAgent,Modele } from "@parcours/sandbox-planche-model";
import { lancerScript,type WorkerScript } from "./scripts-execution";

export type IssueScriptPropose={readonly ok:true;readonly modele:Modele}|
  {readonly ok:false;readonly raison:"portee"|"perimee"|"indisponible"};
/** Appelé par le clic explicite ; même Worker Scripts, délai, validation et absence de repli sur le fil principal. */
export function lancerScriptProposeApresAccord(base:Modele,demande:DemandePropositionAgent,o:{
  readonly courant:()=>Modele;
  readonly accord:()=>boolean;
  readonly creer?:()=>WorkerScript;
}):{readonly issue:Promise<IssueScriptPropose>;readonly arreter:()=>void}{
  if(demande.script===undefined||!o.accord()||o.courant()!==base)
    return {issue:Promise.resolve({ok:false,raison:"perimee"}),arreter:()=>{}};
  const r=lancerScript({code:"",modele:base,selection:[],scriptAgent:{demande,version:demande.versionBase}},o.creer?{creer:o.creer}:{});
  const issue=r.issue.then((i):IssueScriptPropose=>{
    if(!o.accord()||o.courant()!==base)return {ok:false,raison:"perimee"};
    if(i.genre!=="fini")return {ok:false,raison:"indisponible"};
    if(i.erreur||!i.modele)return {ok:false,raison:i.erreur?.args["motif"]==="portee"?"portee":"indisponible"};
    return {ok:true,modele:i.modele};
  });
  return {issue,arreter:r.arreter};
}
