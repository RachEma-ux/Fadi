import { useState } from "react";
import { motifsPlan, canonique, type Composition, type ModeCadreDiagramme } from "@parcours/geodata-model";
import { appeler, ErreurGeoData, type ZoneRecue } from "../client";

export type Trace = { type: "sommets" | "contour"; visible: boolean; opacite: number };
export type Etat = { definition?: import("@parcours/geodata-model").DefinitionDiagramme; annotations?: import("@parcours/geodata-model").AnnotationPlan[]; feuille?: import("@parcours/geodata-model").FeuillePlan; carte: Composition; traces: Trace[]; mode: ModeCadreDiagramme };
type Reference = { id: string; revision: number };
type Resume = Reference & { nom:string; etat:"brouillon"|"publie"; creeLe:string; revisionZone:number };
type Lecture = Resume & Etat & {zoneId:string};

export type ActualisationRequise =
  | { cause: "zone"; revisionZone: number }
  | { cause: "couche" }
  | { cause: "composition" };

export function lireActualisationRequise(erreur: unknown): ActualisationRequise | undefined {
  if (!(erreur instanceof ErreurGeoData) || erreur.statut !== 409 || erreur.code !== "actualisation_requise") return;
  const { cause, revisionZone } = erreur.corps;
  if (cause === "couche") return { cause };
  if (cause === "composition") return { cause };
  if (cause !== undefined && cause !== "zone") return;
  const revision = typeof revisionZone === "string" ? Number(revisionZone) : revisionZone;
  if (typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0) {
    return { cause: "zone", revisionZone: revision };
  }
}

