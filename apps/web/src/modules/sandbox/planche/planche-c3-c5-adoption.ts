import type { EtatServeur } from "./synchro-serveur";

/** La réponse n'avance que l'édition effectivement présentée au moment de l'accord. */
export function adoptionC5(edition:EtatServeur|undefined,version:number|undefined,incarnation:string|undefined,
  reponse:{version:number;incarnation?:string}){
  return !!incarnation&&version!==undefined&&edition?.genre==="enregistre"&&
    edition.version===version&&edition.incarnation===incarnation&&
    reponse.incarnation===incarnation&&reponse.version===version+1;
}
