import { useCallback, useEffect, useRef, useState } from "react";
import type { Id, Modele, Scene } from "@parcours/sandbox-planche-model";
import { creerFileVignettesScenes } from "./vignettes-scenes";

const AUCUNE: Readonly<Record<Id, Scene>> = {};
const URLS_VIDES: ReadonlyMap<Id, string> = new Map();
const AUCUNE_ATTENTE: ReadonlySet<Id> = new Set();
type TravailVignette = { readonly revision: string; readonly planche: string; readonly scene: Scene; readonly modele: Modele };

const signatureVignette = (s: Scene): string =>
  JSON.stringify([s.position,s.cible,s.champDeVision,s.projection,s.echelle,s.ombres,s.soleil,s.etat,s.repere]);

/**
 * Cache du rendu local, jamais enregistré dans le modèle ou partagé entre Planches. Une vignette redessine tout le modèle :
 * elle n'est calculée que panneau Scènes ouvert (`ouvert`) ; le fermer abandonne celles qui attendent.
 */
export function useVignettesScenes(planche: string, modele: Modele, ouvert: boolean, capturer: (s: Scene,m: Modele) => Promise<Blob|null>) {
  const courant=useRef({planche,modele,ouvert,capturer});
  courant.current={planche,modele,ouvert,capturer};
  const file=useRef<ReturnType<typeof creerFileVignettesScenes>|null>(null);
  const travaux=useRef(new Map<Id,TravailVignette>());
  const numeros=useRef(0);
  const images=useRef(new Map<Id,string>());
  const observation=useRef<{ planche: string; signatures: Map<Id,string> }|null>(null);
  /** Captures rendues vides : pas redemandées avant un recalcul ou un changement de la scène. */
  const echecs=useRef(new Set<Id>());
  const [etat,setEtat]=useState<{ planche:string; urls:ReadonlyMap<Id,string>; attente:ReadonlySet<Id> }>({planche,urls:URLS_VIDES,attente:AUCUNE_ATTENTE});
  const mettreAJour=useCallback(()=>{
    setEtat({planche:courant.current.planche,urls:new Map(images.current),attente:new Set(travaux.current.keys())});
  },[]);
  const retirer=useCallback((id:Id)=>{
    echecs.current.delete(id);
    const ancienne=images.current.get(id);
    if (ancienne) {
      URL.revokeObjectURL(ancienne);
      images.current.delete(id);
    }
  },[]);

  useEffect(()=>{
    const actuelle=creerFileVignettesScenes({
      capturer:async(id,revision)=>{
        const t=travaux.current.get(id);
        if (!t || t.revision!==revision || t.planche!==courant.current.planche ||
          !courant.current.modele.annotations?.scenes?.[id]) return null;
        return courant.current.capturer(t.scene,t.modele);
      },
      publier:(id,revision,blob)=>{
        const t=travaux.current.get(id), c=courant.current;
        if (!t || t.revision!==revision || t.planche!==c.planche) return;
        travaux.current.delete(id);
        const actuellement=c.modele.annotations?.scenes?.[id];
        if (!actuellement || signatureVignette(actuellement)!==signatureVignette(t.scene)) return mettreAJour();
        retirer(id);
        if (blob) images.current.set(id,URL.createObjectURL(blob));
        else echecs.current.add(id);
        mettreAJour();
      },
    });
    file.current=actuelle;
    return ()=>{
      actuelle.disposer();
      file.current=null;
      travaux.current.clear();
      observation.current=null;
      for(const url of images.current.values()) URL.revokeObjectURL(url);
      images.current.clear();
      echecs.current.clear();
    };
  },[mettreAJour,retirer]);

  const enfile=useCallback((scene:Scene,snapshot?:Modele,force=false)=>{
    const c=courant.current, modele=snapshot??c.modele;
    if (!file.current || !modele.annotations?.scenes?.[scene.id]) return;
    const precedent=travaux.current.get(scene.id);
    if (!force && precedent?.modele===modele && precedent.planche===c.planche) return;
    const revision=String(++numeros.current);
    retirer(scene.id);
    if (!c.ouvert) return;
    travaux.current.set(scene.id,{revision,planche:c.planche,modele,scene});
    file.current.demander(scene.id,revision);
  },[retirer]);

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

  // Ouverture du panneau : les vignettes qui manquent se calculent ; fermeture : rien n'attend plus.
  useEffect(()=>{
    if(!ouvert) {
      file.current?.annuler();
      travaux.current.clear();
    } else for(const s of Object.values(courant.current.modele.annotations?.scenes ?? AUCUNE))
      if(!images.current.has(s.id) && !echecs.current.has(s.id)) enfile(s);
    mettreAJour();
  },[ouvert,planche,enfile,mettreAJour]);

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

  const aJour=etat.planche===planche;
  return { urls:aJour ? etat.urls : URLS_VIDES, attente:aJour ? etat.attente : AUCUNE_ATTENTE, recalculer, recalculerScene };
}
