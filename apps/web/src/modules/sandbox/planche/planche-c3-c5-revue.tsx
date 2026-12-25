import {useContext,useEffect,useRef,useState} from "react";
import {consignerRetourC5,empreintePlanche,entreeCommande,lierRevueC5,lienRevueC5,lirePieceC5,memeRemiseC5,retoursC5,
  type Feuille,type FicheC5,type Modele,type RemiseC5,type RetourC5} from "@parcours/sandbox-planche-model";
import {RevueC5,type ConstatC5} from "../planche-c3-c5-hote";
import {Pictogramme} from "../pictogrammes/Pictogramme";
import "./planche-c3-site.css";
import "./planche-c3-c5-revue.css";

interface Props { modele:Modele;lecture:boolean;appliquer:(m:Modele)=>void }
const absent="Non évalué";
const erreur="Enregistrement impossible. Vérifier les données et la capacité du dessin.";
const idConstat=(c:ConstatC5)=>JSON.stringify([c.projet,c.paquet,c.constat,c.revisionId]);

export function SuiviC5(p:Props & {feuille:Feuille}) {
  const [id,choisir]=useState("");
  const remarques=p.feuille.chantier?.remarques??[];
  const r=remarques.find(x=>x.id===id);
  const h=useContext(RevueC5);
  const lien=r&&lienRevueC5(p.modele,p.feuille.id,r.id);
  return <div className="planche-c3 c5-revue"><section>
    <h4><Pictogramme picto={entreeCommande("cote-controle").pictogramme}/> Suivi de la remarque</h4>
    <label>Remarque de la feuille<select value={r?.id??""} disabled={!remarques.length} onChange={e=>choisir(e.target.value)}>
      <option value="">Aucune remarque sélectionnée</option>
      {remarques.map(x=><option translate="no" key={x.id} value={x.id}>{x.id} · {x.texte}</option>)}
    </select></label>
    <div>Indice à la création<span>{r?.indice||absent}</span></div>
    <div>Indice actuel<span>{p.feuille.indice||absent}</span></div>
    <AccesC5 {...p} key={JSON.stringify([r,h?.projet,h?.paquets,lien])} id={r?.id??""}/>
  </section></div>;
}

function AccesC5({modele,feuille,id,lecture,appliquer}:Props & {feuille:Feuille;id:string}) {
  const h=useContext(RevueC5);
  const lien=lienRevueC5(modele,feuille.id,id);
  const [paquet,choisir]=useState(lien&&h?.projet===lien.projet&&h.paquets.includes(lien.paquet)?lien.paquet:"");
  const [selection,selectionner]=useState("");
  const [echec,signaler]=useState(false);
  const [etat,poser]=useState<{h:typeof h;paquet:string;lignes:ConstatC5[]}|null>(null);
  const jeton=useRef(0);
  const courant=useRef({modele,h});
  courant.current={modele,h};
  const lignes=h&&etat?.h===h&&etat.paquet===paquet?etat.lignes:[];
  const lie=lignes.find(c=>c.projet===lien?.projet&&c.paquet===lien.paquet&&c.constat===lien.constat&&c.revisionId===lien.revisionId);
  const choisi=lignes.find(c=>idConstat(c)===selection);
  useEffect(()=>{
    if(!h||!paquet||!id)return;
    const vider=()=>{jeton.current++;poser(null);selectionner("");};
    async function actualiser(){
      if(!h||document.hidden||!navigator.onLine){vider();return;}
      const j=++jeton.current;
      try{
        const lignes=await h.lire(paquet);
        if(j===jeton.current)poser({h,paquet,lignes});
      }catch{if(j===jeton.current)vider();}
    }
    void actualiser();
    const timer=window.setInterval(actualiser,30000);
    window.addEventListener("focus",actualiser);
    window.addEventListener("online",actualiser);
    window.addEventListener("offline",vider);
    document.addEventListener("visibilitychange",actualiser);
    return ()=>{
      jeton.current++;
      clearInterval(timer);
      window.removeEventListener("focus",actualiser);
      window.removeEventListener("online",actualiser);
      window.removeEventListener("offline",vider);
      document.removeEventListener("visibilitychange",actualiser);
    };
  },[h,paquet,id]);
  async function verifier(c:ConstatC5,ouvrir:boolean){
    if(!h||(!ouvrir&&lecture))return;
    const j=++jeton.current;
    signaler(false);
    const lignes=await h.lire(paquet).catch(()=>[]);
    if(j!==jeton.current||courant.current.h!==h)return;
    poser({h,paquet,lignes});
    const lu=lignes.find(x=>idConstat(x)===idConstat(c));
    if(!lu||courant.current.modele!==modele)return;
    if(ouvrir){h.ouvrir(lu);return;}
    const m=lierRevueC5(modele,feuille.id,id,lu);
    if(m)appliquer(m);else signaler(true);
  }
  return <>
    <label>Paquet de revue<select disabled={!id||!h} value={paquet} onChange={e=>{choisir(e.target.value);selectionner("");poser(null);}}>
      <option value="">{h?"Choisir une revue":"Aucune revue accessible"}</option>
      {h?.paquets.map(x=><option translate="no" value={x} key={x}>{x}</option>)}
    </select></label>
    <label>Constat à relier<select disabled={!lignes.length||lecture} value={choisi?selection:""} onChange={e=>selectionner(e.target.value)}>
      <option value="">{paquet?"Choisir un constat":"Choisir une revue"}</option>
      {lignes.map(x=><option translate="no" key={x.constat} value={idConstat(x)}>{x.constat}</option>)}
    </select></label>
    <button type="button" disabled={!choisi||lecture||choisi===lie} onClick={()=>choisi&&verifier(choisi,false)}>Confirmer le lien au constat</button>
    {echec&&<p role="alert">{erreur}</p>}
    {lie&&<div>Constat lié<span translate="no">{lie.constat}</span></div>}
    <div>Responsable<span translate={lie?.responsable?"no":"yes"}>{lie?.responsable??absent}</span></div>
    <div>Statut du constat<span data-statut-constat>{lie?.statut??absent}</span></div>
    <p>Le fil et la clôture restent dans la revue. Sans accès au constat, le statut reste non évalué.</p>
    <button type="button" disabled={!lie} onClick={()=>lie&&verifier(lie,true)}>Consulter le fil de la revue</button>
  </>;
}

