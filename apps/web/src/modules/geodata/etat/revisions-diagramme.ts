import { useRef, useState } from "react";
import { adapterRecit, avecRecit, avecVue, recitDe, vueDe, type Recit } from "./recit-diagramme";
import { motifsPlan, canonique, type Composition, type DefinitionDiagramme, type ModeCadreDiagramme, type VueDiagramme } from "@parcours/geodata-model";
import { api, appeler, ErreurGeoData, type CoucheRecue, type ZoneRecue } from "../client";
import { annonceVue3D, CarteIncertaine, calquesHorsZone, carteDeReference, demandeDecoupage, echecPreparation, reprendreParNom, type PreparationVue3D } from "./preparer-vue-3d";
import { epoqueProposee } from "./epoque-diagramme";
import { EnregistrementIncertain, envoyerRevision, reponsePerdue, signatureEnvoi, type AccesRevisions, type EnvoiEnAttente } from "./envoi-diagramme";

export type Trace = { type: "sommets" | "contour"; visible: boolean; opacite: number };
export type Etat = { /** Récit mis de côté tant que la preuve est à refaire ; il ne s'enregistre qu'avec elle. */ recit?: Recit; /** Point de vue 3D mis de côté de même. */ vue?: VueDiagramme; preuveInvalidee?: "sources" | "gabarit" | "zone"; definition?: import("@parcours/geodata-model").DefinitionDiagramme; annotations?: import("@parcours/geodata-model").AnnotationPlan[]; feuille?: import("@parcours/geodata-model").FeuillePlan; carte: Composition; traces: Trace[]; mode: ModeCadreDiagramme };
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

// Un résultat L02 est immuable. Le nom, le cadre et la révision de présentation
// peuvent changer sans renouveler sa preuve. Hors calcul, comparer les références
// de la zone et des couches, même masquées, indépendamment de leur ordre graphique.
export function clePreuveEcriture(zone:Pick<ZoneRecue,"id"|"revision">,carte:Composition,
  resultats:readonly {id:string}[]=[]):string {
  if(resultats.length)return canonique(resultats.map(r=>r.id).sort());
  const couches=carte.couches.map(c=>[c.coucheId,c.versionId] as const)
    .sort(([a],[b])=>a<b ? -1 : a>b ? 1 : 0);
  return canonique([zone.id,zone.revision,couches]);
}

export function initial(carte:Composition):Etat {
  return { carte, mode:"rectangle", traces:[
    {type:"sommets",visible:true,opacite:1}, {type:"contour",visible:true,opacite:0.75},
  ] };
}
// Le style, la visibilité, l’ordre et la mise en page ne changent pas les entrées du calcul.
export function sourcesDiagramme(carte: Composition) {
  return canonique(carte.couches.map(({ coucheId, versionId, filtre }) =>
    canonique({ coucheId, versionId, filtre })).sort());
}

export function editerDiagramme(etat: Etat, modification: Partial<Etat>): Etat {
  const suivant = { ...etat, ...modification };
  if (!etat.definition) {
    if (!etat.recit || modification.carte === undefined) return suivant;
    const { recit: _ancien, ...sansRecit } = suivant;
    const { recit } = adapterRecit(etat.recit, suivant.carte);
    return { ...sansRecit, ...(recit ? { recit } : {}) };
  }
  const motif = sourcesDiagramme(etat.carte) !== sourcesDiagramme(suivant.carte) ? "sources"
    : suivant.feuille?.gabarit !== etat.definition.gabarit.id ||
      suivant.feuille.version !== etat.definition.gabarit.version ? "gabarit" : null;
  if (!motif) return suivant;
  const { definition: _preuve, ...sansPreuve } = suivant;
  const { recit } = adapterRecit(recitDe(etat), suivant.carte), vue = vueDe(etat);
  return { ...sansPreuve, preuveInvalidee: motif, ...(recit ? { recit } : {}), ...(vue ? { vue } : {}) };
}

