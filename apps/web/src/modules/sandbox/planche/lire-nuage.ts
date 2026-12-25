import { ErreurNuagePoints, formatNuageDuNom, lireNuagePoints, verifierEnteteLaz, type NuagePointsLu } from "@parcours/sandbox-planche-model";
import { budgetNavigateur } from "../../../lib/calcul/budget";
import type { ReponseLaz } from "./lire-laz.worker";

/** Le worker et son WASM ne sont jamais sollicités pour les formats non compressés. */
export async function lireNuageArchive(nom:string, buffer:ArrayBuffer, signal?:AbortSignal):Promise<NuagePointsLu>{
  signal?.throwIfAborted();
  if(formatNuageDuNom(nom)!=="laz")return lireNuagePoints(nom,new Uint8Array(buffer));
  verifierEnteteLaz(new Uint8Array(buffer));
  return budgetNavigateur.executer(()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL("./lire-laz.worker.ts",import.meta.url),{type:"module"});
    const finir=()=>{ w.terminate();signal?.removeEventListener("abort",arreter); };
    const arreter=()=>{finir();reject(signal?.reason??new DOMException("Décodage interrompu.","AbortError"));};
    const erreur=()=>{finir();reject(new ErreurNuagePoints("laz-codec","Décodeur LAZ indisponible."));};
    w.onmessage=({data}:MessageEvent<ReponseLaz>)=>{
      finir();
      if(data.ok)resolve(data.nuage);
      else reject(new ErreurNuagePoints(data.code,"Lecture LAZ refusée."));
    };
    w.onerror=erreur;
    w.onmessageerror=erreur;
    signal?.addEventListener("abort",arreter,{once:true});
    if(signal?.aborted){arreter();return;}
    try{w.postMessage(buffer,[buffer]);}catch{erreur();}
  }),signal);
}
