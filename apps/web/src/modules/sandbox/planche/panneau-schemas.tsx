import { useEffect,useMemo,useRef,useState,type ReactNode } from "react";
import { compilerSchema,FONCTIONS_SCHEMA,lireSchemaImporte,MAX_NOEUDS,MAX_OCTETS_SCHEMA_IMPORT,SIGNATURES_SCHEMA,type FonctionSchema,type ImportSchema,type NoeudSchema,type SchemaParametrique,type SchemasParametriques } from "@parcours/sandbox-planche-model";
import { t,type CleMessage } from "../messages";
import { libelleNoeudSchema,SchemaGraphe } from "./schema-parametrique-graphe";
import { modifierControleSchema,modifierNoeudSchema,nouveauSchema,retirerNoeudSchema } from "./schema-parametrique-edition";
import type { IssueSchema } from "./schema-parametrique-execution";
import { Pictogramme } from "../pictogrammes/Pictogramme";

const PICTO_IMPORTER = { source: "tabler", nom: "file-import", teinte: "objets" } as const;
const PICTO_EXPORTER = { source: "tabler", nom: "file-export", teinte: "objets" } as const;
const PICTO_REMPLACER = { source: "tabler", nom: "replace", teinte: "objets" } as const;
const PICTO_GARDER = { source: "tabler", nom: "arrow-back-up", teinte: "objets" } as const;
/**
 * Brouillon non appliqué : un schéma ouvert qui a des nœuds et diffère de sa version enregistrée (ou n'en a pas). Un import
 * qui le remplacerait demande d'abord confirmation : on y perdrait du travail.
 */
