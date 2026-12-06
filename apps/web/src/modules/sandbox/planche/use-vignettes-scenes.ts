import { useCallback, useEffect, useRef, useState } from "react";
import type { Id, Modele, Scene } from "@parcours/sandbox-planche-model";
import { creerFileVignettesScenes } from "./vignettes-scenes";

const AUCUNE: Readonly<Record<Id, Scene>> = {};
const URLS_VIDES: ReadonlyMap<Id, string> = new Map();
type TravailVignette = { readonly revision: string; readonly planche: string; readonly scene: Scene; readonly modele: Modele };

const signatureVignette = (s: Scene): string =>
  JSON.stringify([s.position,s.cible,s.champDeVision,s.projection,s.echelle,s.ombres,s.soleil,s.etat,s.repere]);

/** Cache du rendu local, jamais enregistré dans le modèle ou partagé entre Planches. */
export function useVignettesScenes(planche: string, modele: Modele, capturer: (s: Scene,m: Modele) => Promise<Blob|null>) {
  const courant=useRef({planche,modele,capturer});
  courant.current={planche,modele,capturer};
  const file=useRef<ReturnType<typeof creerFileVignettesScenes>|null>(null);
  const travaux=useRef(new Map<Id,TravailVignette>());
  const numeros=useRef(0);
  const images=useRef(new Map<Id,string>());
  const observation=useRef<{ planche: string; signatures: Map<Id,string> }|null>(null);
  const [etat,setEtat]=useState<{ planche:string; urls:ReadonlyMap<Id,string> }>({planche,urls:URLS_VIDES});
  const mettreAJour=useCallback(()=>{
    setEtat({planche:courant.current.planche,urls:new Map(images.current)});
  },[]);
  const retirer=useCallback((id:Id)=>{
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
        if (!actuellement || signatureVignette(actuellement)!==signatureVignette(t.scene)) return;
        retirer(id);
        if (blob) images.current.set(id,URL.createObjectURL(blob));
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
    };
  },[mettreAJour,retirer]);

  const enfile=useCallback((scene:Scene,snapshot?:Modele,force=false)=>{
    const c=courant.current, modele=snapshot??c.modele;
    if (!file.current || !modele.annotations?.scenes?.[scene.id]) return;
    const precedent=travaux.current.get(scene.id);
    if (!force && precedent?.modele===modele && precedent.planche===c.planche) return;
    const revision=String(++numeros.current);
    retirer(scene.id);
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

  return { urls:etat.planche===planche ? etat.urls : URLS_VIDES, recalculer, recalculerScene };
}
