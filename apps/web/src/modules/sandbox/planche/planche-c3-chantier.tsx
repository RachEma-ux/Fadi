import { useLayoutEffect, useRef, useState } from "react";
import { estRelevePercements, exporterCobie, instantPhoto, lireNombreSaisi, lirePhotoJpeg, locauxTries, modeleCompte,
  versDessin, rangDuJour, rapprocherPercements, type MetadonneesPhoto, type Modele, type RelevePercements,
  champRecadre, estFichePC6, pointPC6, residusPC6, type FichePC6, type ImagePC6, type PointPC6
} from "@parcours/sandbox-planche-model";
import type { VuePlanche } from "./vue-planche";
import "./planche-c3-site.css";

const absent="Non évalué";
/** Un écart nul ne s'écrit jamais « -0.00 ». */
const ecartPx=(v:number)=>v.toFixed(2).replace(/^-(?=0\.00$)/,"");
function enregistrer(nom:string,blob:Blob) {
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download=nom;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function Fichier<T>({titre,accept=".json",lire,poser,liberer}:{liberer?:(v:T)=>void;titre:string;accept?:string;lire:(f:File)=>Promise<T>;poser:(v:T|null)=>void}) {
  const [erreur,setErreur]=useState(false);
  const version=useRef(0);
  useLayoutEffect(()=>()=>{version.current++;},[]);
  return <label>{titre}<input type="file" accept={accept} onChange={async e=>{
    const f=e.target.files?.[0];
    if (!f) return;
    const id=++version.current;
    e.target.value="";
    poser(null);
    setErreur(false);
    try {
      const resultat=await lire(f);
      if (version.current===id) poser(resultat);
      else liberer?.(resultat);
    } catch {
      if (version.current===id) setErreur(true);
    }
  }}/>{erreur && <strong role="alert">Fichier illisible ou incompatible</strong>}</label>;
}

async function releve(f:File) {
  const r:unknown=JSON.parse(await f.text());
  if (!estRelevePercements(r)) throw Error();
  return r;
}
const motifs={"sans-identifiant":"Identifiant absent",ambigu:"Identifiant en double","sans-accord":"Sans accord",
  "non-recu":"Non reçu",repere:"Repères ou unités incompatibles",source:"Source absente"};
const etats={"non-evalue":absent,satisfait:"Dans la tolérance",ecart:"Hors tolérance"};

function Percements() {
  const [accord,a]=useState<RelevePercements|null>(null);
  const [recu,b]=useState<RelevePercements|null>(null);
  const [seuil,s]=useState("");
  const [source,t]=useState("");
  const [visible,voir]=useState(false);
  const bilan=visible && accord && recu ? rapprocherPercements(accord,recu,{valeur:lireNombreSaisi(seuil),source,unite:accord.unite}):null;
  return <section onChangeCapture={()=>voir(false)}><h4>Réservations et percements</h4>
    <Fichier titre="Réservations accordées" lire={releve} poser={a}/>
    <Fichier titre="Percements reçus" lire={releve} poser={b}/>
    <details><summary>Format des relevés JSON</summary>
      <p>repere (local, cadastral, geographic), reference, unite, source, lignes</p>
      <p>Chaque ligne contient ouvrage et cotes (noms associés à un nombre ou à null).</p>
    </details>
    <div>Repère commun et unité</div>
    {[accord,recu].map((r,i)=><p key={i}>{r?[r.repere,r.reference,r.unite,r.source].map(x=>x||absent).join(" / "):absent}</p>)}
    <label>Tolérance<input inputMode="decimal" value={seuil} onChange={e=>s(e.target.value)}/></label>
    <label>Source de la tolérance<input value={source} onChange={e=>t(e.target.value)}/></label>
    <button type="button" disabled={!accord||!recu} onClick={()=>voir(true)}>Comparer les percements</button>
    <div>Écarts<span>{bilan?.lignes.length || absent}</span></div>
    {bilan && <article role="status">
      {bilan.seuil===null && <p>Tolérance non évaluée</p>}
      {bilan.lignes.map(l=><article key={l.ouvrage}><strong>{l.ouvrage||absent}</strong>
        <p>{l.motif?motifs[l.motif]:etats[l.etat]}</p>
        {l.details.map(d=><p key={d.cote}>{d.cote||absent} / {d.ecart===null?absent:d.ecart+" "+accord?.unite} / {etats[d.etat]}</p>)}
      </article>)}
    </article>}
  </section>;
}

interface Vue { vue:()=>VuePlanche|null; emplacement:Parameters<typeof versDessin>[0]|null }
type Prise={meta:MetadonneesPhoto;largeur:number;hauteur:number};
async function lirePrise(f:File) {
  const meta=lirePhotoJpeg(new Uint8Array(await f.arrayBuffer()));
  if (!meta) return null;
  const bitmap=await createImageBitmap(f);
  const {width:largeur,height:hauteur}=bitmap;
  bitmap.close();
  return {meta,largeur,hauteur};
}

function Photo({vue,emplacement}:Vue) {
  const nord=emplacement?.nord??null;
  const [prise,poser]=useState<Prise|null>(null);
  const [note,dire]=useState("");
  const m=prise?.meta,p=m?.position,instant=m && instantPhoto(m);
  const local=p && emplacement && /^WGS[ -]?84$/i.test(p.datum??"") ? versDessin(emplacement,p.longitude,p.latitude):null;
  const direction=m?.azimutVrai;
  const azimut=direction!=null && nord!==null ? (direction+nord)*Math.PI/180:null;
  function reprendre() {
    const v=vue();
    if (!v || !prise || !m) return;
    const c=v.etatCamera();
    // Translation horizontale seulement. L'altitude de la vue n'est pas une altitude GPS.
    const position=local ? {...local,z:c.position.z}:c.position;
    const cible={x:c.cible.x+position.x-c.position.x,y:c.cible.y+position.y-c.position.y,z:c.cible.z};
    const distance=Math.hypot(cible.x-position.x,cible.y-position.y);
    const cadre=v.cadreImage(prise.largeur,prise.hauteur);
    // Équivalent diagonal 24 x 36 mm ramené au champ vertical du cadre rendu.
    const f=m.focaleEquivalente35mm;
    const angle=f?Math.atan(Math.hypot(24,36)*(cadre.h+2*cadre.y)/(2*f*Math.hypot(cadre.l,cadre.h)))*360/Math.PI:null;
    const champ=angle!==null && angle>=1 && angle<=120 ? angle:null;
    const orienter=azimut!==null && distance>0;
    if (local || champ!==null || orienter) v.appliquerScene({...c,position,projection:"perspective",champDeVision:champ??c.champDeVision,
      cible:orienter?{x:position.x+Math.sin(azimut)*distance,y:position.y+Math.cos(azimut)*distance,z:cible.z}:cible});
    if (instant?.soleil && p && nord!==null) {
      const d=new Date(Date.parse(instant.utc)+instant.decalageMinutes*60000);
      const annee=d.getUTCFullYear();
      v.majOptions({annee,jour:rangDuJour(annee,d.getUTCMonth()+1,d.getUTCDate()),
        heure:d.getUTCHours()+d.getUTCMinutes()/60+d.getUTCSeconds()/3600,
        latitude:p.latitude,longitude:p.longitude,nord,decalage:instant.decalageMinutes,heureLegaleIndisponible:false,ombres:true});
    }
    dire([local?"Position locale (m)":"",orienter?"Direction de prise de vue":"",champ?"Focale équivalente":"",instant?.soleil && nord!==null?"Instant solaire":""].filter(Boolean).join(" / ")||absent);
  }
  return <section><h4>Caméra et soleil</h4>
    <Fichier titre="Photographie" accept="image/jpeg" lire={lirePrise} poser={v=>{poser(v);dire("");}}/>
    <div>Position géographique<span>{p?[p.repere,p.latitude,p.longitude,p.datum??absent].join(" / "):absent}</span></div>
    <div>Position locale (m)<span>{local?[local.x,local.y].join(" / "):absent}</span></div>
    <div>Direction de prise de vue<span>{direction==null?absent:direction+" deg"}</span></div>
    <div>Focale équivalente<span>{m?.focaleEquivalente35mm?m.focaleEquivalente35mm+" mm":absent}</span></div>
    <div>Instant solaire<span>{instant?.soleil?instant.utc+" / "+instant.soleil.heureSolaire.toFixed(3)+" h":absent}</span></div>
    <p>Les métadonnées sont lues sur cet appareil. Sans décalage horaire explicite, l’instant reste non évalué.</p>
    <p>Seules les coordonnées WGS 84 déclarées sont converties en local. Altitude et inclinaison de la vue conservées. Nord déclaré requis pour la direction et les ombres.</p>
    <button type="button" disabled={!local && !m?.focaleEquivalente35mm && azimut===null && !(instant?.soleil && nord!==null)} onClick={reprendre}>Reprendre les réglages disponibles</button>
    <p role="status">{note}</p>
  </section>;
}

async function lireFond(f:File) {
  const digest=await crypto.subtle.digest("SHA-256",await f.arrayBuffer());
  const sha256=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  const bitmap=await createImageBitmap(f);
  const image:ImagePC6={nom:f.name,sha256,largeur:bitmap.width,hauteur:bitmap.height};
  return {bitmap,image};
}
function coordonnees(texte:string,n:number) {
  const valeurs=texte.trim().split(/[ ,;]+/).map(lireNombreSaisi);
  return valeurs.length===n && valeurs.every((v):v is number=>v!==null)?valeurs:null;
}

function Insertion({vue}:Pick<Vue,"vue">) {
  const [fond,poser]=useState<Awaited<ReturnType<typeof lireFond>>|null>(null);
  useLayoutEffect(()=>()=>fond?.bitmap.close(),[fond]);
  const [dessin,saisir]=useState("");
  const [photo,viser]=useState("");
  const [points,lister]=useState<PointPC6[]>([]);
  const [resultat,afficher]=useState<{fiche:FichePC6;residus:ReturnType<typeof residusPC6>}|null>(null);
  const [erreur,signaler]=useState(false);
  const [occupe,attendre]=useState(false);
  const toile=useRef<HTMLCanvasElement>(null);
  const xyz=coordonnees(dessin,3),xy=coordonnees(photo,2);
  const point=xyz && xy ? {local:{x:xyz[0]!,y:xyz[1]!,z:xyz[2]!},photo:{x:xy[0]!,y:xy[1]!}}:null;
  const image=fond?.image;
  async function rendre(liste:PointPC6[],reprise?:FichePC6) {
    const v=vue(),canvas=toile.current;
    if (!v || !fond || !canvas) return;
    afficher(null);
    signaler(false);
    attendre(true);
    try {
      const {image,bitmap}=fond;
      const {largeur,hauteur}=image;
      const cadre=v.cadreImage(largeur,hauteur);
      const rapport=cadre.h/(cadre.h+2*cadre.y);
      if (!(rapport>0)) throw Error();
      if (reprise) {
        const champDeVision=champRecadre(reprise.camera.champImage,1/rapport);
        if (!(champDeVision>=1 && champDeVision<=120)) throw Error();
        v.appliquerScene({...reprise.camera,champDeVision});
      }
      const c=v.etatCamera();
      if (c.projection!=="perspective") throw Error();
      const fiche:FichePC6={format:"PC6-1",image,repere:"local",unite:"m",points:liste,
        camera:{projection:"perspective",position:c.position,cible:c.cible,champImage:champRecadre(c.champDeVision,rapport),
          ...(c.verticales?{verticales:c.verticales}:{})}};
      const residus=residusPC6(fiche,cadre,p=>v.versEcran(p));
      const rendu=await v.captureDefinition(largeur,hauteur,true);
      if(toile.current!==canvas)return;
      if (!rendu) throw Error();
      const calque=await createImageBitmap(rendu);
      if(toile.current!==canvas){calque.close();return;}
      canvas.width=largeur;
      canvas.height=hauteur;
      const ctx=canvas.getContext("2d");
      if (!ctx) throw Error();
      ctx.drawImage(bitmap,0,0);
      ctx.drawImage(calque,0,0);
      calque.close();
      lister(liste);
      afficher({fiche,residus});
    } catch { signaler(true); }
    finally { attendre(false); }
  }
  return <section><h4>Insertion paysagère</h4>
    <fieldset disabled={occupe} style={{minWidth:0,border:0,padding:0}}>
      <Fichier titre="Image de fond" accept="image/*" lire={lireFond} liberer={f=>f.bitmap.close()} poser={f=>{
        poser(f);lister([]);afficher(null);signaler(false);
      }}/>
      <label>Point de calage du dessin en local (m)<input placeholder="X, Y, Z" value={dessin} onChange={e=>saisir(e.target.value)}/></label>
      <label>Point sur la photo (px)<input placeholder="X, Y" value={photo} onChange={e=>viser(e.target.value)}/></label>
      <button type="button" disabled={!point || !image || !pointPC6(point,image)} onClick={()=>{
        if (point) void rendre([...points,point]);
      }}>Ajouter le point</button>
      <button type="button" disabled={!points.length} onClick={()=>void rendre(points)}>Recalculer depuis la vue</button>
      <div>Résidus par point</div>
      <ol>{resultat?.residus.map((r,i)=><li key={i}>{r?r.distance.toFixed(2)+" px (X "+ecartPx(r.dx)+", Y "+ecartPx(r.dy)+")":absent}</li>)??absent}</ol>
      <canvas hidden={!resultat} style={{width:"100%"}} ref={toile}/>
      {erreur && <p role="alert">Capture impossible. Vérifier la perspective, le champ et la taille de l’image.</p>}
      <button type="button" disabled={!resultat} onClick={()=>toile.current?.toBlob(b=>b && enregistrer("PC6.png",b))}>Exporter l’insertion PNG</button>
      <button type="button" disabled={!resultat} onClick={()=>resultat && enregistrer("PC6.json",new Blob([JSON.stringify(resultat,null,2)],{type:"application/json"}))}>Exporter la fiche PC6</button>
      {image && <Fichier key={image.sha256} titre="Rejouer une fiche" lire={async f=>{
        const x=JSON.parse(await f.text());
        if (!estFichePC6(x?.fiche,image)) throw Error();
        return x.fiche;
      }} poser={f=>{if(f) void rendre(f.points,f);else afficher(null);}}/>}
    </fieldset>
  </section>;
}

export function ChantierC3(p:Vue) {
  const [onglet,ouvrir]=useState(0);
  return <div className="planche-c3 c3-chantier">
    <nav>{["Chantier","Photo","PC6"].map((titre,i)=><button type="button" key={titre} aria-pressed={i===onglet} onClick={()=>ouvrir(i)}>{titre}</button>)}</nav>
    <div hidden={onglet!==0}><Percements/></div>
    <div hidden={onglet!==1}><Photo {...p}/></div>
    <div hidden={onglet!==2}><Insertion vue={p.vue}/></div>
  </div>;
}

export function EchangesC3({modele,exporter}:{modele:Modele;exporter:(()=>void)|null}) {
  const compte=modeleCompte(modele), locaux=locauxTries(compte);
  return <div className="planche-c3 c3-echanges"><section><h4>Locaux et programme</h4>
    <div>Locaux de la maquette<span>{locaux.length}</span></div>
    <button type="button" disabled={!locaux.length || !exporter} onClick={()=>exporter?.()}>Exporter les locaux IfcSpace</button>
    <button type="button" disabled={!locaux.length && !Object.keys(compte.racine.occurrences).length}
      onClick={()=>enregistrer("COBie.xml",new Blob([exporterCobie(modele)],{type:"application/xml"}))}>Exporter les espaces COBie</button>
    <div>Programme de surfaces</div>
    <p>Non évalué, contrat K2 en cours d’intégration</p>
  </section></div>;
}
