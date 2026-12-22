import {BCF_PROVENANCE,GUID_BCF,GUID_IFC_BCF,bcfProvenances,bcfProvenanceDe,bcfEcrireProvenances,
  bcfLireVue,bcfEcrireVue,guidStable} from "@parcours/atelier-model";
import {deplierZip,ecrireZip,lireZip,type SujetBcfC5} from "@parcours/sandbox-planche-model";
import type {AdresseBcf,EchangeBcf} from "../modules/sandbox/planche-c3-c5-bcf-hote";

const limite=4*1024*1024;
/** Un texte reçu est écrit dans le dessin : au-delà, le fichier est refusé plutôt que coupé. */
const texteMax=10_000,commentairesMax=500;
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
function exiger(ok:unknown):asserts ok {if(!ok)throw Error("BCF");}
function xml(s:string,nom:string){
  exiger(!/<!|<\?(?!xml\s)/i.test(s));
  const document=new DOMParser().parseFromString(s,"application/xml");
  exiger(document.documentElement.nodeName===nom&&!document.querySelector("parsererror"));
  return document.documentElement;
}
function unique(e:Element,nom:string){
  const enfants=e.getElementsByTagName(nom);
  exiger(enfants.length===1&&enfants[0]!.parentElement===e);
  return enfants[0]!;
}
function texte(e:Element,nom:string){
  const n=unique(e,nom);
  exiger(!n.childElementCount&&n.textContent?.trim()&&n.textContent.length<=texteMax);
  return n.textContent;
}
function identite(e:Element){
  const g=e.getAttribute("Guid");
  exiger(g&&GUID_BCF.test(g));
  return g.toLowerCase();
}
function date(s:string){
  exiger(/^\d{4}-\d\d-\d\dT/.test(s)&&Number.isFinite(Date.parse(s)));
  return s;
}

