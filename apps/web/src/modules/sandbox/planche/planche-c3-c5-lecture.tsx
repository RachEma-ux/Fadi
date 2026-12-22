import {useEffect,useRef,useState} from "react";
import {entreeCommande} from "@parcours/sandbox-planche-model";
import {Pictogramme} from "../pictogrammes/Pictogramme";
import {dateHeure} from "./date-heure";
import {SectionPliable} from "./section-pliable";
import {ErreurConsultation,lireConsultation} from "./consultations-client";
import {DoubleEchecC5,conserverC5,eligibleC5,interdireC5,cleCopieC5,lecteurDisponibleC5,preparerCopieC5,relireCopieC5,stockageC5,valideC5,versAppareilC5,type CopieC5} from "./planche-c3-c5-copie";
import "./planche-c3-consultation.css";

type Etat={genre:"chargement"}|{genre:"indisponible"}|({genre:"pret";locale:boolean;presente:boolean}&CopieC5);

export function useLectureC5(jeton:string){
  const [etat,poser]=useState<Etat>({genre:"chargement"});
  const [purge,setPurge]=useState<"attente"|"terminee"|"echec"|"double-echec"|null>(null);
  const [erreur,signaler]=useState(false);
  const [occupe,attendre]=useState(false);
  const generation=useRef(0);
  const canal=useRef<BroadcastChannel|null>(null);
  useEffect(()=>{
    const diffusion=typeof BroadcastChannel==="undefined"?null:new BroadcastChannel("fadi-consultation-c5");
    canal.current=diffusion;
    let actif=true;
    let cle="";
    const charger=async()=>{
      const numero=++generation.current;
      const actuel=()=>actif&&numero===generation.current;
      attendre(false);
      setPurge(null);
      signaler(false);
      const depart=Date.now();
      cle=await cleCopieC5(jeton).catch(()=>"");
      if(!actuel())return;
      const locale=async()=>{
        const brut=cle?await stockageC5(cle,"lire").catch(()=>undefined):undefined;
        return relireCopieC5(brut,cle,Date.now());
      };
      let copie:CopieC5|null=null;
      try{
        const c=await lireConsultation(jeton);
        copie=preparerCopieC5(c,cle,depart);
      }catch(e){
        if(!actuel())return;
        if(e instanceof ErreurConsultation&&e.code==="reseau"){
          const disque=await locale();
          if(!actuel())return;
          if(disque&&eligibleC5(disque)){poser({...disque,genre:"pret",locale:true,presente:true});return;}
        }
      }
      if(!actuel())return;
      if(!copie){
        poser({genre:"indisponible"});
        if(cle){
          setPurge("attente");
          diffusion?.postMessage({cle,refus:true});
          try{
            await stockageC5(cle,"effacer");
            if(actuel())setPurge("terminee");
          }catch(e){if(actuel())setPurge(e instanceof DoubleEchecC5?"double-echec":"echec");}
        }
        return;
      }
      const ancienne=await locale();
      if(!actuel())return;
      let presente=!!ancienne&&ancienne.revision===copie.revision&&ancienne.creeLe===copie.creeLe&&
        ancienne.mesure===copie.mesure&&valideC5(copie,Date.now());
      if(cle&&(!presente||ancienne?.limite!==copie.limite)){
        if(presente && ancienne?.limite && copie.limite && ancienne.autorisation){
          copie.limite=Math.min(ancienne.limite,copie.limite);
          copie.autorisation=ancienne.autorisation;
        }
        const garde=presente?versAppareilC5(copie):null;
        await stockageC5(cle,garde??"effacer").catch(()=>{presente=false;signaler(true);});
      }
      if(actuel())poser({...copie,genre:"pret",locale:false,presente});
    };
    if(diffusion)diffusion.onmessage=e=>{
      if(cle&&e.data?.cle===cle){
        interdireC5(cle);
        generation.current++;attendre(false);
        poser(etat=>e.data.refus||etat.genre!=="pret"||etat.locale?{genre:"indisponible"}:{...etat,presente:false});
      }
    };
    const retour=()=>{if(!document.hidden&&navigator.onLine)void charger();};
    void charger();
    window.addEventListener("online",charger);
    window.addEventListener("offline",charger);
    document.addEventListener("visibilitychange",retour);
    return ()=>{
      actif=false;generation.current++;diffusion?.close();
      window.removeEventListener("online",charger);
      window.removeEventListener("offline",charger);
      document.removeEventListener("visibilitychange",retour);
    };
  },[jeton]);
  useEffect(()=>{
    if(etat.genre!=="pret"||etat.limite===null)return;
    let timer:number;
    const verifier=()=>{
      clearTimeout(timer);
      if(valideC5(etat,Date.now())){
        timer=window.setTimeout(verifier,Math.min(2147483647,Math.max(1,etat.limite!-Date.now())));
        return;
      }
      void stockageC5(etat.cle,"effacer").catch(()=>signaler(true));
      poser(etat.locale||!navigator.onLine?{genre:"indisponible"}:{...etat,presente:false,limite:null});
    };
    verifier();
    document.addEventListener("visibilitychange",verifier);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",verifier);};
  },[etat]);

  async function changer(){
    if(etat.genre!=="pret"||occupe)return;
    const numero=generation.current;
    attendre(true);signaler(false);
    try{
      if(etat.presente){
        await stockageC5(etat.cle,"effacer");
        if(numero!==generation.current)return;
        canal.current?.postMessage({cle:etat.cle,refus:false});
        poser(etat.locale?{genre:"indisponible"}:{...etat,presente:false});
      }else{
        if(!await lecteurDisponibleC5()||!valideC5(etat,Date.now()))throw Error();
        if(numero!==generation.current)return;
        const garde=versAppareilC5(etat);
        if(!garde)throw Error();
        await conserverC5(garde);
        if(numero===generation.current&&valideC5(etat,Date.now()))poser({...etat,presente:true});
      }
    }catch{signaler(true);}
    finally{attendre(false);}
  }
  const situation=etat.genre!=="pret"?"":etat.locale?"Lecture de la copie locale":etat.presente?"Copie enregistrée sur cet appareil":"Aucune copie locale";
  const panneau=etat.genre!=="pret"?null:<div className="c3-dossier c5-lecture" data-c5-copie><SectionPliable nom="lecture-hors-reseau"
    titre={<><Pictogramme picto={entreeCommande("partager-lien").pictogramme}/> <span>Lecture hors réseau</span></>} resume={<span data-copie-etat>{situation}</span>}>
    {etat.position?<p>Ce dessin porte une position que Fadi ne sait pas retirer. Aucune copie n’est proposée sur cet appareil.</p>:
      etat.limite===null?<p>Fin de validité non évaluée. Aucune durée valide déclarée.</p>:
      <p>Fin de validité · <time>{dateHeure(etat.limite)}</time></p>}
    <p>La copie gardée sur cet appareil contient le dessin et les surfaces du dossier. La position du site et les autres rubriques n’y sont pas écrites.</p>
    <p>Hors réseau, la révocation ne peut pas être vérifiée. Au retour du réseau, une révocation reçue efface la copie.</p>
    <p>Les textures servies par le lien ne sont pas conservées.</p>
    <button disabled={occupe||etat.presente||etat.limite===null} onClick={changer}>Conserver une copie sur cet appareil</button>
    <button disabled={occupe||!etat.presente} onClick={changer}>Effacer la copie</button>
    {erreur&&<p role="alert">Lecteur hors réseau ou stockage local indisponible.</p>}
  </SectionPliable></div>;
  return {etat,panneau,purge};
}
