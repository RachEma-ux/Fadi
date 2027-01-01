import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { canonique, deplacerRepere, statutsReperes, type AnnotationPlan, type PreuveRepere } from "@parcours/geodata-model";
import { appeler, ErreurGeoData } from "../client";
import { basculerVisibilite } from "../composition-ops";
import type { DiagrammeLu } from "../etat/diagramme";
import type { Etat, Historique } from "../etat/revisions-diagramme";
import { IconeTabler } from "./IconeTabler";

type Option = { coucheId:string; versionId:string; preuve:PreuveRepere };
type Catalogue = { options:Option[]; ancre:[number,number]; suite?:string[] };
type Point = [number,number];

const cleRelue=(a:AnnotationPlan)=>canonique([a.id,a.coucheId,a.repere.versionId,a.repere.preuve]);
const REFERENCES_PAR_DEMANDE=100; // borne du serveur

/**
 * Preuves à relire pour cette carte, dans tout l'historique : Annuler et Rétablir remontrent une preuve absente de l'écran,
 * elle doit donc avoir été relue elle aussi. Lots bornés ; le premier porte aussi les repères illustratifs.
 */
export function preuvesARelire(h:Historique,carte:Etat["carte"]):AnnotationPlan[][]{
  const vues=new Map<string,AnnotationPlan>();
  for(const e of [h.present,...h.passe,...h.futur])for(const a of e.annotations??[]){
    if(a.repere.preuve && carte.couches.some(k=>k.coucheId===a.coucheId&&k.versionId===a.repere.versionId))vues.set(cleRelue(a),a);
  }
  const lots:AnnotationPlan[][]=[[]];
  let references=new Set<string>();
  for(const a of vues.values()){
    const p=a.repere.preuve!;
    if(p.statut==="illustratif"){lots[0]!.push(a);continue;}
    const reference=canonique([a.coucheId,p.indicateurId,p.code]);
    if(!references.has(reference)&&references.size===REFERENCES_PAR_DEMANDE){lots.push([]);references=new Set();}
    references.add(reference);
    lots.at(-1)!.push(a);
  }
  return lots;
}

// Un retrait de preuve n'est pas une édition annulable. Ne jamais réinstaller
// la mesure révoquée lors d'un retour arrière ou d'une copie du brouillon.
export function revaliderAnnotations(h:Historique,carte:Etat["carte"],options:Option[],
  demandees:readonly AnnotationPlan[]):Historique{
  if(h.present.carte!==carte)return h;
  // Seules les preuves présentes au départ de cette requête sont concernées.
  // Le même repère peut porter une autre preuve dans une autre révision : chacune est relue pour elle-même.
  const relues=new Set(demandees.map(cleRelue));
  const valides=new Set(options.map(o=>canonique([o.coucheId,o.versionId,o.preuve])));
  const verifier=(a:AnnotationPlan)=>{
    const {versionId,preuve}=a.repere;
    if(!preuve)return a;
    const cle=canonique([a.coucheId,versionId,preuve]);
    if(!relues.has(cleRelue(a))||valides.has(cle))return a;
    if(!carte.couches.some(k=>k.coucheId===a.coucheId&&k.versionId===versionId))return a;
    return {...a,repere:{...a.repere,preuve:null}};
  };
  const nettoyer=(e:Etat):Etat=>{
    const annotations=e.annotations?.map(verifier);
    const d=e.definition;
    const notes=d?.presentation.annotations.map(a=>"repere" in a?verifier(a):a);
    if(!annotations?.some((a,i)=>a!==e.annotations![i]) &&
      !notes?.some((a,i)=>a!==d!.presentation.annotations[i]))return e;
    return {...e,...(annotations?{annotations}:{}),
      ...(d&&notes?{definition:{...d,presentation:{...d.presentation,annotations:notes}}}:{})};
  };
  return {present:nettoyer(h.present),passe:h.passe.map(nettoyer),futur:h.futur.map(nettoyer)};
}

