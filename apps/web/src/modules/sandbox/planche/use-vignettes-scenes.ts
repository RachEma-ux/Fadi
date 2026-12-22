import { useCallback, useEffect, useRef, useState } from "react";
import type { Id, Modele, Scene } from "@parcours/sandbox-planche-model";
import { memeDessin, memeDessinPourScene } from "./dessin-vignette";
import { PAUSE_VIGNETTES, creerFileVignettesScenes, planifierApresPause } from "./vignettes-scenes";

const AUCUNE: Readonly<Record<Id, Scene>> = {};
const URLS_VIDES: ReadonlyMap<Id, string> = new Map();
const AUCUNE_ATTENTE: ReadonlySet<Id> = new Set();
type TravailVignette = { readonly revision: string; readonly planche: string; readonly scene: Scene; readonly modele: Modele };

const signatureVignette = (s: Scene): string =>
  JSON.stringify([s.position,s.cible,s.champDeVision,s.projection,s.echelle,s.ombres,s.soleil,s.etat,s.repere]);

/** Attente après la dernière modification du dessin (ms) avant de refaire les vignettes à l'écran. */
export const CALME_DESSIN = 2000;

/**
 * Cache du rendu local, jamais enregistré dans le modèle ou partagé entre Planches. Une vignette redessine tout le modèle :
 * elle n'est calculée que panneau Scènes ouvert (`ouvert`) et sa ligne visible (`montrer`), une à la fois, quand la personne
 * ne manipule pas la vue (`occupee`) ; fermer le panneau ou faire défiler la ligne abandonne celles qui attendent.
 * Une vignette dont le dessin a changé est retirée, et refaite si sa ligne est à l'écran ou quand elle y arrive.
 */
