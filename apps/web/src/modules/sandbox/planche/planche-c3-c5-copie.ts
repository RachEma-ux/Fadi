import { empreintePlanche, lireModelePlanche, type Modele } from "@parcours/sandbox-planche-model";
import type { ConsultationPublique } from "./consultations-client";

export interface CopieC5 {
  cle:string;
  autorisation?:string;
  nom:string;
  creeLe:string;
  mesure:boolean;
  modele:Modele;
  revision:string;
  limite:number|null;
  recue:number;
}
export async function cleCopieC5(jeton:string) {
  const octets=new TextEncoder().encode(jeton);
  const hash=await crypto.subtle.digest("SHA-256",octets);
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}
export function preparerCopieC5(c:ConsultationPublique,cle:string,depart:number):CopieC5|null {
  const modele=lireModelePlanche(c.modele);
  if(!modele||typeof c.mesure!=="boolean"||typeof c.nom!=="string"||!Number.isFinite(Date.parse(c.creeLe)))return null;
  const fin=Date.parse(c.copieJusqua??"");
  const serveur=Date.parse(c.maintenant??"");
  // Une horloge locale lente ne doit pas prolonger la durée renvoyée par le serveur.
  const limite=Math.min(fin,depart+(fin-serveur));
  return {cle,nom:c.nom,creeLe:c.creeLe,mesure:c.mesure,modele,revision:empreintePlanche(modele),
    limite:cle&&Number.isFinite(limite)&&limite>depart&&serveur>=Date.parse(c.creeLe)?limite:null,recue:depart};
}
export function valideC5(c:CopieC5,maintenant:number){
  return c.limite!==null&&Number.isFinite(c.limite)&&maintenant>=c.recue&&maintenant<c.limite;
}
export function relireCopieC5(c:CopieC5|undefined,cle:string,maintenant:number){
  if(!c||!cle||c.cle!==cle||!valideC5(c,maintenant)||typeof c.mesure!=="boolean"||
    typeof c.nom!=="string"||!Number.isFinite(Date.parse(c.creeLe)))return null;
  const modele=lireModelePlanche(c.modele);
  return modele&&empreintePlanche(modele)===c.revision?{...c,modele}:null;
}

// Un accord local distinct de la copie est obligatoire. Son retrait est synchrone,
// avant le premier await de la purge, y compris si IndexedDB échoue ou reste bloquée.
const marque=(cle:string)=>"fadi.c5.copie."+cle;
const interdites=new Set<string>();
export function eligibleC5(c:CopieC5){
  try{return !!c.autorisation&&!interdites.has(c.cle)&&localStorage.getItem(marque(c.cle))===c.autorisation;}
  catch{return false;}
}
export function interdireC5(cle:string){
  interdites.add(cle);
  try{localStorage.removeItem(marque(cle));}catch{/* La suppression physique reste nécessaire. */}
}
export async function conserverC5(c:CopieC5){
  const autorisation=crypto.randomUUID();
  localStorage.setItem(marque(c.cle),autorisation);
  interdites.delete(c.cle);
  const copie={...c,autorisation};
  await stockageC5(c.cle,copie);
  if(!eligibleC5(copie))throw Error();
}

/** Une seule transaction par opération, résolue après validation par IndexedDB. */
export function stockageC5(cle:string,action:"lire"|"effacer"|CopieC5):Promise<CopieC5|undefined>{
  if(action==="effacer")interdireC5(cle);
  return new Promise((resolve,reject)=>{
    const ouverture=indexedDB.open("fadi-consultations-c5",1);
    ouverture.onupgradeneeded=()=>ouverture.result.createObjectStore("copies");
    ouverture.onerror=ouverture.onblocked=()=>reject();
    ouverture.onsuccess=()=>{
      const db=ouverture.result;
      try{
        const tx=db.transaction("copies",action==="lire"?"readonly":"readwrite");
        const table=tx.objectStore("copies");
        const requete=action==="lire"?table.get(cle):action==="effacer"?table.delete(cle):table.put(action,cle);
        tx.oncomplete=()=>{
          const copie=action==="lire"?requete.result:undefined;
          resolve(copie&&eligibleC5(copie)?copie:undefined);
        };
        tx.onabort=()=>reject();
      }catch(e){reject(e);}
      finally{db.close();}
    };
  });
}

export async function lecteurDisponibleC5(){
  if(!navigator.serviceWorker?.controller||!("caches" in window))return false;
  const coquille=await caches.match("/index.html");
  if(!coquille?.ok)return false;
  const scripts=Array.from(document.scripts,s=>s.src).filter(s=>s&&new URL(s).origin===location.origin);
  if(!scripts.length)return false;
  const ressources=await Promise.all(scripts.map(s=>caches.match(s,{ignoreSearch:true})));
  return ressources.every(r=>r?.ok);
}
