import { useEffect, useState } from "react";
import type { Composition } from "@parcours/geodata-model";
import type { useRevisions } from "../etat/revisions-diagramme";
import { api } from "../client";
import { nomCouche } from "../etat/libelles-couche";
import { heureSuisse } from "../contexte-osm-ops";
import { adapterRecit, recitDe } from "../etat/recit-diagramme";
import { AvisPerteRecit } from "./diagramme/AvisPerteRecit";
import { SectionPliable, useSections } from "./diagramme/SectionPliable";
import { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";
import { RACCOURCI_EXPORT_DIAGRAMME } from "./ExportDiagramme";

type Revision=ReturnType<typeof useRevisions>;
type NomLu=(k:Composition["couches"][number])=>string|undefined;
/** Calques par leur nom ; identifiants de couche et de version sous « Références techniques », pliées. */
function Versions({carte,nomLu}:{carte:Composition;nomLu:NomLu}){
  // Une révision à actualiser n'est pas lue par l'aperçu : ses couches sont alors nommées depuis leur fiche.
  const [titres,recevoir]=useState<ReadonlyMap<string,string>>(new Map());
  const manquants=[...new Set(carte.couches.filter(k=>!nomLu(k)).map(k=>k.coucheId))].sort().join(" ");
  useEffect(()=>{
    let actif=true;
    recevoir(new Map());
    for(const id of manquants?manquants.split(" "):[])void api.couche(id).then(c=>c.titre,()=>"")
      .then(titre=>{if(actif)recevoir(t=>new Map(t).set(id,titre));});
    return ()=>{actif=false;};
  },[manquants]);
  return <><ul>{carte.couches.map(k=>{
    const nom=nomLu(k),titre=nom??titres.get(k.coucheId);
    return <li key={k.coucheId}><span translate={titre?"no":undefined}>{nomCouche(titre,k.coucheId,titre!==undefined)}</span></li>;
  })}</ul>
    <details><SommairePliable titre="Références techniques" resume="Identifiants des couches et des versions"/>
      <ul>{carte.couches.map(k=><li key={k.coucheId} translate="no">{k.coucheId} / {k.versionId}</li>)}</ul></details></>;
}
export function RevisionsDiagramme({r,composition,nomLu}:{r:Revision;composition:Composition;nomLu:NomLu}){
  const sections=useSections();
  const [actualisation,voir]=useState(false);
  const [demande,demander]=useState<{id:string;revision:number}>();
  const recharger=(v:{id:string;revision:number})=>{
    if(r.modifie||r.conflit)demander(v);
    else void r.relire(v);
  };
  const { perte }=adapterRecit(recitDe(r.h.present),composition);
  const cible=r.conflit&&r.lecture?{id:r.lecture.id,revision:r.conflit}:null;
  return <fieldset disabled={r.occupe} className="gd-revisions" aria-label="Révisions">
    {demande&&<div role="alert">
      <p>Abandonner les modifications locales ?</p>
      <button type="button" onClick={()=>demander(undefined)}><IconeTabler nom="arrow-left"/> Continuer à modifier</button>
      <button type="button" onClick={()=>{void r.relire(demande);demander(undefined);}}><IconeTabler nom="circle-check"/> Confirmer le rechargement</button>
    </div>}
    {cible&&<div role="alert" className="gd-diagramme-avis">
      <strong>Une autre révision a été enregistrée.</strong>
      <p><span>Révision attendue</span> {r.lecture?.revision} / <span>Révision courante</span> {cible.revision}</p>
      <button type="button" onClick={()=>r.relire(cible,true)}><IconeTabler nom="square-half"/> Comparer</button>
      {r.compare&&<div><b translate="no">{r.compare.nom}</b><p><span>Calques visibles</span> {r.compare.carte.couches.filter(c=>c.visible).length}
        / <span>Brouillon local</span> {r.h.present.carte.couches.filter(c=>c.visible).length}</p>
        <Versions carte={r.compare.carte} nomLu={nomLu}/></div>}
      <button type="button" onClick={()=>r.enregistrer(true)} disabled={r.refus||r.preuveRefusee||!r.nom.trim()}><IconeTabler nom="bookmark-plus"/> Enregistrer une copie</button>
      <button type="button" onClick={()=>recharger(cible)}><IconeTabler nom="bookmarks"/> Recharger</button>
    </div>}
    <SectionPliable nom="revisions" sections={sections} avant={<IconeTabler nom="bookmarks"/>} titre="Révisions"
      resume={r.lecture?<><span>{r.lecture.etat==="publie"?"Publication figée":"Brouillon"}</span> {r.lecture.revision}</>:"Aucune révision ouverte"}>
    <button type="button" onClick={r.revisions}><IconeTabler nom="bookmarks"/> Rouvrir</button>
    {r.liste.map(v=><button type="button" key={v.id+":"+v.revision} className="gd-choix-revision"
      onClick={()=>recharger(v)}>
      <IconeTabler nom={v.etat==="publie"?"lock":"file-description"}/>
      <span translate="no">{v.nom}</span><span>{v.etat==="publie"?"Publication figée":"Brouillon"}</span>
      <span>{v.revision}</span><time dateTime={v.creeLe}>{heureSuisse(v.creeLe)}</time>
    </button>)}
    {r.lecture&&!r.refus&&<>
      <button type="button" onClick={()=>r.detacher(false)}><IconeTabler nom="bookmark-plus"/> Nouveau brouillon</button>
      <button type="button" aria-expanded={actualisation} onClick={()=>voir(!actualisation)}><IconeTabler nom="stack-2"/> Actualiser les sources</button>
      {actualisation&&<div>
        <strong>Sources enregistrées</strong><Versions carte={r.lecture.carte} nomLu={nomLu}/>
        <strong>Composition courante</strong><Versions carte={composition} nomLu={nomLu}/>
        <p>Reprendre la composition courante dans un nouveau brouillon sans modifier la publication.</p>
        {perte&&<AvisPerteRecit perte={perte}/>}
        <div className="gd-diagramme-actions">
          <button type="button" onClick={()=>voir(false)}><IconeTabler nom="arrow-left"/> Ne pas actualiser</button>
          <button type="button" onClick={()=>{r.detacher(true);voir(false);}}><IconeTabler nom="circle-check"/> Confirmer l’actualisation</button>
        </div>
      </div>}
    </>}
    </SectionPliable>
  </fieldset>;
}
/** GDE-L05 : une révision enregistrée et non modifiée s'exporte ; un brouillon modifié doit d'abord être enregistré. */
export const exportable=(r:Revision,pret:boolean)=>pret&&!!r.lecture&&!r.modifie&&!r.occupe&&!r.conflit&&!r.refus&&!r.preuveRefusee;
export function ActionsDiagramme({r,pret,exporter,nomLu}:{r:Revision;pret:boolean;exporter():void;nomLu:NomLu}){
  const [confirmation,confirmer]=useState(false);
  useEffect(()=>confirmer(false),[r.lecture,r.modifie]);
  const interdit=!pret||r.occupe||r.preuveRefusee||r.publie||!!r.conflit||!r.nom.trim();
  return <footer className="gd-diagramme-actions">
    <label>Nom du diagramme<input maxLength={120} value={r.nom} disabled={r.occupe||r.publie} onChange={e=>r.nommer(e.target.value)}/></label>
    <button type="button" disabled={interdit} onClick={()=>r.enregistrer()}><IconeTabler nom="bookmark-plus"/> Enregistrer le brouillon</button>
    <button type="button" disabled={interdit||!r.lecture||r.modifie} onClick={()=>confirmer(!confirmation)}>
      <IconeTabler nom="lock"/> Publier</button>
    <button type="button" disabled={!exportable(r,pret)} onClick={exporter} aria-keyshortcuts={RACCOURCI_EXPORT_DIAGRAMME}
      data-gd-exporter-diagramme><IconeTabler nom="file-export"/> Exporter <kbd translate="no">{RACCOURCI_EXPORT_DIAGRAMME}</kbd></button>
    {pret&&!r.occupe&&!r.preuveRefusee&&r.modifie&&<small data-gd-export-avis>Enregistrez le diagramme avant de l'exporter.</small>}
    {confirmation&&r.lecture&&!interdit&&!r.modifie&&<div>
      <strong translate="no">{r.nom}</strong> <span>Révision de la zone</span> {r.lecture.revisionZone}
      <Versions carte={r.h.present.carte} nomLu={nomLu}/>
      <button type="button" onClick={()=>{confirmer(false);void r.publier();}}><IconeTabler nom="circle-check"/> Confirmer la publication</button>
    </div>}
  </footer>;
}
