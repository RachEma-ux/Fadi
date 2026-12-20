import { useEffect,useRef,useState } from "react";
import { preparerEmissionC5, type Jalon, type JeuJalonC5 } from "@parcours/sandbox-planche-model";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { chargerJalon } from "./versions-stockage";
type DepotC5=JeuJalonC5 & {planche:string;jalon:string;empreinte:string;indice:string;sha256:string;manifeste:string};
const motifs:Record<string,string>={
  vue:"Sans vue enregistrée avec le jalon, un jeu qui demande une image ne peut pas être préparé.",
  repere:"La référence altimétrique du jalon manque. Désactivez le géoréférencement pour produire un IFC local.",
  taille:"Cette archive dépasse la limite de 5 Mio. Préparez un jeu plus léger.",
  jeu:"Nommez le jeu et choisissez ses fichiers.",
  jalon:"Le contenu du jalon manque ou ne correspond pas à son empreinte et à son indice.",
  feuilles:"Le jalon ne contient aucune feuille.",
  gabarit:"Un gabarit documentaire du jalon est incomplet.",
  hachures:"Les hachures sont trop denses pour le PDF.",
  ifc:"Le contrôle du fichier IFC a échoué.",
  pdf:"Le contrôle du PDF a échoué.",
  debit:"Aucune ligne de débit dans ce jalon.",
  "noms-en-double":"Deux fichiers portent le même nom.",
  empreinte:"Les empreintes ne correspondent pas. Préparez de nouveau le jeu.",
  archive:"Le contrôle de l'archive a échoué.",
};
type Props={
  planche:string;jalons:readonly Jalon[];options:Omit<JeuJalonC5,"date">;
  telecharger:(blob:Blob,nom:string)=>void;
};
const attente="Non évaluée";
export function EmissionJalonC5({planche,jalons,options,telecharger}:Props){
  const [source,choisir]=useState("");
  const jalon=jalons.find(j=>j.id===source);
  const [pret,preparer]=useState<{cle:string;demande:DepotC5;blob:Blob;nom:string}|null>(null);
  const [erreur,signaler]=useState("");
  const [occupe,bloquer]=useState(false);
  const actif=useRef(true);
  const enCours=useRef(false);
  const cle=JSON.stringify(options);
  const depot=pret&&jalon&&pret.cle===cle&&pret.demande.jalon===source&&pret.demande.empreinte===jalon.empreinte&&pret.demande.indice===jalon.indice?pret:null;
  useEffect(()=>{
    actif.current=true;
    return ()=>{actif.current=false;};
  },[]);
  async function agir(fn:()=>Promise<void>){
    if(enCours.current)return;
    enCours.current=true;bloquer(true);signaler("");
    try{await fn();}
    catch(e){
      const code=e instanceof Error?e.message:"";
      signaler((Object.hasOwn(motifs,code)?motifs[code]:null)??"Résultat indisponible. Vérifiez la connexion et actualisez les pièces.");
    }finally{enCours.current=false;bloquer(false);}
  }
  const construire=async()=>{
    preparer(null);
    if(!jalon)return;
    const jeu={...options,date:new Date().toISOString()};
    const m=await chargerJalon(planche,jalon);
    if(!actif.current)return;
    const r=preparerEmissionC5(jalon,m,jeu);
    if(!r.ok)throw Error(r.motif);
    preparer({cle,nom:r.lot.archive,blob:new Blob([r.lot.octets as BlobPart],{type:"application/zip"}),
      demande:{...jeu,planche,jalon:jalon.id,empreinte:jalon.empreinte,indice:jalon.indice,sha256:r.sha256,manifeste:r.lot.empreinteManifeste}});
  };
  return <section data-emission-jalon onKeyDown={e=>e.stopPropagation()} style={{overflowWrap:"anywhere"}}>
    <h3>Préparer depuis un jalon</h3>
    <label>Jalon du dessin<select data-jalon-source disabled={occupe} value={source} onChange={e=>{
      choisir(e.target.value);preparer(null);signaler("");
    }}>
      <option value="">Choisir un jalon</option>
      {jalons.map(j=><option key={j.id} value={j.id} translate="no">{j.nom} ({j.indice||j.id})</option>)}
    </select></label>
    <p>Le lot reprend le dessin figé à ce jalon. Les modifications ultérieures restent dans le dessin ouvert.</p>
    <dl><dt>Indice du jalon</dt><dd>{jalon?.indice?<span translate="no">{jalon.indice}</span>:"Non évalué"}</dd>
      <dt>Empreinte du contenu</dt><dd>{jalon?<span translate="no">{jalon.empreinte}</span>:attente}</dd></dl>
    <p>Fichiers du jeu</p><p translate="no">{options.sorties.map(s=>s.toUpperCase()).join(", ")}</p>
    {options.sorties.includes("png")&&<div role="status"><strong>Vue nécessaire pour le PNG</strong><p>{motifs.vue}</p></div>}
    <button type="button" data-preparer-jalon disabled={occupe||!jalon||!options.jeu.trim()||!options.sorties.length||options.sorties.includes("png")}
      onClick={()=>void agir(construire)}><IconeSandbox nom="menuEnregistrer"/>Préparer l'archive</button>
    <details><summary>Contrôle du manifeste</summary>
      <p>Chaque fichier doit correspondre à son nom et à son empreinte SHA-256. Une archive de plus de 5 Mio ne peut pas être publiée. Si une pièce manque ou diffère, la préparation du jeu entier s'arrête.</p>
      {depot&&<><p>Empreinte du manifeste</p><p translate="no">{depot.demande.manifeste}</p>
        <p>Empreinte de l'archive</p><p translate="no">{depot.demande.sha256}</p></>}
    </details>
    {!depot?<p>Choisissez un jalon et les formats à inclure. La préparation ne publie aucun fichier.</p>:<>
      <p translate="no">{depot.nom}</p>
      <button type="button" onClick={()=>telecharger(depot.blob,depot.nom)}><IconeSandbox nom="menuExporter"/>Télécharger le jeu préparé</button>
    </>}
    {erreur&&<p role="alert">{erreur}</p>}
  </section>;
}
