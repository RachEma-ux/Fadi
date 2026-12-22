import { useEffect,useMemo,useRef,useState,type ReactNode } from "react";
import { compilerSchema,FONCTIONS_SCHEMA,lireSchemaImporte,MAX_NOEUDS,MAX_OCTETS_SCHEMA_IMPORT,SIGNATURES_SCHEMA,validerSchema,type FonctionSchema,type ImportSchema,type NoeudSchema,type SchemaParametrique,type SchemasParametriques } from "@parcours/sandbox-planche-model";
import { t,type CleMessage } from "../messages";
import { libelleNoeudSchema,SchemaGraphe,retientToucheSchema } from "./schema-parametrique-graphe";
import { modifierControleSchema,modifierNoeudSchema,nouveauSchema,retirerNoeudSchema } from "./schema-parametrique-edition";
import { appliquerPortsSchema,changementsPortsSchema,type ChangementPortSchema } from "./schema-parametrique-liens";
import type { IssueSchema } from "./schema-parametrique-execution";
import { Pictogramme } from "../pictogrammes/Pictogramme";

const PICTO_IMPORTER = { source: "tabler", nom: "file-import", teinte: "objets" } as const;
const PICTO_EXPORTER = { source: "tabler", nom: "file-export", teinte: "objets" } as const;
const PICTO_REMPLACER = { source: "tabler", nom: "replace", teinte: "objets" } as const;
const PICTO_GARDER = { source: "tabler", nom: "arrow-back-up", teinte: "objets" } as const;
const PICTO_AJOUTER = { source: "tabler", nom: "plus", teinte: "objets" } as const;
const PICTO_RETIRER = { source: "tabler", nom: "trash", teinte: "objets" } as const;
/** M1 : sur téléphone, la fiche du nœud est une section pliée sous le graphe, résumée en une ligne. */
function Fiche({mobile,resume,children}:{mobile:boolean;resume:string;children:ReactNode}){
  return mobile?<details className="planche-schema-fiche" data-planche-schema-fiche><summary translate="no">{resume}</summary>{children}</details>:<>{children}</>;
}
/** Contenu comparable d'un schéma : l'ordre des clés ne compte pas ; un nombre laissé vide (NaN) se distingue de tout nombre. */
const contenuSchema=(s:SchemaParametrique)=>{
  const r=validerSchema(s);
  return JSON.stringify(r.ok?r.schema:s,(_cle,v:unknown)=>typeof v==="number"&&!Number.isFinite(v)?"vide"
    :v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
};
/**
 * Brouillon non appliqué : un schéma ouvert qui diffère de sa version enregistrée, même vidé de ses nœuds ; sans version
 * enregistrée, de son `depart` (nouveau schéma ou exemple tel que posé) ; sans départ (import), dès qu'il a des nœuds. Ce qui
 * le remplacerait (import, nouveau schéma, exemple, choix dans la liste) demande d'abord confirmation : on y perdrait du travail.
 */
export function brouillonNonApplique(brouillon:SchemaParametrique|null,schemas:SchemasParametriques,depart:SchemaParametrique|null=null):boolean{
  if(!brouillon)return false;
  const repere=schemas[brouillon.id]?.schema??depart;
  return repere?contenuSchema(repere)!==contenuSchema(brouillon):brouillon.noeuds.length>0;
}
/** Brouillon gardé hors du panneau : changer d'onglet ou fermer le panneau ne le perd pas. */
export interface BrouillonSchemas {
  readonly schema:SchemaParametrique;
  readonly depart:SchemaParametrique|null;
  readonly actif:string|null;
  readonly historique:readonly (readonly ChangementPortSchema[])[];
  readonly refaire:readonly (readonly ChangementPortSchema[])[];
  /** Un import reste sans aperçu tant qu'on ne l'a pas demandé, aussi au retour. */
  readonly apercevoir:boolean;
}
/** F18 : lit un fichier de schéma choisi par l'utilisateur. La taille est bornée avant toute lecture ; rien n'est exécuté. */
export async function lireFichierSchema(fichier:{readonly size:number;text():Promise<string>},ids:readonly string[]):Promise<ImportSchema>{
  if(fichier.size>MAX_OCTETS_SCHEMA_IMPORT)return {ok:false,raison:"taille"};
  return lireSchemaImporte(await fichier.text(),ids);
}
/** Message lisible d'un import, refusé ou reçu. */
export function messageImportSchema(r:ImportSchema):string{
  if(r.ok)return r.renomme?`${t("planche.schemas.importe")} ${t("planche.schemas.importe-renomme",{id:r.schema.id})}`:t("planche.schemas.importe");
  const motif=r.raison==="taille"?t("planche.schemas.refus.taille",{n:String(MAX_OCTETS_SCHEMA_IMPORT/1024)})
    :r.raison==="json"?t("planche.schemas.refus.json"):t(`planche.schemas.erreur.${r.raison}`);
  return t("planche.schemas.refus",{motif})+(!r.ok&&r.noeud?` (${r.noeud})`:"");
}

export interface ProprietesSchemas {
  readonly schemas:SchemasParametriques;
  readonly lecture:boolean;
  readonly calcul:boolean;
  readonly pret:boolean;
  readonly raison:Extract<IssueSchema,{ok:false}>["raison"]|null;
  readonly onBrouillon:(schema:SchemaParametrique|null)=>void;
  readonly onAppliquer:(schema:SchemaParametrique)=>boolean;
  /** Planche ouverte : le panneau repart de son propre brouillon quand elle change. */
  readonly planche?:string;
  /** Tenu par la Planche, un par document : lu à l'ouverture du panneau, écrit à chaque changement du brouillon. */
  readonly brouillonGarde?:{current:BrouillonSchemas|null};
}
/** Ce qui prendrait la place d'un brouillon non appliqué et attend l'accord. */
type Remplacement={readonly genre:"import";readonly recu:Extract<ImportSchema,{ok:true}>}|{readonly genre:"nouveau"|"exemple"}|{readonly genre:"liste";readonly id:string};
type Famille=Exclude<NoeudSchema["type"],"appel">;
const familles:readonly Famille[]=["parametre","lecture","calcul","serie","geometrie","texte","point","indice"];
const operations=["addition","soustraction","produit","division","sinus","cosinus","radians"] as const;
const mots={addition:"+",soustraction:"-",produit:"*",division:"/",sinus:"sin",cosinus:"cos",radians:"rad"};
const nombre=(texte:string)=>texte.trim()===""?NaN:Number(texte.replace(",","."));
const afficherNombre=(v:number)=>Number.isFinite(v)?v:"";
// Les touches ne sont arrêtées que dans les champs (et dans le graphe, qui gère les siennes) : Ctrl+Z après « Appliquer »
// reste celui de la Planche. Suppr et les lettres ne quittent jamais le panneau : après un bouton, elles effaceraient l'objet
// choisi ou changeraient d'outil.
const couper=(e:{target:EventTarget;key:string;ctrlKey:boolean;metaKey:boolean;altKey:boolean;stopPropagation():void})=>{
  if(!(e.target instanceof Element))return;
  if(retientToucheSchema(e))return e.stopPropagation();
  if(e.target.closest("input,select,textarea,summary")||(e.target.closest("button")&&(e.key==="Enter"||e.key===" ")))e.stopPropagation();
};
function noeudNeuf(id:string,type:Famille|FonctionSchema):NoeudSchema {
  switch(type){
    case "parametre":return {id,type,valeur:NaN};
    case "lecture":return {id,type,parametre:""};
    case "calcul":return {id,type,operation:"addition",a:"",b:""};
    case "serie":return {id,type,nombre:"",debut:"",pas:""};
    case "geometrie":return {id,type,forme:"boite",origine:["","",""],mesure:["","",""]};
    case "texte":return {id,type,valeur:""};
    case "point":return {id,type,xyz:["","",""]};
    case "indice":return {id,type,liste:"",indice:""};
    default:return {id,type:"appel",fonction:type,entrees:Array(SIGNATURES_SCHEMA[type].entrees.filter(p=>!p.facultatif).length).fill("")};
  }
}
function Exemple(s:SchemaParametrique):SchemaParametrique{
  // Exemple explicitement nommé : les mesures sont celles du témoin, pas celles du projet.
  const param=(id:string,valeur:number):NoeudSchema=>({id,type:"parametre",valeur});
  return {...s,controles:{hauteur:{min:1,max:6,unite:"m"}},noeuds:[
    param("zero",0),param("hauteur",2),param("largeur",1),param("profondeur",1),
    {id:"boite",type:"geometrie",forme:"boite",origine:["zero","zero","zero"],mesure:["largeur","profondeur","hauteur"]},
  ]};
}
export function PanneauSchemas(p:ProprietesSchemas){
  const repris=useRef(p.brouillonGarde?.current??null).current;
  const [schema,setSchema]=useState<SchemaParametrique|null>(repris?.schema??null);
  const [depart,setDepart]=useState<SchemaParametrique|null>(repris?.depart??null);
  const [actif,setActif]=useState<string|null>(repris?.actif??null);
  const [famille,setFamille]=useState<Famille|FonctionSchema>("parametre");
  // M1 : chaque lien posé ou retiré (graphe ou listes de la fiche) est un pas d'annulation du brouillon. M1-r1 : un pas ne
  // garde que les ports changés (nœud, port, ancienne et nouvelle source) ; Défaire ne perd rien de ce qui a été saisi depuis.
  const [historique,setHistorique]=useState<readonly (readonly ChangementPortSchema[])[]>(repris?.historique??[]);
  const [refaire,setRefaire]=useState<readonly (readonly ChangementPortSchema[])[]>(repris?.refaire??[]);
  const lienFiche=useRef(false);
  const [apercevoir,setApercevoir]=useState(repris?.apercevoir??true);
  const {brouillonGarde}=p;
  useEffect(()=>{
    if(brouillonGarde)brouillonGarde.current=schema?{schema,depart,actif,historique,refaire,apercevoir}:null;
  },[brouillonGarde,schema,depart,actif,historique,refaire,apercevoir]);
  const [importe,setImporte]=useState<ImportSchema|null>(null);
  const [aConfirmer,setAConfirmer]=useState<Remplacement|null>(null);
  const [garde,setGarde]=useState<Remplacement["genre"]|null>(null);
  const boutonGarder=useRef<HTMLButtonElement>(null),declencheur=useRef<HTMLElement|null>(null);
  useEffect(()=>{if(aConfirmer)boutonGarder.current?.focus()},[aConfirmer]);
  // État courant, relu après la lecture (asynchrone) d'un fichier.
  const courant=useRef({schema,schemas:p.schemas,depart});
  useEffect(()=>{courant.current={schema,schemas:p.schemas,depart}},[schema,p.schemas,depart]);
  const fichierImport=useRef<HTMLInputElement>(null),cadrePanneau=useRef<HTMLDivElement>(null);
  const [mobile,setMobile]=useState(()=>typeof window==="undefined"?false:window.matchMedia("(max-width: 720px)").matches);
  useEffect(()=>{
    const m=window.matchMedia("(max-width: 720px)");
    const maj=()=>setMobile(m.matches);
    m.addEventListener("change",maj);maj();
    return ()=>m.removeEventListener("change",maj);
  },[]);
  const compile=useMemo(()=>schema?compilerSchema(schema):null,[schema]);
  useEffect(()=>{
    p.onBrouillon(apercevoir&&compile?.ok?compile.schema:null);
    return ()=>p.onBrouillon(null);
  },[apercevoir,compile,p.onBrouillon]);
  const n=schema?.noeuds.find(x=>x.id===actif);
  const choisir=(s:SchemaParametrique,neuf=false)=>{
    setSchema(s);setDepart(neuf?s:null);setActif(s.noeuds[0]?.id??null);setHistorique([]);setRefaire([]);setApercevoir(true);setImporte(null);setAConfirmer(null);setGarde(null);
  };
  const recevoir=(r:Extract<ImportSchema,{ok:true}>)=>{
    // Import reçu : le schéma devient le brouillon, aperçu éteint. Rien n'est compilé en script ni exécuté avant la demande.
    choisir(r.schema);setApercevoir(false);setImporte(r);
  };
  const importer=async(fichier:File|undefined)=>{
    if(!fichier||p.lecture)return;
    const r=await lireFichierSchema(fichier,Object.keys(p.schemas));
    setGarde(null);setAConfirmer(null);
    if(!r.ok)return setImporte(r);
    demander({genre:"import",recu:r});
  };
  const remplacer=(x:Remplacement)=>{
    const ids=Object.keys(p.schemas);
    if(x.genre==="import"){
      // L'identifiant a pu être pris pendant l'attente (brouillon appliqué entre-temps) : il est vérifié de nouveau.
      const r=lireSchemaImporte(JSON.stringify(x.recu.schema),ids);
      if(r.ok)recevoir({...r,renomme:r.renomme||x.recu.renomme});else setImporte(r);
    }else if(x.genre==="liste"){
      const s=p.schemas[x.id]?.schema;if(s)choisir(s);
    }else{
      const s=nouveauSchema(t(`planche.schemas.${x.genre}`),ids);
      choisir(x.genre==="exemple"?Exemple(s):s,true);
    }
  };
  /** Remplace le brouillon, ou demande d'abord s'il n'est pas appliqué. */
  function demander(x:Remplacement){
    const {schema:brouillon,schemas,depart}=courant.current;
    if(!brouillonNonApplique(brouillon,schemas,depart))return remplacer(x);
    declencheur.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    setImporte(null);setGarde(null);setAConfirmer(x);
  }
  /** Réponse donnée : le focus revient d'où venait la demande, jamais à la vue. */
  const repondre=(oui:boolean)=>{
    if(!aConfirmer)return;
    setAConfirmer(null);
    if(oui)remplacer(aConfirmer);else setGarde(aConfirmer.genre);
    declencheur.current?.focus();
  };
  const modifierLien=(s:SchemaParametrique)=>{
    if(!schema)return;
    const pas=changementsPortsSchema(schema,s);
    if(pas.length){setHistorique(h=>[...h.slice(-49),pas]);setRefaire([]);}
    setSchema(s);
  };
  // Une liste de la fiche (mettreLien) passe par modifierLien : c'est aussi un pas.
  const adj=(n:NoeudSchema)=>{
    if(!schema)return;
    const s=modifierNoeudSchema(schema,n);
    if(lienFiche.current){lienFiche.current=false;modifierLien(s);}else setSchema(s);
  };
  const annulerLien=()=>{
    const pas=historique[historique.length-1];if(!pas||!schema)return;
    setHistorique(historique.slice(0,-1));setRefaire(r=>[...r,pas]);setSchema(appliquerPortsSchema(schema,pas,"avant"));
  };
  const retablirLien=()=>{
    const pas=refaire[refaire.length-1];if(!pas||!schema)return;
    setRefaire(refaire.slice(0,-1));setHistorique(h=>[...h,pas]);setSchema(appliquerPortsSchema(schema,pas,"apres"));
  };
  const mettreLien=(label:string,value:string,maj:(v:string)=>void)=> <label key={label} className="planche-debit-champ"><span>{label}</span>
    <select value={schema?.noeuds.some(x=>x.id===value)?value:""} disabled={p.lecture} onChange={e=>{lienFiche.current=true;maj(e.target.value);lienFiche.current=false}}>
      <option value="">{t("planche.schemas.aucun")}</option>
      {schema?.noeuds.filter(x=>x.id!==actif).map(x=><option key={x.id} value={x.id} translate="no">{x.id}</option>)}
    </select>
  </label>;
  const champ=(label:string,valeur:string|number,maj:(v:string)=>void,inputMode?:"decimal")=>
    <label className="planche-debit-champ"><span>{label}</span><input inputMode={inputMode} value={valeur} onChange={e=>maj(e.target.value)}/></label>;
  function ajouter(){
    if(!schema||p.lecture||schema.noeuds.length>=MAX_NOEUDS)return;
    let i=1;while(schema.noeuds.some(x=>x.id===`n-${i}`))i++;
    const n=noeudNeuf(`n-${i}`,famille);
    setActif(n.id);setSchema(modifierNoeudSchema({...schema,version:2},n));
  }
  const erreurs=compile&&!compile.ok?compile.raison:p.raison;
  const controls=n?.type==="parametre"&&schema?schema.controles?.[n.id]:undefined;
  const appliquer=()=>{
    // Appliqué : une question en attente n'a plus d'objet.
    if(compile?.ok&&p.onAppliquer(compile.schema)){setApercevoir(false);setAConfirmer(null);}
  };
  function exporter(){
    if(!compile?.ok)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(compile.schema,null,2)+"\n"],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=compile.schema.id+".schema-planche.json";a.click();
    setTimeout(()=>URL.revokeObjectURL(url),0);
  }
  const label=(id:string)=>t(`planche.schemas.port.${id}` as CleMessage);
  let ports:ReactNode=null;
  if(n?.type==="lecture")ports=champ(t("planche.schemas.nom"),n.parametre,v=>adj({...n,parametre:v}));
  if(n?.type==="texte")ports=champ(t("planche.schemas.valeur"),n.valeur,v=>adj({...n,valeur:v.slice(0,80)}));
  if(n?.type==="point")ports=n.xyz.map((v,i)=>mettreLien(["X","Y","Z"][i]!,v,r=>{
    const xyz:[string,string,string]=[...n.xyz];xyz[i]=r;adj({...n,xyz});
  }));
  if(n?.type==="indice")ports=<>{mettreLien(label("liste"),n.liste,v=>adj({...n,liste:v}))}{mettreLien(label("indice"),n.indice,v=>adj({...n,indice:v}))}</>;
  if(n?.type==="calcul")ports=<><select aria-label={libelleNoeudSchema(n)} value={n.operation} onChange={ev=>{
    const operation=operations.find(o=>o===ev.target.value);if(!operation)return;
    const {b,...reste}=n;adj(operation==="sinus"||operation==="cosinus"||operation==="radians"?{...reste,operation}:{...reste,operation,b:b??""});
  }}>{operations.map(o=><option key={o} value={o}>{mots[o]}</option>)}</select>
  {mettreLien(label("a"),n.a,v=>adj({...n,a:v}))}
  {(n.operation!=="sinus"&&n.operation!=="cosinus"&&n.operation!=="radians")&&mettreLien(label("b"),n.b??"",v=>adj({...n,b:v}))}</>;
  if(n?.type==="serie")ports=(["nombre","debut","pas"] as const).map(k=>mettreLien(label(k),n[k],v=>adj({...n,[k]:v})));
  if(n?.type==="geometrie"){
    ports=<><select aria-label={libelleNoeudSchema(n)} value={n.forme} onChange={e=>adj({...n,forme:e.target.value==="boite"?"boite":"segment"})}><option value="boite">planche.boite</option><option value="segment">planche.ligne</option></select>
     {(["origine","mesure"] as const).flatMap(k=>n[k].map((v,i)=>mettreLien(`${label(k)} ${["X","Y","Z"][i]}`,v,r=>{
       const a:[string,string,string]=[...n[k]];a[i]=r;adj({...n,[k]:a});
     })))}</>;
  }
  if(n?.type==="appel")ports=<>{SIGNATURES_SCHEMA[n.fonction].entrees.map((port,i)=>mettreLien(`${t("planche.schemas.port.entree",{n:String(i+1)})}: ${port.id}`,n.entrees[i]??"",v=>{
    const entrees=[...n.entrees];if(port.facultatif&&!v)entrees.splice(i);else entrees[i]=v;
    adj({...n,entrees});
  }))}{mettreLien(label("ordre"),n.apres??"",v=>{const {apres:_a,...reste}=n;adj(v?{...reste,apres:v}:reste)})}</>;
  return <div ref={cadrePanneau} tabIndex={-1} className="planche-controle planche-schemas" data-planche-schemas data-planche-schema-apercu={p.pret?"pret":undefined} onKeyDown={couper}>
    <div className="planche-debit-barre">
      <select aria-label={t("planche.schemas.choisir")} value={schema&&p.schemas[schema.id]?schema.id:""} onChange={ev=>{
        if(p.schemas[ev.target.value])demander({genre:"liste",id:ev.target.value});
      }}><option value="">{t("planche.schemas.choisir")}</option>
      {Object.values(p.schemas).map(({schema:s})=><option key={s.id} value={s.id} translate="no">{s.nom}</option>)}</select>
      {!mobile&&!p.lecture&&<button type="button" onClick={()=>demander({genre:"nouveau"})} data-planche-schema-nouveau>{t("planche.schemas.nouveau")}</button>}
      {!p.lecture&&<button type="button" onClick={()=>demander({genre:"exemple"})} data-planche-schema-exemple>{t("planche.schemas.exemple")}</button>}
      {!p.lecture&&<><button type="button" onClick={()=>fichierImport.current?.click()} data-planche-schema-importer><Pictogramme picto={PICTO_IMPORTER} /> {t("planche.schemas.importer")}</button>
        <input ref={fichierImport} type="file" accept=".json,application/json" hidden aria-label={t("planche.schemas.importer")} onChange={e=>{const f=e.target.files?.[0];e.target.value="";void importer(f)}}/></>}
    </div>
    {aConfirmer&&schema&&<div role="alertdialog" aria-labelledby="planche-schema-confirmer" className="planche-debit-reglages" data-planche-schema-confirmer={aConfirmer.genre}
      onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();repondre(false);}}}>
      <p id="planche-schema-confirmer">{aConfirmer.genre==="import"?t("planche.schemas.import-remplacer",{nom:schema.nom})
        :t("planche.schemas.remplacer",{nom:schema.nom,cible:aConfirmer.genre==="liste"?p.schemas[aConfirmer.id]?.schema.nom??aConfirmer.id:t(`planche.schemas.${aConfirmer.genre}`)})}</p>
      <div className="planche-debit-barre">
        <button type="button" onClick={()=>repondre(true)} data-planche-schema-remplacer><Pictogramme picto={PICTO_REMPLACER} /> {t("planche.schemas.import-remplacer.oui")}</button>
        <button type="button" ref={boutonGarder} onClick={()=>repondre(false)} data-planche-schema-garder><Pictogramme picto={PICTO_GARDER} /> {t("planche.schemas.import-remplacer.non")}</button>
      </div>
    </div>}
    {garde&&<p role="status" data-planche-schema-garde={garde}>{t(garde==="import"?"planche.schemas.import-garde":"planche.schemas.garde")}</p>}
    {importe&&<p role={importe.ok?"status":"alert"} data-planche-schema-import={importe.ok?"recu":importe.raison}>{messageImportSchema(importe)}</p>}
    {schema&&<>
      {!mobile&&!p.lecture&&champ(t("planche.schemas.nom"),schema.nom,v=>setSchema({...schema,nom:v.slice(0,60)}))}
      {!mobile&&!p.lecture&&<div className="planche-debit-barre">
        <select aria-label={t("planche.schemas.fonction")} value={famille} onChange={e=>setFamille(e.target.value as Famille|FonctionSchema)}>
          {familles.map(f=><option key={f} value={f}>{t(`planche.schemas.noeud.${f}`)}</option>)}
          {FONCTIONS_SCHEMA.map(f=><option key={f} value={f}>planche.{f}</option>)}
        </select><button type="button" onClick={ajouter} disabled={schema.noeuds.length>=MAX_NOEUDS} data-planche-schema-ajouter><Pictogramme picto={PICTO_AJOUTER} /> {t("planche.schemas.ajouter")}</button>
      </div>}
      <SchemaGraphe schema={schema} actif={actif} erreur={compile&&!compile.ok?compile.noeud:undefined} onChoisir={setActif}
        lecture={p.lecture} onModifier={modifierLien} onAnnuler={annulerLien} peutAnnuler={historique.length>0} onRetablir={retablirLien} peutRetablir={refaire.length>0} tactile={mobile}/>
      <Fiche mobile={mobile} resume={t("planche.schemas.fiche.resume",{id:n?n.id:t("planche.schemas.fiche.aucun")})}>
      <label className="planche-debit-champ"><span>{t("planche.schemas.objet")}</span><select value={actif??""} onChange={e=>setActif(e.target.value||null)}>
        <option value="">{t("planche.schemas.aucun")}</option>{schema.noeuds.map(x=><option key={x.id} value={x.id} translate="no">{x.id} : {x.type==="appel"?`planche.${x.fonction}`:libelleNoeudSchema(x)}</option>)}
      </select></label>
      {n?.type==="parametre"&&<>
        {controls&&<label className="planche-debit-champ"><span>{t("planche.schemas.valeur")} : {afficherNombre(n.valeur)} {controls.unite==="m"?"m":controls.unite==="degres"?t("planche.schemas.degres"):""}</span><input type="range" min={controls.min} max={controls.max} step="any" value={Number.isFinite(n.valeur)?n.valeur:controls.min} disabled={p.lecture} onChange={e=>adj({...n,valeur:e.target.valueAsNumber})} data-planche-schema-curseur/></label>}
        {!p.lecture&&champ(t("planche.schemas.valeur"),afficherNombre(n.valeur),v=>adj({...n,valeur:nombre(v)}),"decimal")}
        {!mobile&&!p.lecture&&(()=>{
          const regler=(delta:Partial<NonNullable<typeof controls>>)=>setSchema(modifierControleSchema(schema,n.id,{min:NaN,max:NaN,unite:"sans",...controls,...delta}));
          return <div className="planche-debit-reglages">
            {champ(t("planche.schemas.min"),afficherNombre(controls?.min??NaN),v=>regler({min:nombre(v)}),"decimal")}
            {champ(t("planche.schemas.max"),afficherNombre(controls?.max??NaN),v=>regler({max:nombre(v)}),"decimal")}
            <label className="planche-debit-champ"><span>{t("planche.schemas.unite")}</span><select value={controls?.unite??"sans"} onChange={e=>regler({unite:e.target.value==="m"?"m":e.target.value==="degres"?"degres":"sans"})}>
              <option value="sans">{t("planche.schemas.sans")}</option><option value="m">{t("planche.schemas.metres")}</option><option value="degres">{t("planche.schemas.degres")}</option>
            </select></label>
            {controls&&<button type="button" onClick={()=>setSchema(modifierControleSchema(schema,n.id,null))}>{t("planche.schemas.annuler-bornes")}</button>}
          </div>;
        })()}
      </>}
      {!p.lecture&&n&&ports}
      {!mobile&&!p.lecture&&n&&<button type="button" onClick={()=>{setSchema(retirerNoeudSchema(schema,n.id));setActif(null);cadrePanneau.current?.focus({preventScroll:true})}} data-planche-schema-retirer><Pictogramme picto={PICTO_RETIRER} /> {t("planche.schemas.retirer")}</button>}
      </Fiche>
      <label><input type="checkbox" checked={apercevoir} onChange={e=>setApercevoir(e.target.checked)}/> {t("planche.schemas.apercu")}</label>
      {p.calcul&&<p role="status">{t("planche.schemas.attente")}</p>}
      {erreurs&&<p role="alert" data-planche-schema-erreur={erreurs}>{t(`planche.schemas.erreur.${erreurs}`)}{compile&&!compile.ok&&compile.noeud?<> (<span translate="no">{compile.noeud}</span>)</>:null}</p>}
      {compile?.ok&&<details><summary>{t("planche.schemas.code")}</summary><pre data-planche-schema-code>{compile.code}</pre></details>}
      <div className="planche-debit-barre">
        <button type="button" onClick={exporter} disabled={!compile?.ok} data-planche-schema-exporter><Pictogramme picto={PICTO_EXPORTER} /> {t("planche.schemas.exporter")}</button>
        <button type="button" onClick={()=>setApercevoir(false)} disabled={!apercevoir}>{t("planche.schemas.annuler")}</button>
        <button type="button" onClick={appliquer} disabled={p.lecture||!compile?.ok||p.calcul||!p.pret||!!p.raison} data-planche-schema-appliquer>{t("planche.schemas.appliquer")}</button>
      </div>
    </>}
  </div>;
}