// Limiter les entrées avant de décompresser, y compris les tailles cumulées.
async function ouvrir(f:Blob){
  exiger(f.size>=22&&f.size<=limite);
  const brut=new Uint8Array(await f.arrayBuffer()),v=new DataView(brut.buffer);
  const fin=f.size-22;
  exiger(v.getUint32(fin,true)===0x06054b50&&v.getUint16(fin+10,true)===5);
  let pos=v.getUint32(fin+16,true),total=0;
  const noms=new Set<string>();
  for(let i=0;i<5;i++){
    exiger(pos+46<=fin&&v.getUint32(pos,true)===0x02014b50);
    const n=v.getUint16(pos+28,true),local=v.getUint32(pos+42,true);
    const nom=dec.decode(brut.subarray(pos+46,pos+46+n));
    exiger(nom&&!noms.has(nom)&&!nom.includes("..")&&!nom.includes("\\")&&!nom.startsWith("/"));
    noms.add(nom);
    exiger(local+30+n<=pos&&v.getUint32(local,true)===0x04034b50&&
      v.getUint16(local+26,true)===n&&dec.decode(brut.subarray(local+30,local+30+n))===nom&&
      (v.getUint16(pos+8,true)&1)===0&&v.getUint16(pos+10,true)===v.getUint16(local+8,true));
    total+=v.getUint32(pos+24,true);
    exiger(total<=limite);
    pos+=46+n+v.getUint16(pos+30,true)+v.getUint16(pos+32,true);
  }
  exiger(pos===fin);
  const zip=await deplierZip(brut);
  const fichiers=zip&&lireZip(zip);
  exiger(fichiers?.length===5);
  return new Map(fichiers.map(x=>[x.nom,dec.decode(x.donnees)]));
}
function lire(a:AdresseBcf,f:Map<string,string>):SujetBcfC5{
  const contenu=(nom:string)=>{const t=f.get(nom);exiger(t);return t;};
  exiger(xml(contenu("bcf.version"),"Version").getAttribute("VersionId")==="2.1");
  const projet=unique(xml(contenu("project.bcfp"),"ProjectExtension"),"Project");
  exiger(projet.getAttribute("ProjectId")===guidStable("projet|"+a.projet));
  const provenance=contenu(BCF_PROVENANCE);
  exiger(JSON.parse(provenance)?.liens?.length===1);
  const liens=bcfProvenances(provenance);
  const chemin=[...f.keys()].find(k=>k.endsWith("/markup.bcf"));
  exiger(chemin);
  const markup=contenu(chemin);
  const m=xml(markup,"Markup"),topic=unique(m,"Topic"),sujet=identite(topic);
  exiger(chemin===sujet+"/markup.bcf");
  const point=unique(m,"Viewpoints"),vue=identite(point);
  const lien=bcfProvenanceDe(liens,sujet,vue);
  exiger(lien?.source.flux==="planche"&&lien.source.projet===a.projet&&lien.source.planche===a.planche&&
    lien.source.revision===a.revision&&lien.cible);
  const nom=texte(point,"Viewpoint");
  const v=xml(contenu(sujet+"/"+nom),"VisualizationInfo");
  exiger(identite(v)===vue);
  const camera=unique(v,"PerspectiveCamera");
  for(const balise of ["CameraViewPoint","CameraDirection","CameraUpVector"]){
    const vecteur=unique(camera,balise);
    for(const k of ["X","Y","Z"])exiger(Number.isFinite(Number(texte(vecteur,k))));
  }
  texte(camera,"FieldOfView");
  const selection=unique(unique(v,"Components"),"Selection");
  exiger(selection.children.length>0&&[...selection.children].every(c=>c.tagName==="Component"));
  exiger([...v.children].every(e=>["Components","PerspectiveCamera"].includes(e.nodeName)));
  const lu=bcfLireVue(markup,k=>f.get(sujet+"/"+k));
  exiger(lu&&lu.camera.type==="perspective"&&lu.guid===vue&&lu.composants.length===selection.children.length);
  exiger([...selection.children].every((x,i)=>x.getAttribute("IfcGuid")===lu.composants[i]));
  const d=lu.camera.direction,p=lu.camera.position,t=lien.cible;
  const produit=d.x*(t.x-p.x)+d.y*(t.y-p.y)+d.z*(t.z-p.z);
  exiger(produit>0&&produit>=Math.hypot(d.x,d.y,d.z)*Math.hypot(t.x-p.x,t.y-p.y,t.z-p.z)*(1-1e-8));
  const recus=[...m.children].filter(c=>c.nodeName==="Comment");
  exiger(recus.length<=commentairesMax);
  const commentaires=recus.map(c=>{
    exiger(identite(unique(c,"Viewpoint"))===vue);
    return {texte:texte(c,"Comment"),auteur:texte(c,"Author"),date:date(texte(c,"Date"))};
  });
  return {sujet,titre:texte(topic,"Title"),auteur:texte(topic,"CreationAuthor"),date:date(texte(topic,"CreationDate")),
    revision:a.revision,vue,composants:lu.composants,camera:lu.camera,cible:t,commentaires};
}
const echapper=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function exporter(a:AdresseBcf,s:SujetBcfC5){
  exiger(s.revision===a.revision&&GUID_BCF.test(s.sujet)&&GUID_BCF.test(s.vue)&&s.composants.every(g=>GUID_IFC_BCF.test(g)));
  const fichiers=new Map<string,string>();
  const ajouter=(k:string,corps:string)=>fichiers.set(k,'<?xml version="1.0" encoding="UTF-8"?>\n'+corps);
  ajouter("bcf.version",'<Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>');
  ajouter("project.bcfp",`<ProjectExtension><Project ProjectId="${guidStable("projet|"+a.projet)}"><Name>${echapper(a.projet)}</Name></Project><ExtensionSchema/></ProjectExtension>`);
  const commentaires=s.commentaires.map((c,i)=>`<Comment Guid="${guidStable(s.sujet+"|"+i)}"><Date>${echapper(date(c.date))}</Date><Author>${echapper(c.auteur)}</Author><Comment>${echapper(c.texte)}</Comment><Viewpoint Guid="${s.vue}"/></Comment>`).join("");
  ajouter(s.sujet+"/markup.bcf",`<Markup><Topic Guid="${s.sujet}" TopicType="Information" TopicStatus="Open"><Title>${echapper(s.titre)}</Title><CreationDate>${echapper(date(s.date))}</CreationDate><CreationAuthor>${echapper(s.auteur)}</CreationAuthor></Topic>${commentaires}<Viewpoints Guid="${s.vue}"><Viewpoint>viewpoint.bcfv</Viewpoint></Viewpoints></Markup>`);
  ajouter(s.sujet+"/viewpoint.bcfv",bcfEcrireVue({guid:s.vue,camera:s.camera,composants:s.composants}));
  fichiers.set(BCF_PROVENANCE,bcfEcrireProvenances([{sujet:s.sujet,vue:s.vue,source:{flux:"planche",...a},cible:s.cible}]));
  exiger(lire(a,fichiers).composants.length===s.composants.length);
  const zip=ecrireZip([...fichiers].map(([nom,x])=>({nom,donnees:enc.encode(x)})),new Date(s.date));
  exiger(zip.length<=limite);
  return new Blob([new Uint8Array(zip)],{type:"application/zip"});
}
export const echangeBcf:EchangeBcf={exporter,async lire(a,f){return lire(a,await ouvrir(f));}};