export function brouillonNonApplique(brouillon:SchemaParametrique|null,schemas:SchemasParametriques):boolean{
  if(!brouillon||brouillon.noeuds.length===0)return false;
  const enregistre=schemas[brouillon.id]?.schema;
  return !enregistre||JSON.stringify(enregistre)!==JSON.stringify(brouillon);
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
}
type Famille=Exclude<NoeudSchema["type"],"appel">;
const familles:readonly Famille[]=["parametre","lecture","calcul","serie","geometrie","texte","point","indice"];
const operations=["addition","soustraction","produit","division","sinus","cosinus","radians"] as const;
const mots={addition:"+",soustraction:"-",produit:"*",division:"/",sinus:"sin",cosinus:"cos",radians:"rad"};
const nombre=(texte:string)=>texte.trim()===""?NaN:Number(texte.replace(",","."));
const afficherNombre=(v:number)=>Number.isFinite(v)?v:"";
const couper=(e:{stopPropagation():void})=>e.stopPropagation();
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
  const [schema,setSchema]=useState<SchemaParametrique|null>(null);
  const [actif,setActif]=useState<string|null>(null);
  const [famille,setFamille]=useState<Famille|FonctionSchema>("parametre");
  const [lien,setLien]=useState<string|null>(null);
  const [apercevoir,setApercevoir]=useState(true);
  const [importe,setImporte]=useState<ImportSchema|null>(null);
  const [aConfirmer,setAConfirmer]=useState<Extract<ImportSchema,{ok:true}>|null>(null);
  const [garde,setGarde]=useState(false);
  const fichierImport=useRef<HTMLInputElement>(null);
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
  const choisir=(s:SchemaParametrique)=>{
    setSchema(s);setActif(s.noeuds[0]?.id??null);setLien(null);setApercevoir(true);setImporte(null);setAConfirmer(null);setGarde(false);
  };
  const recevoir=(r:Extract<ImportSchema,{ok:true}>)=>{
    // Import reçu : le schéma devient le brouillon, aperçu éteint. Rien n'est compilé en script ni exécuté avant la demande.
    choisir(r.schema);setApercevoir(false);setImporte(r);
  };
  const importer=async(fichier:File|undefined)=>{
    if(!fichier||p.lecture)return;
    const r=await lireFichierSchema(fichier,Object.keys(p.schemas));
    setGarde(false);setAConfirmer(null);
    if(!r.ok)return setImporte(r);
    if(brouillonNonApplique(schema,p.schemas)){setImporte(null);return setAConfirmer(r);}
    recevoir(r);
  };
  const nouveau=(exemple:boolean)=>{
    const s=nouveauSchema(exemple?t("planche.schemas.exemple"):t("planche.schemas.nouveau"),Object.keys(p.schemas));
    choisir(exemple?Exemple(s):s);
  };
  const adj=(n:NoeudSchema)=>{if(schema)setSchema(modifierNoeudSchema(schema,n))};
  const mettreLien=(label:string,value:string,maj:(v:string)=>void)=> <label key={label} className="planche-debit-champ"><span>{label}</span>
    <select value={schema?.noeuds.some(x=>x.id===value)?value:""} onChange={e=>maj(e.target.value)}>
      <option value="">{t("planche.schemas.aucun")}</option>
      {schema?.noeuds.filter(x=>x.id!==actif).map(x=><option key={x.id} value={x.id}>{x.id}</option>)}
    </select>{lien&&lien!==actif&&<button type="button" onClick={()=>{maj(lien);setLien(null)}}>{lien}</button>}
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
    if(compile?.ok&&p.onAppliquer(compile.schema))setApercevoir(false);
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
  return <div className="planche-controle planche-schemas" data-planche-schemas data-planche-schema-apercu={p.pret?"pret":undefined} onKeyDown={couper}>
    <div className="planche-debit-barre">
      <select aria-label={t("planche.schemas.choisir")} value={schema&&p.schemas[schema.id]?schema.id:""} onChange={ev=>{
        const s=p.schemas[ev.target.value]?.schema;if(s)choisir(s);
      }}><option value="">{t("planche.schemas.choisir")}</option>
      {Object.values(p.schemas).map(({schema:s})=><option key={s.id} value={s.id} translate="no">{s.nom}</option>)}</select>
      {!mobile&&!p.lecture&&<button type="button" onClick={()=>nouveau(false)}>{t("planche.schemas.nouveau")}</button>}
      {!p.lecture&&<button type="button" onClick={()=>nouveau(true)} data-planche-schema-exemple>{t("planche.schemas.exemple")}</button>}
      {!p.lecture&&<><button type="button" onClick={()=>fichierImport.current?.click()} data-planche-schema-importer><Pictogramme picto={PICTO_IMPORTER} /> {t("planche.schemas.importer")}</button>
        <input ref={fichierImport} type="file" accept=".json,application/json" hidden aria-label={t("planche.schemas.importer")} onChange={e=>{const f=e.target.files?.[0];e.target.value="";void importer(f)}}/></>}
    </div>
    {aConfirmer&&schema&&<div role="alertdialog" aria-labelledby="planche-schema-import-confirmer" className="planche-debit-reglages" data-planche-schema-import-confirmer>
      <p id="planche-schema-import-confirmer">{t("planche.schemas.import-remplacer",{nom:schema.nom})}</p>
      <div className="planche-debit-barre">
        <button type="button" onClick={()=>{const r=aConfirmer;setAConfirmer(null);recevoir(r);}} data-planche-schema-import-remplacer><Pictogramme picto={PICTO_REMPLACER} /> {t("planche.schemas.import-remplacer.oui")}</button>
        <button type="button" onClick={()=>{setAConfirmer(null);setGarde(true);}} data-planche-schema-import-garder><Pictogramme picto={PICTO_GARDER} /> {t("planche.schemas.import-remplacer.non")}</button>
      </div>
    </div>}
    {garde&&<p role="status" data-planche-schema-import="garde">{t("planche.schemas.import-garde")}</p>}
    {importe&&<p role={importe.ok?"status":"alert"} data-planche-schema-import={importe.ok?"recu":importe.raison}>{messageImportSchema(importe)}</p>}
    {mobile&&<p className="inspecteur-aide">{t("planche.schemas.formation")}</p>}
    {schema&&<>
      {!mobile&&!p.lecture&&champ(t("planche.schemas.nom"),schema.nom,v=>setSchema({...schema,nom:v.slice(0,60)}))}
      {!mobile&&!p.lecture&&<div className="planche-debit-barre">
        <select aria-label={t("planche.schemas.fonction")} value={famille} onChange={e=>setFamille(e.target.value as Famille|FonctionSchema)}>
          {familles.map(f=><option key={f} value={f}>{t(`planche.schemas.noeud.${f}`)}</option>)}
          {FONCTIONS_SCHEMA.map(f=><option key={f} value={f}>planche.{f}</option>)}
        </select><button type="button" onClick={ajouter} disabled={schema.noeuds.length>=MAX_NOEUDS}>{t("planche.schemas.ajouter")}</button>
      </div>}
      <SchemaGraphe noeuds={schema.noeuds} actif={actif} erreur={compile&&!compile.ok?compile.noeud:undefined} onChoisir={id=>{if(!mobile&&!p.lecture&&actif!==id&&actif)setLien(id);else setActif(id)}}/>
      <label className="planche-debit-champ"><span>{t("planche.schemas.objet")}</span><select value={actif??""} onChange={e=>{setActif(e.target.value||null);setLien(null)}}>
        <option value="">{t("planche.schemas.aucun")}</option>{schema.noeuds.map(x=><option key={x.id} value={x.id}>{x.id} : {x.type==="appel"?`planche.${x.fonction}`:libelleNoeudSchema(x)}</option>)}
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
      {!mobile&&!p.lecture&&n&&<>{ports}<button type="button" onClick={()=>{setSchema(retirerNoeudSchema(schema,n.id));setActif(null)}}>{t("planche.schemas.retirer")}</button></>}
      <label><input type="checkbox" checked={apercevoir} onChange={e=>setApercevoir(e.target.checked)}/> {t("planche.schemas.apercu")}</label>
      {p.calcul&&<p role="status">{t("planche.schemas.attente")}</p>}
      {erreurs&&<p role="alert" data-planche-schema-erreur={erreurs}>{t(`planche.schemas.erreur.${erreurs}`)}{compile&&!compile.ok&&compile.noeud?` (${compile.noeud})`:""}</p>}
      {compile?.ok&&<details><summary>{t("planche.schemas.code")}</summary><pre data-planche-schema-code>{compile.code}</pre></details>}
      <div className="planche-debit-barre">
        <button type="button" onClick={exporter} disabled={!compile?.ok} data-planche-schema-exporter><Pictogramme picto={PICTO_EXPORTER} /> {t("planche.schemas.exporter")}</button>
        <button type="button" onClick={()=>setApercevoir(false)} disabled={!apercevoir}>{t("planche.schemas.annuler")}</button>
        <button type="button" onClick={appliquer} disabled={p.lecture||!compile?.ok||p.calcul||!p.pret||!!p.raison} data-planche-schema-appliquer>{t("planche.schemas.appliquer")}</button>
      </div>
    </>}
  </div>;
}