// La preuve reste liée au gabarit et à sa version, pas à l’orientation de la feuille.
export function gabaritCompatible(requis: NonNullable<Etat["definition"]>["gabarit"]|undefined,
  id:string|undefined, version:string|undefined) {
  return !requis || (requis.id===id && requis.version===version);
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
// Stockage indisponible (navigation privée) : la carte d'un essai échoué est seulement reprise tant que l'écran est ouvert.
const cartesEssais=new Map<string,string>();
const lireMemoire=(cle:string)=>{try{return localStorage.getItem(cle)??cartesEssais.get(cle);}catch{return cartesEssais.get(cle);}};
function ecrireMemoire(cle:string,id:string|undefined){
  if(id)cartesEssais.set(cle,id);else cartesEssais.delete(cle);
  try{if(id)localStorage.setItem(cle,id);else localStorage.removeItem(cle);}catch{/* mémoire de l'écran seulement */}
}
const pile=(present:Etat):Historique=>({passe:[],present,futur:[]});
export function useRevisions(zone:ZoneRecue,composition:Composition,motif?:Etat["preuveInvalidee"],recitGarde?:Recit) {
  const [h,setH]=useState(()=>{ const garde=adapterRecit(recitGarde,composition).recit; return pile({...initial(composition),...(motif?{preuveInvalidee:motif,...(garde?{recit:garde}:{})}:{})}); });
  const [nom,nommer]=useState(zone.nom);
  const [detache,marquer]=useState(false);
  const [lecture,ouvrir]=useState<Lecture>();
  const [liste,lister]=useState<Resume[]>([]);
  const [conflit,signaler]=useState<number>();
  const [message,informer]=useState("");
  // La prise est synchrone, y compris entre deux événements précédant le rendu React.
  const verrou = useRef(false);
  const [relecture,verrouiller]=useState(false);
  function reserverCatalogue(){
    if(verrou.current)return;
    verrou.current=true;
    verrouiller(true);
    return ()=>{verrou.current=false;verrouiller(false);};
  }
  const envoiEnAttente=useRef<EnvoiEnAttente|undefined>(undefined);
  const [occupe,attendre]=useState(false);
  const [preparation,noterPreparation]=useState<PreparationVue3D>();
  const [compare,comparer]=useState<Lecture>();
  const [refus,bloquer]=useState(false);
  const [avisLecture,perimer]=useState<ActualisationRequise>();
  const [demandee,noterDemande]=useState<Reference>();
  const [refusEcriture,retenirRefus]=useState<{cle:string;avis:ActualisationRequise}>();
  const cle=clePreuveEcriture(zone,h.present.carte,h.present.definition?.resultats);
  const preuveRefusee=!!refusEcriture&&(refusEcriture.cle===cle||!!h.present.preuveInvalidee);
  const actualisation=avisLecture??(preuveRefusee?refusEcriture.avis:undefined);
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
    envoiEnAttente.current=undefined;
    marquer(false);ouvrir(v);nommer(v.nom);setH(pile(extraire(v)));signaler(undefined);comparer(undefined);bloquer(false);invalider(undefined);
  }
  async function executer(action:()=>Promise<void>,ecriture=false){
    if(verrou.current||(ecriture&&preuveRefusee))return;
    verrou.current=true;
    attendre(true);informer("");perimer(undefined);
    try{await action();}
    catch(e){
      const perimee = lireActualisationRequise(e);
      if(perimee){
        if(ecriture)retenirRefus({cle,avis:perimee});
        else perimer(perimee);
        setH(h=>{
          const {definition,...reste}=h.present;
          if(!definition && !reste.preuveInvalidee)return h;
          const recit=recitDe(h.present),vue=vueDe(h.present);
          // Une réponse du serveur invalide aussi les preuves de l’historique.
          return pile({...reste,preuveInvalidee:perimee.cause==="zone"?"zone":"sources",...(recit?{recit}:{}),...(vue?{vue}:{})});
        });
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
      }else if(ecriture&&(e instanceof EnregistrementIncertain||reponsePerdue(e))){
        informer("Résultat inconnu : le serveur n’a pas répondu. Réessayez, rien ne sera enregistré deux fois.");
        await listeCourante().catch(()=>undefined);
      }else informer("Échec de la demande. Les modifications locales sont conservées.");
    }finally{verrou.current=false;attendre(false);}
  }
  const listeCourante=async()=>lister((await appeler<{revisions:Resume[]}>("/diagrammes?zoneId="+encodeURIComponent(zone.id))).revisions);
  const acces:AccesRevisions<Lecture>={
    envoyer:(corps,cle)=>appeler<Lecture>("/diagrammes",{method:"POST",body:JSON.stringify(corps),headers:{"Idempotency-Key":cle}}),
    enregistree:async envoi=>{
      const {revisions,demande}=await appeler<{revisions:Resume[];demande?:string|null}>("/diagrammes?zoneId="+encodeURIComponent(zone.id)+"&demande="+encodeURIComponent(envoi.cle));
      const {precedent}=envoi.corps;
      return precedent?revisions.some(r=>r.id===precedent.id&&r.revision===precedent.revision+1):!!demande;
    },
  };
  // Une demande sans réponse reste en attente ; toute réponse nette, succès ou refus, la clôt, et l'ouverture d'un autre
  // diagramme ou d'un nouveau brouillon l'oublie : la révision enregistrée se retrouve alors dans la liste.
  async function envoyer(signature:string,precedent:Reference|undefined,corps:Parameters<typeof envoyerRevision>[3]){
    try{
      const v=await envoyerRevision(acces,envoiEnAttente.current,{signature,diagramme:precedent?.id},corps);
      if(v)envoiEnAttente.current=undefined;
      return v;
    }catch(e){
      if(e instanceof EnregistrementIncertain)envoiEnAttente.current=e.envoi;
      else if(!reponsePerdue(e))envoiEnAttente.current=undefined;
      throw e;
    }
  }
  const relire=(r:Reference,seulementComparer=false)=>executer(async()=>{
    noterDemande(seulementComparer?undefined:r);
    const v=await appeler<Lecture>("/diagrammes/"+encodeURIComponent(r.id)+"/"+r.revision);
    if(seulementComparer)comparer(v);
    else {installer(v);informer("Révision ouverte");}
  });
  const enregistrer=(copie=false)=>executer(async()=>{
    if(h.present.preuveInvalidee)return;
    const {definition,feuille}=h.present;
    const {recit:_deCote,vue:_vueDeCote,...envoye}=h.present;
    if(!gabaritCompatible(definition?.gabarit,feuille?.gabarit,feuille?.version)){
      informer("Diagramme indisponible.");
      return;
    }
    const precedent=lecture&&!copie?{id:lecture.id,revision:lecture.revision}:undefined;
    const v=await envoyer(signatureEnvoi("brouillon",copie,envoye,nom,zone.revision,precedent??null),precedent,
      async()=>({...envoye,nom,zoneId:zone.id,revisionZone:zone.revision,...(precedent?{precedent}:{})}));
    if(!v)return;
    installer(v);
    informer("Brouillon enregistré");lister([]);
  },true);
  // GDE-L06 : découpage, puis nouvelle révision du brouillon. Une carte créée avant un échec est dite et reprise ensuite.
  const memoire="fadi.geodata.vue3d."+zone.id+"."+(lecture?.id??nom.trim());
  const preparerVue3D=(couches:ReadonlyMap<string,CoucheRecue>)=>executer(async()=>{
    const {preuveInvalidee:_motif,definition:_ancienne,recit:_deCote,vue:_vueDeCote,...base}=h.present;
    noterPreparation({etat:"calcul"});
    let carte:string|undefined,idCarte:string|undefined,nonExamines:number|undefined;
    const precedent=lecture?{id:lecture.id,revision:lecture.revision}:undefined;
    try{
      const v=await envoyer(signatureEnvoi("vue-3d",base,recitDe(h.present)??null,vueDe(h.present)??null,nom,zone.revision,precedent??null),precedent,async()=>{
      // Carte neuve à chaque préparation : celle d'un diagramme enregistré porte sa preuve. Seule la carte d'un essai qui
      // n'a rien enregistré est reprise.
      const reference=await carteDeReference(api,nom,base.carte,lireMemoire(memoire),
        e=>e instanceof ErreurGeoData && [404,410].includes(e.statut));
      carte=reference.nom;idCarte=reference.id;
      ecrireMemoire(memoire,reference.id);
      const demande=demandeDecoupage(zone,base.carte,couches,reference);
      if(!demande){noterPreparation({etat:"echec",motif:"calques",carte});return null;}
      const calcul=await appeler<{reference:DefinitionDiagramme["resultats"][number];resultat:{objets:{coucheId:string}[];objetsNonExamines?:number}}>(
        "/decoupages",{method:"POST",body:JSON.stringify(demande)});
      nonExamines=calcul.resultat.objetsNonExamines;
      const vides=calquesHorsZone(base.carte,calcul.resultat.objets);
      if(vides.length){noterPreparation({etat:"hors-zone",calques:new Set(vides),carte});return null;}
      ecrireMemoire(memoire,undefined);
      return {
        ...base,feuille:{gabarit:"superposition",version:"1",terrain:null,orientation:base.feuille?.orientation??"paysage",legende:base.feuille?.legende??"droite"},
        definition:avecVue(avecRecit({...demande,resultats:[calcul.reference]},recitDe(h.present),base.carte),vueDe(h.present)),
        nom,zoneId:zone.id,revisionZone:zone.revision,...(precedent?{precedent}:{}),
      };});
      if(!v)return;
      installer(v);
      noterPreparation(undefined);
      informer(annonceVue3D(nonExamines));lister([]);
    }catch(erreur){
      const incertaine=erreur instanceof CarteIncertaine?erreur.nom:undefined;
      const inconnu=erreur instanceof EnregistrementIncertain;
      const e=erreur instanceof CarteIncertaine||inconnu?erreur.origine:erreur;
      if(incertaine)ecrireMemoire(memoire,reprendreParNom(incertaine));
      // Refus net de l'enregistrement : la carte n'est désignée par rien, l'essai suivant la reprend.
      else if(!inconnu&&idCarte)ecrireMemoire(memoire,idCarte);
      noterPreparation(inconnu?{etat:"inconnu"}:{etat:"echec",motif:echecPreparation(e),...(carte?{carte}:{}),...(incertaine?{incertaine}:{})});
      if(inconnu)await listeCourante().catch(()=>undefined);
      // Conflit, droits ou actualisation : mêmes suites que tout enregistrement.
      if(e instanceof ErreurGeoData && (e.statut===409 && e.code!=="revision_conflict" || [401,403].includes(e.statut)))throw e;
    }
  });
  const publier=()=>executer(async()=>{
    if(!lecture||modifie||publie||conflit||h.present.preuveInvalidee)return;
    installer(await appeler<Lecture>("/diagrammes/"+encodeURIComponent(lecture.id)+"/publier",{
      method:"POST",body:JSON.stringify({attendue:lecture.revision}),
    }));
    informer("Publication figée");lister([]);
  },true);
  function detacher(actualiser:boolean){
    const annotations=h.present.annotations??[];
    if(actualiser&&annotations.some(a=>!composition.couches.some(c=>c.coucheId===a.coucheId))){
      informer("Couche d’annotation indisponible.");
      return;
    }
    const notes=annotations.length?{annotations:annotations.map(a=>{
      const k=composition.couches.find(c=>c.coucheId===a.coucheId)!;
      return k.versionId===a.repere.versionId && !k.filtre ? a :
        {...a,repere:{...a.repere,versionId:k.versionId,preuve:null}};
    })}:{};
    const etat=actualiser
      ? h.present.definition || h.present.preuveInvalidee
        ? editerDiagramme(h.present,{carte:composition,...notes})
        : {mode:h.present.mode,traces:h.present.traces,carte:composition,...notes}
      : h.present;
    envoiEnAttente.current=undefined;
    marquer(true);ouvrir(undefined);signaler(undefined);comparer(undefined);setH(pile(etat));bloquer(false);invalider(undefined);
    informer("Nouveau brouillon");
  }
  return {h,actualiserHistorique:setH,relecture,reserverCatalogue,nom,nommer,lecture,liste,conflit,message,occupe,compare,refus,motifFeuille,requalifier,publie,modifie,actualisation,epoque:epoqueProposee(demandee,avisLecture),preuveRefusee,
    modifier:(a:Etat|"annuler"|"retablir")=>setH(h=>transition(h,a)),
    revisions:()=>executer(listeCourante),relire,enregistrer,preparerVue3D,preparation,publier,detacher};
}
