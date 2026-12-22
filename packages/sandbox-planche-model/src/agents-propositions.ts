import { lireScriptProposeAgent } from "./agents-script-propose.js";
import { executerAblanc,MAX_PORTEE,validerProposition,type BilanProposition,type PropositionAgent,type RefusAblanc } from "./agents-planche.js";
import { empreintePlanche } from "./delta.js";
import { contexte,type Modele } from "./geometrie-libre.js";
import { suivreSiteImporte } from "./origine-objets.js";

export type PorteePropositionAgent=
  | {readonly genre:"selection";readonly ids:readonly string[]}
  | {readonly genre:"groupe"|"balise";readonly id:string};

const ID=/^[a-z][a-z0-9-]{0,79}$/i;
const idProposition=(id:unknown):id is string=>typeof id==="string"&&ID.test(id);
const objet=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function lirePorteeProposition(v:unknown):PorteePropositionAgent|null{
  if(!objet(v)||Object.keys(v).length!==2)return null;
  if(v.genre==="selection"&&Array.isArray(v.ids)&&v.ids.length>0&&v.ids.length<=MAX_PORTEE&&v.ids.every(idProposition))
    return {genre:v.genre,ids:[...new Set<string>(v.ids)].sort()};
  if((v.genre==="groupe"||v.genre==="balise")&&idProposition(v.id))return {genre:v.genre,id:v.id};
  return null;
}
export function ciblesPorteeProposition(modele:Modele,brut:unknown):readonly string[]|null{
  const portee=lirePorteeProposition(brut);if(!portee)return null;
  const c=contexte(modele);
  if(portee.genre==="groupe")return Object.hasOwn(c.occurrences,portee.id)&&modele.definitions[c.occurrences[portee.id]!.definition]?.genre==="groupe"?[portee.id]:null;
  if(portee.genre==="selection"){
    return portee.ids.every(id=>Object.hasOwn(c.occurrences,id)||Object.hasOwn(c.faces,id)||Object.hasOwn(c.aretes,id))?portee.ids:null;
  }
  if(!Object.hasOwn(modele.annotations?.balises??{},portee.id))return null;
  const ids=[...Object.values(c.occurrences),...Object.values(c.faces),...Object.values(c.aretes)]
    .filter(x=>x.balise===portee.id).map(x=>x.id).sort();
  return ids.length&&ids.length<=MAX_PORTEE?ids:null;
}
export interface DemandePropositionAgent {
  readonly versionBase:number;
  readonly portee:PorteePropositionAgent;
  readonly demande:string;
  readonly proposition:PropositionAgent;
  readonly script?:string;
}
export const MAX_DEMANDE_PROPOSITION=1000;
export function lireDemandeProposition(v:unknown):DemandePropositionAgent|null{
  if(!objet(v)||Object.keys(v).length!==(Object.hasOwn(v,"script")?5:4)||typeof v.versionBase!=="number"||!Number.isSafeInteger(v.versionBase)||v.versionBase<1||
    typeof v.demande!=="string"||!v.demande.trim()||v.demande.length>MAX_DEMANDE_PROPOSITION)return null;
  const portee=lirePorteeProposition(v.portee),avecScript=Object.hasOwn(v,"script");
  if(avecScript&&!objet(v.proposition))return null;
  const p=avecScript&&objet(v.proposition)?lireScriptProposeAgent(v.script,v.proposition.nom,v.proposition.hypotheses):validerProposition(v.proposition);
  if(!portee||!p.ok)return null;
  // Copie profonde des tableaux autorisés. Les clés des paramètres sont canoniques pour l'empreinte.
  const actions=p.proposition.actions.map(({action,params})=>({action,params:Object.fromEntries(Object.keys(params).sort()
    .map(k=>[k,Array.isArray(params[k])?[...(params[k] as unknown[])]:params[k]]))}));
  return {versionBase:v.versionBase,portee,demande:v.demande.trim(),proposition:{...p.proposition,actions},...("source" in p&&typeof p.source==="string"?{script:p.source}:{})};
}
export function lireDemandeScriptAgent(v:unknown):DemandePropositionAgent|null{
  if(!objet(v)||Object.keys(v).some(k=>!["versionBase","portee","demande","nom","script","hypotheses"].includes(k)))return null;
  const a=lireScriptProposeAgent(v.script,v.nom,v.hypotheses);
  return a.ok?lireDemandeProposition({versionBase:v.versionBase,portee:v.portee,demande:v.demande,proposition:a.proposition,script:a.source}):null;
}
export type ApercuPropositionAgent =
  | {readonly ok:true;readonly modele:Modele;readonly base:string;readonly bilan:BilanProposition;readonly demande:DemandePropositionAgent}
  | {readonly ok:false;readonly raison:"invalide"|"perimee"|"portee"|"vide"|"refusee";readonly refus?:RefusAblanc};
export function simulerPropositionAgent(m:Modele,version:number,brut:unknown):ApercuPropositionAgent{
  const demande=lireDemandeProposition(brut);if(!demande)return {ok:false,raison:"invalide"};
  if(version!==demande.versionBase)return {ok:false,raison:"perimee"};
  const portee=ciblesPorteeProposition(m,demande.portee);if(!portee)return {ok:false,raison:"portee"};
  const r=executerAblanc(demande.proposition,m,{portee,selection:portee,controlerChaqueEtape:true,budget:true});
  if(!r.ok)return {ok:false,raison:r.refus.genre==="hors_portee"?"portee":"refusee",refus:r.refus};
  if(!r.bilan.crees.length&&!r.bilan.effaces.length&&!r.bilan.modifies.length)return {ok:false,raison:"vide"};
  // Serveur et écran passent tous deux par ici : la mémoire d'un site suit la proposition acceptée, sans changer d'empreinte entre eux.
  return {ok:true,modele:suivreSiteImporte(m,r.modele),base:empreintePlanche(m),bilan:r.bilan,demande};
}