export function useAnnotations(lu:DiagrammeLu|undefined,etat:Etat,actif:boolean,verrou:boolean,modifier:(e:Etat)=>void,
  actualiser:(f:(h:Historique)=>Historique)=>void,historique?:Historique){
  const [lecture,recevoir]=useState<{lu:DiagrammeLu;catalogue:Catalogue|null}>();
  const [id,choisir]=useState<string>();
  const [saisie,rechercher]=useState("");
  const [recherche,lancer]=useState("");
  useEffect(()=>{
    const attente=setTimeout(()=>lancer(saisie.trim()),300);
    return ()=>clearTimeout(attente);
  },[saisie]);
  const selection=useRef<SVGGElement>(null);
  const {carte,annotations=[]}=etat;
  // Un changement d’onglet ou de preuve ne périme pas les autres repères.
  const requete=useRef(0);
  useLayoutEffect(()=>()=>{requete.current++;},[lu,lu?.zone.id,lu?.zone.revision,carte]);
  useEffect(()=>{
    if(!actif||!lu)return;
    const numero=++requete.current;
    const lots=preuvesARelire(historique??{present:etat,passe:[],futur:[]},carte);
    lots.forEach((lot,rang)=>{
      const references=[...new Map(lot.flatMap(({coucheId,repere:{preuve}})=>preuve && preuve.statut!=="illustratif"
        ? [[canonique([coucheId,preuve.indicateurId,preuve.code]),{coucheId,indicateurId:preuve.indicateurId,code:preuve.code}] as const] : [])).values()];
      const body=JSON.stringify({carte,zoneId:lu.zone.id,revisionZone:lu.zone.revision,references,
        ...(recherche?{recherche}:{})});
      const appliquer=(catalogue:Catalogue|null)=>{
        if(numero!==requete.current)return;
        if(rang===0)recevoir({lu,catalogue});
        actualiser(h=>revaliderAnnotations(h,carte,catalogue?.options??[],lot));
      };
      void appeler<Catalogue>("/diagrammes/reperes",{method:"POST",body})
        .then(appliquer,erreur=>{
          if(numero!==requete.current)return;
          if(erreur instanceof ErreurGeoData && [403,404,409,410,422].includes(erreur.statut))appliquer(null);
          else if(rang===0)recevoir({lu,catalogue:null}); // Une panne réseau ne confirme pas un retrait.
        });
    });
  },[lu,actif,carte,recherche]);
  const catalogue=lu && lecture?.lu===lu?lecture.catalogue:undefined;
  const visibles=carte.couches.flatMap(c=>c.visible?annotations.filter(a=>a.coucheId===c.coucheId):[]);
  const cible=annotations.find(a=>a.id===id)??visibles[0];
  const couche=carte.couches.find(k=>k.coucheId===cible?.coucheId)??carte.couches.find(k=>k.visible);
  const note=couche?.visible?cible:undefined;
  const options=catalogue?.options.filter(o=>lu?.couches.has(o.coucheId))??[];
  const remplacer=(liste:AnnotationPlan[])=>{
    if(verrou)return;
    const suivant={...etat,annotations:liste} as Etat;
    if(!liste.length)delete suivant.annotations;
    modifier(suivant);
  };
  const changer=(a:AnnotationPlan)=>remplacer(annotations.map(v=>v.id===a.id?a:v));
  function ajouter(){
    if(!couche?.visible||!catalogue)return;
    const texte=lu?.couches.get(couche.coucheId)?.titre;
    if(!texte)return;
    const id=crypto.randomUUID();
    remplacer([...annotations,{id,coucheId:couche.coucheId,texte:texte.slice(0,240),position:catalogue.ancre,
      repere:{format:"repere/1",crs:"OGC:CRS84",versionId:couche.versionId,couleur:"#994825",
        trait:"continu",taille:23,epaisseur:2,angle:30,preuve:null}}]);
    choisir(id);
  }
  function associer(o:Option|undefined){
    if(!note)return;
    const preuve=o?.preuve??null;
    changer({...note,coucheId:o?.coucheId??note.coucheId,
      ...(preuve && preuve.statut!=="illustratif"?{texte:preuve.titre,position:preuve.position}:{}),
      repere:{...note.repere,versionId:o?.versionId??note.repere.versionId,preuve}});
  }
  return {note,selection,visibles,choisir,catalogue,options,saisie,rechercher,suite:!!catalogue?.suite?.length,
    chercher:!!saisie||!!catalogue?.suite?.length,associer,ajouter,changer,
    plein:annotations.length>=100,lectureSeule:verrou||!actif,visible:couche?.visible,
    supprimer:()=>{remplacer(annotations.filter(a=>a!==note));choisir(undefined);},
    basculer:()=>{if(couche&&!verrou)modifier({...etat,carte:basculerVisibilite(carte,couche.coucheId)});},
  };
}
type Outils = ReturnType<typeof useAnnotations>;

