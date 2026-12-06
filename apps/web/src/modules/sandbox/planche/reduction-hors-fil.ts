/**
 * Réduire le maillage hors du fil principal (cas 4, lot C1, suite point 4 : D3-F15b-001) : client du travailleur
 * `reduction-maillage.worker.ts`. Un calcul à la fois (le précédent est arrêté) ; au-delà de `DELAI_REDUCTION_MS` le
 * travailleur est arrêté et le calcul rendu « trop long » : la Planche ne reste jamais figée.
 */
import { apercuReductionContenu, facesRecalculVolume, type TravailRecalculVolume, type IssueRecalculVolume, type Contexte, type OptionsReduction, type ResultatApercuReduction } from "@parcours/sandbox-planche-model";
import type { DemandeTravailleurMaillage, ReponseTravailleurMaillage } from "./reduction-maillage.worker";

/** Durée de calcul au plus (maquette : « au plus 5 s »). */
export const DELAI_REDUCTION_MS = 5000;

export type IssueReduction = { readonly genre: "fini"; readonly resultat: ResultatApercuReduction; readonly ms: number } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };

export interface CalculReduction {
  readonly issue: Promise<IssueReduction | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}

export function calculerReduction(contenu: Contexte, nom: string, options: OptionsReduction, occurrences: number, echelle = 1): CalculReduction {
  if (typeof Worker === "undefined") {
    // Environnement sans travailleur (tests) : calcul direct.
    const t0 = performance.now();
    const resultat = apercuReductionContenu(contenu, nom, options, occurrences, echelle);
    return { issue: Promise.resolve({ genre: "fini", resultat, ms: Math.round(performance.now() - t0) }), annuler: () => {} };
  }
  return lancerTravailleur<Extract<IssueReduction,{genre:"fini"}>>({contenu,nom,options,occurrences,echelle},m=>!("genre" in m)
    ?{genre:"fini",resultat:m.resultat,ms:m.ms}:{genre:"erreur",message:"réponse inattendue"});
}

type IncidentTravailleur={readonly genre:"trop-long"}|{readonly genre:"erreur";readonly message:string};
interface CalculTravailleur<T>{readonly issue:Promise<T|IncidentTravailleur|null>;annuler():void;}

function lancerTravailleur<T>(demande:DemandeTravailleurMaillage,
  lire:(m:ReponseTravailleurMaillage)=>T|IncidentTravailleur):CalculTravailleur<T>{
  let w:Worker;
  try{w=new Worker(new URL("./reduction-maillage.worker.ts",import.meta.url),{type:"module",name:"fadi-planche-maillage"});}
  catch(e){return {issue:Promise.resolve({genre:"erreur",message:e instanceof Error?e.message:String(e)}),annuler:()=>{}};}
  let finir:(x:T|IncidentTravailleur|null)=>void=()=>{};
  const issue=new Promise<T|IncidentTravailleur|null>(r=>{finir=r;});
  let fini=false;
  const clore=(x:T|IncidentTravailleur|null)=>{
    if(fini)return;
    fini=true;
    clearTimeout(minuterie);
    w.terminate();
    finir(x);
  };
  const minuterie=setTimeout(()=>clore({genre:"trop-long"}),DELAI_REDUCTION_MS);
  w.onmessage=(e:MessageEvent<ReponseTravailleurMaillage>)=>clore(lire(e.data));
  w.onerror=(e)=>clore({genre:"erreur",message:e instanceof ErrorEvent?e.message:String(e)});
  try{w.postMessage(demande);}catch(e){clore({genre:"erreur",message:e instanceof Error?e.message:String(e)});}
  return {issue,annuler:()=>clore(null)};
}

/** Première taille mesurée à p95 >= 50 ms en synchrone (voir docs/sandbox/volume-compose-f04.md). */
export const SEUIL_VOLUME_HORS_FIL=1024;
export const recalculVolumeHorsFilRequis=(t:TravailRecalculVolume)=>facesRecalculVolume(t,SEUIL_VOLUME_HORS_FIL)>=SEUIL_VOLUME_HORS_FIL;
export function recalculerVolumeHorsFil(travail:TravailRecalculVolume):CalculTravailleur<{readonly genre:"fini";readonly resultat:IssueRecalculVolume;readonly ms:number}>{
  // Pour un volume lourd, l'absence de Worker n'autorise pas de repli bloquant sur le fil principal.
  return lancerTravailleur<{readonly genre:"fini";readonly resultat:IssueRecalculVolume;readonly ms:number}>({genre:"volume",travail},m=>{
    if("genre" in m&&m.genre==="volume")return {genre:"fini",resultat:m.resultat,ms:m.ms};
    return {genre:"erreur",message:"genre" in m?m.message:"réponse inattendue"};
  });
}

/** Révision d'un contenu par son identité (le modèle est immuable) : un numéro par objet contenu rencontré. */
const revisions = new WeakMap<object, number>();
let prochaineRevision = 1;
export function revisionContenu(c: object): number {
  let r = revisions.get(c);
  if (r === undefined) revisions.set(c, (r = prochaineRevision++));
  return r;
}