export function initial(carte:Composition):Etat {
  return { carte, mode:"rectangle", traces:[
    {type:"sommets",visible:true,opacite:1}, {type:"contour",visible:true,opacite:0.75},
  ] };
}
export type Historique = { passe:Etat[]; present:Etat; futur:Etat[] };
export function transition(h:Historique,action:Etat|"annuler"|"retablir"):Historique {
  const {passe,present,futur}=h;
  if(action==="annuler")return passe.length
    ? {passe:passe.slice(0,-1),present:passe.at(-1)!,futur:[present,...futur]}:h;
  if(action==="retablir")return futur.length
    ? {passe:[...passe,present],present:futur[0]!,futur:futur.slice(1)}:h;
  return {passe:[...passe.slice(-49),present],present:action,futur:[]};
}
const extraire=({carte,traces,mode,feuille,annotations,definition}:Etat):Etat=>({carte,traces,mode,...(annotations?.length?{annotations}:{}),...(definition?{definition}:{}),...(feuille?{feuille}:{})});
const pile=(present:Etat):Historique=>({passe:[],present,futur:[]});
export function useRevisions(zone:ZoneRecue,composition:Composition) {
  const [h,setH]=useState(()=>pile(initial(composition)));
  const [nom,nommer]=useState(zone.nom);
  const [detache,marquer]=useState(false);
  const [lecture,ouvrir]=useState<Lecture>();
  const [liste,lister]=useState<Resume[]>([]);
  const [conflit,signaler]=useState<number>();
  const [message,informer]=useState("");
  const [occupe,attendre]=useState(false);
  const [compare,comparer]=useState<Lecture>();
  const [refus,bloquer]=useState(false);
  const [actualisation,perimer]=useState<ActualisationRequise>();
  const [motifFeuille,invalider]=useState<string>();
  function requalifier(){
    if (refus || occupe) return;
    invalider(undefined);
    informer("");
  }
  const publie=lecture?.etat==="publie";
  const modifie=detache||nom!==(lecture?.nom??zone.nom) || canonique(h.present)!==canonique(lecture?extraire(lecture):initial(composition));
  function installer(v:Lecture){
    if(v.zoneId!==zone.id||Number(v.revisionZone)!==zone.revision)throw new Error();
    marquer(false);ouvrir(v);nommer(v.nom);setH(pile(extraire(v)));signaler(undefined);comparer(undefined);bloquer(false);invalider(undefined);
  }
  async function executer(action:()=>Promise<void>){
    if(occupe)return;
    attendre(true);informer("");perimer(undefined);
    try{await action();}
    catch(e){
      const perimee = lireActualisationRequise(e);
      if(perimee){
        perimer(perimee);
      }else if(e instanceof ErreurGeoData && e.statut===409 && e.code==="publie_fige"){
        informer("Publication figée : enregistrez un nouveau brouillon.");
      }else if(e instanceof ErreurGeoData && e.statut===409 && e.code!=="actualisation_requise"){
        signaler(Number(e.corps.revisionCourante));comparer(undefined);
      }else if(e instanceof ErreurGeoData && e.statut===422){
        const motif=e.corps.motif;
        comparer(undefined);
        if(e.code==="resultat_indisponible" && motif==="preuve_alteree"){
          bloquer(true);informer("Preuve de calcul altérée ou incohérente.");
        }else if(e.code==="feuille_indisponible" && typeof motif==="string" && Object.hasOwn(motifsPlan,motif)){
          invalider(motifsPlan[motif as keyof typeof motifsPlan]);
        }else{
          bloquer(true);informer("Diagramme indisponible.");
        }
      }else if(e instanceof ErreurGeoData && [401,403,404,410].includes(e.statut)){
        bloquer(true);comparer(undefined);informer("Diagramme indisponible.");
      }else informer("Échec de la demande. Les modifications locales sont conservées.");
    }finally{attendre(false);}
  }
  const listeCourante=async()=>lister((await appeler<{revisions:Resume[]}>("/diagrammes?zoneId="+encodeURIComponent(zone.id))).revisions);
  const relire=(r:Reference,seulementComparer=false)=>executer(async()=>{
    const v=await appeler<Lecture>("/diagrammes/"+encodeURIComponent(r.id)+"/"+r.revision);
    if(seulementComparer)comparer(v);
    else {installer(v);informer("Révision ouverte");}
  });
  const enregistrer=(copie=false)=>executer(async()=>{
    const precedent=lecture&&!copie?{id:lecture.id,revision:lecture.revision}:undefined;
    installer(await appeler<Lecture>("/diagrammes",{method:"POST",body:JSON.stringify({
      ...h.present,nom,zoneId:zone.id,revisionZone:zone.revision,precedent,
    })}));
    informer("Brouillon enregistré");lister([]);
  });
  const publier=()=>executer(async()=>{
    if(!lecture||modifie||publie||conflit)return;
    installer(await appeler<Lecture>("/diagrammes/"+encodeURIComponent(lecture.id)+"/publier",{
      method:"POST",body:JSON.stringify({attendue:lecture.revision}),
    }));
    informer("Publication figée");lister([]);
  });
  function detacher(actualiser:boolean){
    if(actualiser && h.present.definition){informer("Actualisation impossible");return;}
    const annotations=h.present.annotations??[];
    if(actualiser&&annotations.some(a=>!composition.couches.some(c=>c.coucheId===a.coucheId))){
      informer("Couche d’annotation indisponible.");
      return;
    }
    const etat=actualiser?{mode:h.present.mode,traces:h.present.traces,carte:composition,
      ...(annotations.length?{annotations:annotations.map(a=>{
        const k=composition.couches.find(c=>c.coucheId===a.coucheId)!;
        return k.versionId===a.repere.versionId && !k.filtre ? a :
          {...a,repere:{...a.repere,versionId:k.versionId,preuve:null}};
      })}:{}),
    }:h.present;
    marquer(true);ouvrir(undefined);signaler(undefined);comparer(undefined);setH(pile(etat));bloquer(false);invalider(undefined);
    informer("Nouveau brouillon");
  }
  return {h,nom,nommer,lecture,liste,conflit,message,occupe,compare,refus,motifFeuille,requalifier,publie,modifie,actualisation,
    modifier:(a:Etat|"annuler"|"retablir")=>setH(h=>transition(h,a)),
    revisions:()=>executer(listeCourante),relire,enregistrer,publier,detacher};
}
