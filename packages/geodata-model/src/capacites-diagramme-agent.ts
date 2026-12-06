/** Pré-admission du pilote GDE pour les hôtes. Aucun outil exposé ni autorisation conférée. */
import { lireDroits, verifierUsage } from "./droits.js";

export type IntentionDiagrammeAgent = "consulter" | "simuler" | "proposer" | "valider" | "ecrire" | "exporter";
type Portee = { readonly espaceId:string; readonly projetId:string; readonly varianteId:string; readonly revisionId:string };
export interface SourceDiagrammeAgent { readonly coucheId:string; readonly versionId:string }
type SourceLue = SourceDiagrammeAgent & { readonly disponible:boolean; readonly qualifiee:boolean; readonly droits:unknown };
export interface ContexteDiagrammeAgent {
  /** Construit par le gestionnaire authentifié ; ne jamais le prendre dans les arguments de l'agent. */
  readonly hote:"planche"|"studio";
  readonly portee:Portee;
  readonly lectureAutorisee:boolean;
  readonly propositionAutorisee:boolean;
  readonly sourcesLues:readonly SourceLue[];
}
export type AdmissionDiagrammeAgent =
  { readonly ok:true; readonly suite:"lecture"|"simulation-ephemere"|"proposition-a-confirmer" }
  | { readonly ok:false; readonly cause:"hors-portee"|"droits"|"indisponible"|"intentions-non-exposees" };
const refuser=(cause:Extract<AdmissionDiagrammeAgent,{ok:false}>["cause"]):AdmissionDiagrammeAgent=>({ok:false,cause});
const id=(x:unknown)=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const cle=(s:SourceDiagrammeAgent)=>`${s.coucheId}/${s.versionId}`;

/**
 * Consultation/simulation jamais assimilées à un export ; simuler ne doit ni créer une révision ni planifier un job
 * durable. Une proposition Studio reste derrière le parcours humain existant. Pour une proposition le passage par
 * parseStudioEnvelope, readStudioContext et la confirmation transactionnelle demeure obligatoire.
 */
export function admettreIntentionDiagrammeAgent(ctx:ContexteDiagrammeAgent,d:{
  readonly intention:IntentionDiagrammeAgent; readonly portee:Portee; readonly sources:readonly SourceDiagrammeAgent[];
}):AdmissionDiagrammeAgent{
  if(d.intention!=="consulter"&&d.intention!=="simuler"&&d.intention!=="proposer")return refuser("intentions-non-exposees");
  if(ctx.hote!=="planche"&&ctx.hote!=="studio")return refuser("hors-portee");
  if(d.intention==="proposer"&&ctx.hote!=="studio")return refuser("intentions-non-exposees");
  const p=d.portee;
  const q=ctx.portee;
  const champs=["espaceId","projetId","varianteId","revisionId"] as const;
  if(champs.some(k=>!id(p[k])||p[k]!==q[k]))return refuser("hors-portee");
  if(ctx.lectureAutorisee!==true||(d.intention==="proposer"&&ctx.propositionAutorisee!==true))return refuser("droits");
  if(!d.sources.length||d.sources.length>20)return refuser("indisponible");
  const versions=new Map<string,SourceLue>();
  for(const s of ctx.sourcesLues) {
    if(!id(s.coucheId)||!id(s.versionId)||versions.has(cle(s)))return refuser("indisponible");
    versions.set(cle(s),s);
  }
  const vus=new Set<string>();
  for(const ref of d.sources) {
    if(!id(ref.coucheId)||!id(ref.versionId)||vus.has(cle(ref)))return refuser("indisponible");
    vus.add(cle(ref));
    const source=versions.get(cle(ref));
    if(source?.disponible!==true||source.qualifiee!==true)return refuser("indisponible");
    const droits=lireDroits(source.droits);
    if(!verifierUsage(droits,"consultation").ok||(d.intention!=="consulter"&&!verifierUsage(droits,"calcul").ok))return refuser("droits");
  }
  return {ok:true,suite:d.intention==="consulter"?"lecture":d.intention==="simuler"?"simulation-ephemere":"proposition-a-confirmer"};
}