/** Symbole d’un repère, identique en plan et en 3D : 32 unités pour une taille de 32 pixels. */
export const SYMBOLE_REPERE = "M0 -10L8 8L0 4L-8 8Z";

export function Statut({p}:{p:PreuveRepere|null}){
  return p?<><span>{statutsReperes[p.statut]}</span>{p.statut!=="illustratif" && <span translate="no"> / {p.valeur} {p.unite}</span>}</>
    :<><span>Sans preuve</span> / <span>Non évaluée</span></>;
}

export function LegendeAnnotations({outils:o}:{outils:Outils}){
  return <div className="gd-reperes">{o.visibles.slice().reverse().map(a=>
    <button type="button" key={a.id} aria-pressed={o.note===a} onClick={()=>o.choisir(a.id)}>
      <IconeTabler nom="map-pin"/><span><span translate="no">{a.texte}</span><br/><Statut p={a.repere.preuve}/></span>
    </button>)}</div>;
}

export function PanneauAnnotations({outils:o}:{outils:Outils}){
  const a=o.note,r=a?.repere,p=r?.preuve;
  const liste=useId();
  const style=(v:Partial<AnnotationPlan["repere"]>)=>{if(a) o.changer({...a,repere:{...a.repere,...v}});};
  const numero=(cle:"epaisseur"|"taille"|"angle",min:number,max:number)=>
    <input type="number" min={min} max={max} value={r?.[cle]} onChange={e=>{
      if(e.target.validity.valid&&Number.isInteger(e.target.valueAsNumber))style({[cle]:e.target.valueAsNumber});
    }}/>;
  return <div className="gd-annotation">
    <header><h3><IconeTabler nom="map-pin"/> Annotation</h3>
    <button type="button" onClick={o.ajouter} disabled={!o.catalogue||!o.visible||o.plein}><IconeTabler nom="plus"/> Ajouter</button></header>
    {o.catalogue===null?<p role="alert">Indisponible</p>:o.catalogue===undefined?<p>Vérification des sources</p>:null}
    {a&&r?<div className="gd-repere-champs">
      <label><IconeTabler nom="typography"/> Texte<input value={a.texte} maxLength={240} onChange={e=>
        o.changer({...a,texte:e.target.value,repere:{...r,preuve:null}})}/></label>
      <label htmlFor={liste}><IconeTabler nom="file-check"/> Preuve du statut</label>
      {o.chercher&&<label><IconeTabler nom="search"/> Rechercher une valeur
        <input type="search" value={o.saisie} maxLength={120} data-gd-recherche-preuve onChange={e=>o.rechercher(e.target.value)}/></label>}
      {o.suite&&<p role="status" className="gd-information" data-gd-suite>
        {o.saisie?"Plus de 100 valeurs correspondent par calque. Précisez la recherche.":"Seules les 100 premières valeurs de chaque calque sont listées. La recherche par titre ou par code atteint les suivantes."}</p>}
      <select id={liste} value={p?o.options.findIndex(x=>x.coucheId===a.coucheId&&canonique(x.preuve)===canonique(p)):-1}
        onChange={e=>o.associer(o.options[Number(e.target.value)])}>
        <option value="-1">Sans preuve</option>
        {o.options.map(({preuve:v,coucheId},i)=><option key={i} value={i}>{statutsReperes[v.statut]} / {v.source} / {coucheId}
          {v.statut!=="illustratif"?" / "+v.titre+" / "+v.code:""}</option>)}
      </select>
      <div className="gd-justification" aria-live="polite"><strong><Statut p={p??null}/></strong>
        {p?<p translate="no">{p.source} / {r.versionId}{p.statut!=="illustratif"?" / "+p.methode+" / "+p.versionMethode+" / "+p.indicateurId+" / "+p.code:""}</p>
          :<p>Preuve absente. Aucun statut attribué.</p>}</div>
      <h3><IconeTabler nom="palette"/> Style du repère</h3>
      <div className="gd-repere-style">
        <label><IconeTabler nom="palette"/> Couleur<input type="color" value={r.couleur} onChange={e=>style({couleur:e.target.value})}/></label>
        <label><IconeTabler nom="line-dashed"/> Trait<select value={r.trait} onChange={e=>style({trait:e.target.value==="tirets"?"tirets":"continu"})}>
          <option value="continu">Continu</option><option value="tirets">Tirets</option></select></label>
        <label><IconeTabler nom="vector"/> Épaisseur (px){numero("epaisseur",1,6)}</label>
        <label><IconeTabler nom="resize"/> Taille (px){numero("taille",12,32)}</label>
      </div>
      <label><IconeTabler nom="rotate-clockwise"/> Orientation graphique (degrés){numero("angle",0,359)}</label>
      <div className="gd-diagramme-actions">
        <button type="button" onClick={()=>o.selection.current?.focus()}><IconeTabler nom="arrows-move"/> Déplacer</button>
        <button type="button" onClick={o.supprimer}><IconeTabler nom="trash"/> Supprimer</button>
      </div>
      <p>Glisser le repère ou utiliser les flèches du clavier. Le déplacement graphique ne mesure aucune distance.</p>
    </div>:<p>Aucun repère visible.</p>}
  </div>;
}

