import {useEffect,useRef,useState} from "react";
import {entreeCommande} from "@parcours/sandbox-planche-model";
import {IconeSandbox,Pictogramme} from "../pictogrammes/Pictogramme";
import {ApiSessionsDessin,type ProjetDessin} from "./session-dessin";
import {apiEmissionC5,type PieceC5} from "./planche-c3-c5-emission-client";
import {t} from "../messages";
import {dateHeure} from "./date-heure";
import {ReferencesTechniques,distinguer} from "./references-techniques";
import {SectionPliable} from "./section-pliable";
import {motifSansPublication,Signature} from "./signatures-emission";
import "./planche-c3-consultation.css";
import {diffusion,type DestinataireC5,type SuiviC5} from "./planche-c3-c5-diffusion-client";

type Telecharger=(blob:Blob,nom:string)=>void;
const erreur="Accès indisponible. Rechargez les droits et vérifiez l’émission.";
/** Nom de chaque compte, sans son identifiant : deux homonymes reçoivent un rang, le détail plié donne l’identifiant. */
function nommerComptes(comptes:readonly DestinataireC5[]){
  const noms=distinguer(comptes.map(x=>x.nom??t("planche.c5.destinataire.sans-nom")));
  const parId=new Map(comptes.map((x,i)=>[x.id,noms[i]!]));
  return (id:string)=>parId.get(id)??t("planche.c5.destinataire.absent");
}

export function DiffusionC5({telecharger,demande}:{telecharger:Telecharger;demande:number}){
  const panneau=useRef<HTMLDivElement>(null);
  const [projets,lister]=useState<readonly ProjetDessin[]>([]);
  const [projet,ouvrir]=useState("");
  const [pieces,charger]=useState<PieceC5[]>([]);
  const [id,choisir]=useState("");
  const [echec,signaler]=useState(false);
  const piece=pieces.find(p=>p.id===id);
  useEffect(()=>{
    if(!demande||!panneau.current)return;
    // La section s’ouvre au rendu suivant ; un champ plié ne prend pas le focus.
    const image=requestAnimationFrame(()=>panneau.current?.querySelector("select")?.focus());
    return ()=>cancelAnimationFrame(image);
  },[demande]);
  useEffect(()=>{
    let actif=true;
    if(projet){
      void apiEmissionC5.liste(projet).then(r=>{if(actif)charger(r.pieces);}).catch(()=>{if(actif)signaler(true);});
    }else{
      void new ApiSessionsDessin().projets().then(r=>{
        if(!actif)return;
        if(r.genre==="ok")lister(r.valeur);else signaler(true);
      }).catch(()=>{if(actif)signaler(true);});
    }
    return ()=>{actif=false;};
  },[projet]);
  const noms=distinguer(pieces.map(p=>[p.nom,p.indice].filter(Boolean).join(" · ")));
  return <div ref={panneau} data-c5-diffusion className="c3-dossier"><SectionPliable nom="diffuser-paquet" resultat={demande||undefined}
    titre={<span data-planche-commande="diffuser-paquet"><Pictogramme picto={entreeCommande("diffuser-paquet").pictogramme}/><span>Diffuser un paquet</span></span>}
    resume={piece?<span translate="no">{noms[pieces.indexOf(piece)]}</span>:"Aucune émission sélectionnée"}>
    <label>Projet<select value={projet} onChange={e=>{ouvrir(e.target.value);charger([]);choisir("");signaler(false);}}>
      <option value="">Choisir un projet</option>
      {projets.map(p=><option key={p.id} value={p.id} translate="no">{p.nom}</option>)}
    </select></label>
    <label>Émission figée<select value={id} disabled={!pieces.length} onChange={e=>choisir(e.target.value)}>
      <option value="">Aucune émission sélectionnée</option>
      {pieces.map((p,i)=><option key={p.id} value={p.id} translate="no">{noms[i]}</option>)}
    </select></label>
    {echec&&<p role="alert">{erreur}</p>}
    {piece?<Gestion key={projet+"/"+piece.id} projet={projet} p={piece} telecharger={telecharger}/>:
      <><label>Destinataires nommés<select disabled><option>Choisir une émission au préalable</option></select></label>
        <p>Diffusion indisponible. La publication et les droits des destinataires restent à vérifier.</p>
        <button disabled>Vérifier les accès</button><button disabled>Diffuser ce paquet</button></>}
  </SectionPliable></div>;
}