export function useVignettesScenes(planche: string, modele: Modele, ouvert: boolean, occupee: () => boolean, capturer: (s: Scene,m: Modele) => Promise<Blob|null>) {
  const courant=useRef({planche,modele,ouvert,occupee,capturer});
  courant.current={planche,modele,ouvert,occupee,capturer};
  const file=useRef<ReturnType<typeof creerFileVignettesScenes>|null>(null);
  const travaux=useRef(new Map<Id,TravailVignette>());
  const numeros=useRef(0);
  const images=useRef(new Map<Id,{ url: string; modele: Modele }>());
  const observation=useRef<{ planche: string; signatures: Map<Id,string> }|null>(null);
  /** Captures rendues vides : pas redemandées avant un recalcul ou un changement de la scène. */
  const echecs=useRef(new Map<Id,Modele>());
  const dessinChange=useRef(-Infinity);
  const visibles=useRef(new Set<Id>());
  /** Dernière entrée ou sortie d'une ligne : la liste défile encore, on attend. */
  const defilement=useRef(-Infinity);
  const [etat,setEtat]=useState<{ planche:string; ouvert:boolean; urls:ReadonlyMap<Id,string>; attente:ReadonlySet<Id> }>({planche,ouvert,urls:URLS_VIDES,attente:AUCUNE_ATTENTE});
  /** Scènes sans vignette à montrer en attente : ni calculées, ni rendues vides. */
  const manquantes=():Id[]=>courant.current.ouvert
    ? Object.keys(courant.current.modele.annotations?.scenes ?? AUCUNE).filter(id=>!images.current.has(id)&&!echecs.current.has(id)) : [];
  const mettreAJour=useCallback(()=>{
    setEtat({planche:courant.current.planche,ouvert:courant.current.ouvert,urls:new Map([...images.current].map(([id,i])=>[id,i.url])),attente:new Set(manquantes())});
  },[]);
  const retirer=useCallback((id:Id)=>{
    echecs.current.delete(id);
    const ancienne=images.current.get(id);
    if (ancienne) {
      URL.revokeObjectURL(ancienne.url);
      images.current.delete(id);
    }
  },[]);

  const enfile=useCallback((scene:Scene,snapshot?:Modele,force=false)=>{
    const c=courant.current, modele=snapshot??c.modele;
    if (!file.current || !modele.annotations?.scenes?.[scene.id]) return;
    const precedent=travaux.current.get(scene.id);
    if (!force && precedent?.modele===modele && precedent.planche===c.planche) return;
    const revision=String(++numeros.current);
    retirer(scene.id);
    if (!c.ouvert || !visibles.current.has(scene.id)) {
      // Hors de l'écran : rien à calculer, et une capture en cours, périmée, ne sera pas montrée.
      travaux.current.delete(scene.id);
      file.current.oublier(scene.id);
      return;
    }
    travaux.current.set(scene.id,{revision,planche:c.planche,modele,scene});
    file.current.demander(scene.id,revision);
  },[retirer]);

  useEffect(()=>{
    const actuelle=creerFileVignettesScenes({
      planifier:planifierApresPause(()=>courant.current.occupee()||performance.now()-defilement.current<PAUSE_VIGNETTES||performance.now()-dessinChange.current<CALME_DESSIN),
      capturer:async(id,revision)=>{
        const t=travaux.current.get(id), {planche,modele,capturer}=courant.current;
        if (!t || t.revision!==revision || t.planche!==planche || !modele.annotations?.scenes?.[id]) return null;
        // Le dessin du départ de la capture, pas celui de la demande : elle a pu attendre longtemps.
        travaux.current.set(id,{...t,modele});
        return capturer(t.scene,modele);
      },
      publier:(id,revision,blob)=>{
        const t=travaux.current.get(id), c=courant.current;
        if (!t || t.revision!==revision || t.planche!==c.planche) return;
        travaux.current.delete(id);
        const actuellement=c.modele.annotations?.scenes?.[id];
        if (!actuellement || signatureVignette(actuellement)!==signatureVignette(t.scene)) return mettreAJour();
        retirer(id);
        if (!memeDessinPourScene(t.modele,c.modele,actuellement)) enfile(actuellement);
        else if (blob) images.current.set(id,{url:URL.createObjectURL(blob),modele:c.modele});
        else echecs.current.set(id,c.modele);
        mettreAJour();
      },
    });
    file.current=actuelle;
    return ()=>{
      actuelle.disposer();
      file.current=null;
      travaux.current.clear();
      observation.current=null;
      for(const {url} of images.current.values()) URL.revokeObjectURL(url);
      images.current.clear();
      echecs.current.clear();
    };
  },[enfile,mettreAJour,retirer]);

  const scenes = modele.annotations?.scenes ?? AUCUNE;
  useEffect(()=>{
    const ancien=observation.current;
    const signatures=new Map(Object.values(scenes).map(s=>[s.id,signatureVignette(s)]));
    observation.current={planche,signatures};
    if (!ancien || ancien.planche!==planche) {
      file.current?.annuler();
      travaux.current.clear();
      for(const id of [...images.current.keys()]) retirer(id);
      echecs.current.clear();
      mettreAJour();
      return;
    }
    let changement=false;
    for(const id of ancien.signatures.keys()) if(!signatures.has(id)) {
      file.current?.oublier(id);
      travaux.current.delete(id);
      retirer(id);
      changement=true;
    }
    for(const [id,sig] of signatures) if(ancien.signatures.get(id)!==sig) {
      enfile(scenes[id]!);
      changement=true;
    }
    if(changement) mettreAJour();
  },[planche,scenes,enfile,mettreAJour,retirer]);

  const precedent=useRef(modele);
  /** Le dessin a changé, ou le panneau s'ouvre : retire les vignettes périmées ; celles à l'écran se refont après un calme. */
  useEffect(()=>{
    const change=precedent.current!==modele && !memeDessin(precedent.current,modele);
    precedent.current=modele;
    if(change) dessinChange.current=performance.now();
    if(!ouvert) return;
    let perimees=false;
    for(const s of Object.values(modele.annotations?.scenes ?? AUCUNE)) {
      const image=images.current.get(s.id), base=image?.modele ?? echecs.current.get(s.id);
      if(base ? memeDessinPourScene(base,modele,s) : !change) {
        if(image) image.modele=modele;
        continue;
      }
      if(base) perimees=true;
      enfile(s);
    }
    if(perimees) mettreAJour();
  },[ouvert,modele,enfile,mettreAJour]);

  // Ouverture du panneau ou autre Planche : les vignettes visibles qui manquent se calculent ; fermeture : rien n'attend plus.
  useEffect(()=>{
    if(!ouvert) {
      file.current?.annuler();
      travaux.current.clear();
      visibles.current.clear();
    } else for(const id of manquantes()) enfile(courant.current.modele.annotations!.scenes![id]!);
    mettreAJour();
  },[ouvert,planche,enfile,mettreAJour]);

  /** Une ligne de la liste entre à l'écran ou en sort. */
  const montrer=useCallback((id:Id,visible:boolean)=>{
    defilement.current=performance.now();
    if(!visible) {
      visibles.current.delete(id);
      if(file.current?.retirerAttente(id)) travaux.current.delete(id);
      return;
    }
    visibles.current.add(id);
    const s=courant.current.modele.annotations?.scenes?.[id];
    if(s && !images.current.has(id) && !echecs.current.has(id)) enfile(s);
  },[enfile]);

  const recalculer=useCallback(()=>{
    for(const s of Object.values(courant.current.modele.annotations?.scenes ?? AUCUNE)) enfile(s,undefined,true);
    mettreAJour();
  },[enfile,mettreAJour]);

  const recalculerScene=useCallback((id:Id,snapshot:Modele)=>{
    const s=snapshot.annotations?.scenes?.[id];
    if(!s)return;
    enfile(s,snapshot,true);
    mettreAJour();
  },[enfile,mettreAJour]);

  const aJour=etat.planche===planche&&etat.ouvert===ouvert;
  return { urls:aJour ? etat.urls : URLS_VIDES, attente:aJour ? etat.attente : AUCUNE_ATTENTE, montrer, recalculer, recalculerScene };
}