export function ReperesSVG({outils:o,lu}:{outils:Outils;lu:DiagrammeLu}){
  const [glisse,placer]=useState<{id:string;position:Point}>();
  const contour=useRef<SVGPathElement>(null);
  const dedans=([x,y]:Point)=>contour.current?.isPointInFill(new DOMPoint(x,y));
  return <>
    <path ref={contour} d={lu.plan.chemins.join(" ")} fill="transparent" fillRule="evenodd" pointerEvents="none"/>
    {o.visibles.map(a=>{
      const actif=o.note===a;
      const r=a.repere;
      const depart=lu.plan.projeter(a.position);
      const point=glisse?.id===a.id?glisse.position:depart;
      const [x,y]=point;
      const bx=Math.min(96,Math.max(26,x-50)),by=y>110?Math.max(52,y-48):Math.min(136,y+20);
      const deplacer=(pt:Point)=>{
        if(o.lectureSeule||!dedans(pt)||Math.hypot(pt[0]-depart[0],pt[1]-depart[1])<0.01)return;
        o.changer(deplacerRepere(a,lu.plan.inverser(...pt)));
      };
      return <g key={a.id} data-gd-repere={a.id}>
        {actif && <g pointerEvents="none">
          <path d={`M${x} ${y}L${bx+49} ${by+14}`} stroke={r.couleur} strokeWidth={r.epaisseur}
            vectorEffect="non-scaling-stroke" strokeDasharray={r.trait==="tirets"?"4 3":undefined}/>
          <foreignObject x={bx} y={by} width="98" height="34">
            <div className="gd-repere-texte"><strong translate="no">{a.texte}</strong><br/>
              <Statut p={glisse?.id===a.id?null:r.preuve}/></div>
          </foreignObject>
        </g>}
        <g ref={actif?o.selection:undefined} tabIndex={o.lectureSeule?-1:0} role="button" aria-label={a.texte}
          style={{touchAction:"none",cursor:o.lectureSeule?"default":"move"}}
          transform={`translate(${x} ${y})`}
          onKeyDown={e=>{
            if(o.lectureSeule)return;
            const delta:Record<string,Point>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
            const d=delta[e.key];
            if(d){e.preventDefault();o.choisir(a.id);deplacer([x+d[0],y+d[1]]);}
            if(e.key==="Enter"||e.key===" "){e.preventDefault();o.choisir(a.id);}
          }}
          onPointerDown={e=>{o.choisir(a.id);if(!o.lectureSeule)e.currentTarget.setPointerCapture(e.pointerId);}}
          onPointerMove={e=>{
            const el=e.currentTarget,m=el.ownerSVGElement?.getScreenCTM();
            if(o.lectureSeule||!el.hasPointerCapture(e.pointerId)||!m)return;
            const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
            if(dedans([p.x,p.y]))placer({id:a.id,position:[p.x,p.y]});
          }}
          onPointerUp={()=>{if(glisse?.id===a.id)deplacer(glisse.position);placer(undefined);}}
          onLostPointerCapture={()=>placer(undefined)}>
          <circle r="10" fill="transparent"/>
          <path d={SYMBOLE_REPERE} transform={`rotate(${r.angle}) scale(${r.taille/32})`}
            fill={r.couleur} stroke="var(--gd-fond)" strokeWidth="1"/>
        </g>
      </g>;
    })}
  </>;
}