function Gestion({projet,p,telecharger}:{projet:string;p:PieceC5;telecharger:Telecharger}){
  const [suivi,mettre]=useState<SuiviC5|null>(null);
  const [ids,selectionner]=useState<string[]>([]);
  const [apercu,montrer]=useState<DestinataireC5[]>([]);
  const [occupe,bloquer]=useState(false);
  const [echec,signaler]=useState(false);
  const actif=useRef(false),verrou=useRef(false);
  async function relire(){
    const r=await diffusion.suivi(projet,p);
    if(actif.current){mettre(r);selectionner([]);montrer([]);}
  }
  async function agir(fn:()=>Promise<void>){
    if(verrou.current)return;
    verrou.current=true;bloquer(true);signaler(false);
    try{await fn();}
    catch{if(actif.current){mettre(null);montrer([]);selectionner([]);signaler(true);}}
    finally{verrou.current=false;if(actif.current)bloquer(false);}
  }
  useEffect(()=>{
    actif.current=true;
    void agir(relire);
    return ()=>{actif.current=false;};
  },[]);
  const permis=suivi?.gerer&&suivi.publicationValide;
  const nommer=nommerComptes(suivi?.comptes??[]);
  const decisions=suivi?.decisions??p.decisions;
  const manque=motifSansPublication(decisions,suivi?.valides??p.valides);
  const verification=decisions.find(d=>d.etape==="verifier"&&d.accord);
  return <>
    {echec&&<p role="alert">{erreur}</p>}
    <button disabled={occupe} onClick={()=>void agir(relire)}>Actualiser les accès</button>
    {verification&&<p data-c5-verification><span>{t("planche.c5.verifie")}</span> · <Signature d={verification}/></p>}
    {!suivi?.publicationValide&&<div role="status"><p>Publication non vérifiée. Diffusion bloquée.</p>
      {suivi&&manque&&<p data-c5-manque>{t(manque)}</p>}</div>}
    {suivi&&!suivi.gerer&&<p>Droits de diffusion indisponibles.</p>}
    <label>Destinataires nommés<select multiple disabled={!permis||occupe} value={ids} onChange={e=>{
      selectionner(Array.from(e.currentTarget.selectedOptions,o=>o.value));montrer([]);
    }}>
      {suivi?.comptes.map(x=><option key={x.id} value={x.id} translate="no"
        disabled={suivi.acces.some(a=>a.destinataire===x.id&&!a.revoque)}>{nommer(x.id)}</option>)}
    </select></label>
    <button disabled={!permis||!ids.length||occupe} onClick={()=>void agir(async()=>{
      const r=await diffusion.verifier(projet,p,ids);if(actif.current)montrer(r);
    })}>Vérifier les accès</button>
    {apercu.length>0&&<><p>Lecture et téléchargement autorisés pour cette émission</p>
      {apercu.map(x=><p key={x.id} translate="no">{nommer(x.id)}</p>)}</>}
    <button disabled={!permis||!apercu.length||occupe} onClick={()=>void agir(async()=>{
      await diffusion.agir(projet,p,{action:"diffuser",comptes:ids});await relire();
    })}>Diffuser ce paquet</button>
    <h4>Suivi par destinataire</h4>
    {suivi&&!suivi.acces.length&&<p>Aucun accès accordé.</p>}
    {suivi?.acces.map(a=><article key={a.id}>
      <strong translate="no">{a.mien?t("planche.c5.destinataire.moi"):nommer(a.destinataire)}</strong>
      {a.revoque&&<p className="c5-revoque"><IconeSandbox nom="verrou"/><span>{t("planche.c5.revoque")}</span> <time dateTime={a.revoque}>{dateHeure(a.revoque)}</time></p>}
      <p>Accès accordé le <time dateTime={a.date}>{dateHeure(a.date)}</time></p>
      <p data-c5-telechargements={a.lectures}>{a.lectures===0?t("planche.c5.telechargements.aucun"):
        a.lectures===1?t("planche.c5.telechargements.un"):t("planche.c5.telechargements.plusieurs",{n:String(a.lectures)})}</p>
      {a.dernier&&<p>Dernière demande · <time dateTime={a.dernier}>{dateHeure(a.dernier)}</time></p>}
      {!a.revoque&&<>
        {a.mien&&<button disabled={occupe||!suivi.publicationValide} onClick={()=>void agir(async()=>{
          const blob=await diffusion.lire(projet,p,a.id);
          if(actif.current){telecharger(blob,p.nom);await relire();}
        })}>Télécharger le paquet</button>}
        {suivi.gerer&&<button disabled={occupe} onClick={()=>void agir(async()=>{
          await diffusion.agir(projet,p,{action:"revoquer",acces:a.id});await relire();
        })}>Révoquer cet accès</button>}
      </>}
    </article>)}
    <p>Révoquer ferme ce paquet à la personne. Ce qu’elle a déjà téléchargé ne se reprend pas. Un membre qui a le droit d’export garde la Planche elle-même.</p>
    <ReferencesTechniques lignes={[["SHA-256",p.sha256],[t("planche.c5.emission"),p.id],...[...new Set([...(suivi?.comptes??[]).map(x=>x.id),...(suivi?.acces??[]).map(a=>a.destinataire)])].map(id=>[nommer(id),id] as const)]}/>
  </>;
}
