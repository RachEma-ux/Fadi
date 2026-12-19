import { CATALOGUE_AGENT,CONTRAT_ACTIONS_AGENT,MAX_ACTIONS_PROPOSITION,validerProposition,type PropositionAgent } from "./agents-planche.js";
import { MAX_CODE_SCRIPT } from "./scripts.js";

export type ScriptAgentValide={readonly ok:true;readonly source:string;readonly proposition:PropositionAgent}|
  {readonly ok:false;readonly motif:"taille"|"syntaxe"|"catalogue"|"parametres";readonly ligne?:number};
const signatures=new Map<string,(typeof CATALOGUE_AGENT)[number]>(CATALOGUE_AGENT.map(a=>[a.id,a]));

/**
 * Script d'assistant lisible : une commande planche.* par instruction, arguments JSON et références "$n".
 * Ce n'est pas l'éditeur de scripts personnels. Aucun interprète JS côté serveur : le serveur prouve le lot
 * correspondant au texte confirmé, via le même catalogue et son validateur. Le Worker reste l'exécuteur.
 */
export function lireScriptProposeAgent(source:unknown,nom:unknown,hypotheses:unknown=[]):ScriptAgentValide{
  if(typeof source!=="string"||!source.trim()||source.length>MAX_CODE_SCRIPT)return {ok:false,motif:"taille"};
  const propre=source.replace(/\r\n?/g,"\n");
  const actions:{action:string;params:Record<string,unknown>}[]=[];
  const lignes:number[]=[];
  for(const [i,ligne] of propre.split("\n").entries()){
    const numero=i+1;
    if(!ligne.trim()||/^\s*\/\//.test(ligne))continue;
    const m=/^\s*planche\.([a-z]+)\s*\((.*)\)\s*;?\s*$/.exec(ligne);
    if(!m||!m[1]||m[2]===undefined)return {ok:false,motif:"syntaxe",ligne:numero};
    const s=signatures.get(m[1]);if(!s)return {ok:false,motif:"catalogue",ligne:numero};
    let args:unknown;
    try{args=JSON.parse("["+m[2]+"]");}catch{return {ok:false,motif:"syntaxe",ligne:numero};}
    if(!Array.isArray(args)||args.length>s.parametres.length)return {ok:false,motif:"parametres",ligne:numero};
    actions.push({action:s.id,params:Object.fromEntries(args.map((v,k)=>[s.parametres[k]!.nom,v]))});
    lignes.push(numero);
    if(actions.length>MAX_ACTIONS_PROPOSITION)return {ok:false,motif:"taille",ligne:numero};
  }
  const r=validerProposition({nom,hypotheses,contrat:CONTRAT_ACTIONS_AGENT,actions});
  return r.ok?{ok:true,source:propre,proposition:r.proposition}:
    {ok:false,motif:"parametres",...(r.action!==undefined&&lignes[r.action]!==undefined?{ligne:lignes[r.action]}:{})};
}
