import {useContext,useEffect,useMemo,useRef,useState} from "react";
import {bcfSansPositionC5,designerObjets,entreeCommande,produitsBcfC5,recevoirBcfC5,remarquesBcfC5,revisionBcfC5,sujetsBcfC5,
  type Modele,type SujetBcfC5} from "@parcours/sandbox-planche-model";
import {BcfC5} from "../planche-c3-c5-bcf-hote";
import {Pictogramme} from "../pictogrammes/Pictogramme";
import {dateHeure} from "./date-heure";
import {libelleObjet} from "./libelle-objet";
import {t} from "../messages";
import {ReferencesTechniques,distinguer} from "./references-techniques";
import {SectionPliable} from "./section-pliable";
import "./planche-c3-consultation.css";
import {ApiSessionsDessin,type ProjetDessin} from "./session-dessin";

const position="Un texte ou la vue porte une position. Le fichier n’a pas été créé.";
const refus="Archive, vue ou provenance BCF non vérifiable.";
const motifs={
  revision:"La révision a changé.",objets:"Objets IFC absents ou ambigus.",invalide:refus,
  conflit:"Ce sujet existe avec un contenu différent.",identique:"Ce sujet est déjà présent.",
  pret:"Aperçu prêt. Aucune modification appliquée.",
};
export function RemarquesBcfC5({modele,planche,demande,telecharger,appliquer}:{
  modele:Modele;planche:string;demande:number;telecharger:(blob:Blob,nom:string)=>void;
  appliquer:(s:SujetBcfC5)=>boolean;
}){
  const hote=useContext(BcfC5);
  const panneau=useRef<HTMLDivElement>(null),fichier=useRef<HTMLInputElement>(null);
  const [ouvert,ouvrir]=useState(false);
  const [projets,lister]=useState<readonly ProjetDessin[]>([]);
  const [projet,choisir]=useState(""),[cle,designer]=useState("");
  const [auteur,signer]=useState(""),[commentaire,commenter]=useState("");
  const [objets,cibler]=useState<string[]>([]);
  const [apercu,montrer]=useState<SujetBcfC5|null>(null);
  const [message,signaler]=useState("");
  const sequence=useRef(0);
  const donnees=useMemo(()=>ouvert?{revision:revisionBcfC5(modele),remarques:remarquesBcfC5(modele),
    produits:produitsBcfC5(modele),sujets:sujetsBcfC5(modele)}:null,[modele,ouvert]);
  const r=donnees?.remarques.find(x=>x.cle===cle);
  const adresse=projet&&planche&&donnees?.revision?{projet,planche,revision:donnees.revision}:null;
  useEffect(()=>{
    if(!demande||!panneau.current)return;
    const image=requestAnimationFrame(()=>panneau.current?.querySelector("select")?.focus());
    return ()=>cancelAnimationFrame(image);
  },[demande]);
  useEffect(()=>{
    if(!ouvert)return;
    let actif=true;
    void new ApiSessionsDessin().projets().then(x=>{if(actif&&x.genre==="ok")lister(x.valeur);}).catch(()=>{if(actif)signaler(refus);});
    return ()=>{actif=false;};
  },[ouvert]);
  useEffect(()=>{
    montrer(null);signaler("");cibler([]);commenter("");designer("");
    return ()=>{sequence.current++;};
  },[modele,projet,ouvert]);
  const pret=!!hote&&!!adresse&&!!r?.vue&&!!auteur.trim()&&!!objets.length&&objets.every(g=>donnees?.produits.has(g));
  async function exporter(){
    if(!pret||!hote||!adresse||!r?.vue)return;
    const n=++sequence.current;
    try{
      const codec=await hote();
      if(n!==sequence.current)return;
      const date=new Date().toISOString();
      const s={sujet:crypto.randomUUID(),vue:crypto.randomUUID(),titre:r.texte,auteur:auteur.trim(),date,
        revision:adresse.revision,composants:objets,...r.vue,
        commentaires:commentaire.trim()?[{texte:commentaire.trim(),auteur:auteur.trim(),date}]:[]};
      if(!bcfSansPositionC5(s))return signaler(position);
      const zip=codec.exporter(adresse,s);
      const lu=await codec.lire(adresse,zip);
      if(recevoirBcfC5(modele,lu).etat!=="pret")throw Error();
      if(n===sequence.current){signaler("");telecharger(zip,"remarque.bcfzip");}
    }catch{if(n===sequence.current)signaler(refus);}
  }
  async function lire(f:File){
    if(!adresse||!hote)return;
    const n=++sequence.current;
    montrer(null);signaler("");
    try{
      const s=await (await hote()).lire(adresse,f);
      if(n!==sequence.current)return;
      const test=recevoirBcfC5(modele,s);
      signaler(motifs[test.etat]);
      if(test.etat==="pret")montrer(s);
    }catch{if(n===sequence.current)signaler(refus);}
  }
  const importees=useMemo(()=>sujetsBcfC5(modele).length,[modele]);
  const nommer=useMemo(()=>{const d=designerObjets(modele);return (id:string|undefined)=>libelleObjet(id===undefined?null:d(id));},[modele]);
  const remarques=distinguer((donnees?.remarques??[]).map(x=>[x.texte,x.scene].filter(Boolean).join(" · ")));
  const produits=[...donnees?.produits??[]],objetsIfc=distinguer(produits.map(([,id])=>nommer(id)));
  return <div ref={panneau} className="c3-dossier" data-c5-bcf><SectionPliable nom="remarques-bcf" resultat={demande||undefined} onOuverture={ouvrir}
    titre={<span data-planche-commande="remarques-bcf"><Pictogramme picto={entreeCommande("remarques-bcf").pictogramme}/><span>Remarques BCF</span></span>}
    resume={<span translate="no">{importees===1?t("planche.c5.bcf.une"):t("planche.c5.bcf.nombre",{n:String(importees)})}</span>}>
    <label>Projet<select value={projet} onChange={e=>choisir(e.target.value)}>
      <option value="">Choisir un projet</option>
      {projets.map(p=><option key={p.id} value={p.id} translate="no">{p.nom}</option>)}
    </select></label>
    <label>Remarque de coordination<select value={cle} onChange={e=>{designer(e.target.value);cibler([]);commenter("");}}>
      <option value="">Aucune remarque sélectionnée</option>
      {donnees?.remarques.map((x,i)=><option key={x.cle} value={x.cle} translate="no">{remarques[i]}</option>)}
    </select></label>
    <p>Point de vue {r?.vue&&r.scene?<span translate="no">{r.scene}</span>:<span>Non évalué</span>}</p>
    <label>Objets IFC<select multiple value={objets} disabled={!r?.vue} onChange={e=>cibler(Array.from(e.currentTarget.selectedOptions,x=>x.value))}>
      {produits.map(([g],i)=><option key={g} value={g} translate="no">{objetsIfc[i]}</option>)}
    </select></label>
    {!r?.vue||!objets.length?<p>Choisissez une remarque liée à une vue et aux objets de la même révision.</p>:<>
      <label>Auteur déclaré<input value={auteur} onChange={e=>signer(e.target.value)}/></label>
      <label>Commentaire à partager<input value={commentaire} onChange={e=>commenter(e.target.value)}/></label>
    </>}
    <button type="button" disabled={!pret} onClick={()=>void exporter()}>Exporter en BCF</button>
    <input hidden type="file" accept=".bcfzip,.bcf" ref={fichier} onChange={e=>{
      const f=e.target.files?.[0];e.target.value="";if(f)void lire(f);
    }}/>
    <button type="button" disabled={!adresse||!hote} onClick={()=>fichier.current?.click()}>Prévisualiser un import</button>
    <SectionPliable nom="conditions-bcf" titre="Conditions de rapprochement" resume="Même révision, mêmes objets IFC">
      <p>La révision et chaque identifiant IFC doivent correspondre sans ambiguïté. L’aperçu ne modifie pas la Planche.</p>
      <p>Un sujet BCF 2.1 avec une vue perspective en mètres dans le repère local de la Planche.</p>
    </SectionPliable>
    {message&&<p role="status">{message}</p>}
    {apercu&&<article>
      <strong translate="no">{apercu.titre}</strong>
      <p translate="no">{apercu.auteur} · <time dateTime={apercu.date}>{dateHeure(apercu.date)}</time></p>
      <p translate="no">{apercu.composants.map(g=>nommer(donnees?.produits.get(g))).join(", ")}</p>
      {apercu.commentaires.map((c,i)=><p key={i} translate="no">{c.auteur} {c.texte}</p>)}
      <ReferencesTechniques lignes={[[t("planche.c5.revision"),apercu.revision],...apercu.composants.map(g=>[nommer(donnees?.produits.get(g)),g] as const)]}/>
      <button type="button" onClick={()=>{const ok=appliquer(apercu);montrer(null);signaler(ok?"":refus);}}>Importer cette remarque</button>
    </article>}
    {donnees?.sujets.map(s=><article key={s.cle}>
      <strong translate="no">{s.titre}</strong>
      {s.commentaires.map((c,i)=><p key={i} translate="no">{c.auteur} {c.texte}</p>)}
      <ReferencesTechniques lignes={[[t("planche.c5.revision"),s.revision]]}/>
    </article>)}
    {donnees&&<ReferencesTechniques lignes={[[t("planche.c5.revision"),donnees.revision??t("planche.c5.absente")],...produits.map(([g],i)=>[objetsIfc[i]!,g] as const)]}/>}
  </SectionPliable></div>;
}