const champs:Record<keyof RetourC5,string>={
  indice:"Indice de la pièce remise",auteur:"Auteur du retour",date:"Date du retour",avis:"Avis reçu",source:"Source du retour",
};
const vide:RetourC5={indice:"",auteur:"",date:"",avis:"",source:""};
function exporter(f:FicheC5){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(f,null,2)],{type:"application/json"}));
  a.download="visa-"+f.piece.sha256+".json";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
export function AvisC5({modele,lecture,appliquer}:Props){
  const [piece,poser]=useState<RemiseC5|null>(null);
  const [retour,saisir]=useState(vide);
  const [message,signaler]=useState("");
  const chargement=useRef(0);
  const fichier=useRef<HTMLInputElement>(null);
  const [nomFichier,nommer]=useState("");
  async function lire(f?:File){
    const n=++chargement.current;
    poser(null);saisir(vide);signaler("");
    if(!f)return;
    try{
      const octets=await f.arrayBuffer();
      const p=lirePieceC5(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(octets)));
      if(!p)throw Error();
      const hash=await crypto.subtle.digest("SHA-256",octets);
      const sha256=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
      if(n===chargement.current)poser({...p,sha256});
    }catch{if(n===chargement.current)signaler("Pièce de visa invalide ou empreinte indisponible.");}
  }
  const complet=piece&&Object.values(retour).every(x=>x.trim());
  const fiches=retoursC5(modele);
  const autre=piece&&piece.revision!==empreintePlanche(modele);
  return <div className="planche-c3 c5-revue"><section>
    <h4><Pictogramme picto={entreeCommande("pieces-permis").pictogramme}/> Avis de visa</h4>
    <p>Pièce de visa remise</p>
    <button type="button" data-c5-piece-visa onClick={()=>fichier.current?.click()}>Choisir un fichier</button>
    {nomFichier&&<p translate="no">{nomFichier}</p>}
    <input hidden type="file" accept=".json" ref={fichier} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f){nommer(f.name);void lire(f);}}}/>
    <div>Empreinte de la pièce<span data-empreinte-piece>{piece?.sha256??"Non évaluée"}</span></div>
    <div>Révision du dessin<span>{piece?.revision??"Non évaluée"}</span></div>
    <div>Version partenaire<span>{piece?.partenaire.version??"Non évaluée"}</span></div>
    {autre&&<p role="status">La révision de la pièce diffère du dessin ouvert.</p>}
    {(Object.keys(champs) as (keyof RetourC5)[]).map(k=><label key={k}>{champs[k]}<input type={k==="date"?"date":"text"}
      value={retour[k]} disabled={!piece||lecture} onChange={e=>{saisir({...retour,[k]:e.target.value});signaler("");}}/></label>)}
    <p>Le retour reste attaché à la pièce remise. Si la révision change, l’avis ne vaut pas pour le nouveau dessin.</p>
    <button type="button" disabled={!complet||lecture} onClick={()=>{
      if(!piece||lecture)return;
      const m=consignerRetourC5(modele,{...retour,piece});
      if(!m){signaler(erreur);return;}
      appliquer(m);saisir({...vide,indice:retour.indice});signaler("");
    }}>Consigner le retour daté</button>
    {message&&<p role="alert">{message}</p>}
    {!fiches.length&&<button type="button" disabled>Exporter la fiche de visa</button>}
    {fiches.map((f,i)=><article key={i} data-fiche-visa>
      <strong>{piece&&memeRemiseC5(f,piece,retour.indice)?"Retour sur la pièce et l’indice déclarés":"Retour historique"}</strong>
      <p translate="no">{f.indice} · {f.date} · {f.auteur}</p>
      <p translate="no">{f.avis} · {f.source}</p>
      <p translate="no">{f.piece.revision} · {f.piece.sha256}</p>
      <button type="button" onClick={()=>exporter(f)}>Exporter la fiche de visa</button>
    </article>)}
  </section></div>;
}
