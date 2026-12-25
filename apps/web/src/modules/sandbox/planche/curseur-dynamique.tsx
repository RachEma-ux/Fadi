import { useEffect,useRef,useState } from "react";
import { POSITIONS_PLAGE_MAX,estPlageOptionSaisissable,positionOptionDynamique,type PlageOptionDynamique } from "@parcours/sandbox-planche-model";
import { t } from "../messages";

/**
 * Le curseur travaille en positions entières ; la valeur native est minimum + position × pas. Pendant un geste, seul le
 * relâchement du pointeur ou de la touche valide l'aperçu ; quitter le curseur (perte du focus) ou Échap l'abandonnent
 * sans rien changer (suivi de #877). Sans touche ni pointeur enfoncé (aide technique), la valeur posée vaut tout de suite.
 */
export function CurseurDynamique({nom,valeur,plage,lecture,prevoir,valider,afficher}:{
  nom:string;valeur:number;plage:PlageOptionDynamique;lecture:boolean;
  prevoir?:((v:number|null)=>void)|undefined;valider:(v:number)=>void;afficher:(v:number)=>string;
}){
  const [brouillon,setBrouillon]=useState<number|null>(null);
  const actuel=useRef<number|null>(null);
  const geste=useRef(false);
  const prevoirRef=useRef(prevoir);
  prevoirRef.current=prevoir;
  useEffect(()=>()=>{if(actuel.current!==null)prevoirRef.current?.(null);},[]);
  const p=positionOptionDynamique(valeur,plage);
  if(p===null)return null;
  const nb=Math.floor((plage.maximum-plage.minimum)/plage.pas+1e-9);
  const lire=(i:number)=>plage.minimum+i*plage.pas;
  const deplacer=(i:number)=>{
    actuel.current=i;setBrouillon(i);prevoir?.(lire(i));
  };
  const terminer=(publier:boolean)=>{
    const dernier=actuel.current;
    actuel.current=null;geste.current=false;setBrouillon(null);prevoir?.(null);
    if(publier&&dernier!==null&&dernier!==p)valider(lire(dernier));
  };
  return <span className="planche-dynamique-curseur">
    <input type="range" aria-label={nom} min={0} max={nb} step={1} value={brouillon??p} disabled={lecture}
      aria-valuetext={afficher(lire(brouillon??p))}
      onChange={e=>{deplacer(Number(e.currentTarget.value));if(!geste.current)terminer(true);}}
      onKeyDown={e=>{e.stopPropagation();if(e.key==="Escape")terminer(false);else geste.current=true;}}
      onPointerDown={()=>{geste.current=true;}}
      onKeyUp={e=>{e.stopPropagation();if(e.key!=="Escape")terminer(true);}}
      onPointerUp={()=>terminer(true)} onPointerCancel={()=>terminer(false)} onBlur={()=>terminer(false)}
      data-planche-dynamique-curseur={nom}/>
    <output>{afficher(lire(brouillon??p))}</output>
  </span>;
}

const signe=(s:string):number=>s.trim()?Number(s.trim().replace(",", ".")):NaN;
/** La définition des trois bornes est une seule opération ; aucune borne arbitraire préremplie. */
export function ReglagePlage({plage,valider,lecture}:{plage:PlageOptionDynamique|undefined;valider:(p:PlageOptionDynamique|null)=>void;lecture:boolean}){
  const [min,setMin]=useState(plage?String(plage.minimum):""),[max,setMax]=useState(plage?String(plage.maximum):"");
  const [pas,setPas]=useState(plage?String(plage.pas):"");
  const candidat={minimum:signe(min),maximum:signe(max),pas:signe(pas)};
  const vide=![min,max,pas].some(v=>v.trim());
  const ok=estPlageOptionSaisissable(candidat);
  return <fieldset data-planche-dynamique-plage disabled={lecture}>
    <legend>{t("planche.ajuster-dynamique.plage")}</legend>
    <label>{t("planche.ajuster-dynamique.minimum")} <input data-plage-min inputMode="decimal" value={min} onChange={e=>setMin(e.currentTarget.value)} onKeyDown={e=>e.stopPropagation()}/></label>
    <label>{t("planche.ajuster-dynamique.maximum")} <input data-plage-max inputMode="decimal" value={max} onChange={e=>setMax(e.currentTarget.value)} onKeyDown={e=>e.stopPropagation()}/></label>
    <label>{t("planche.ajuster-dynamique.pas")} <input data-plage-pas inputMode="decimal" value={pas} onChange={e=>setPas(e.currentTarget.value)} onKeyDown={e=>e.stopPropagation()}/></label>
    <button type="button" data-plage-appliquer disabled={!vide&&!ok} onClick={()=>valider(vide?null:candidat)}>{t("planche.ajuster-dynamique.appliquer-plage")}</button>
    {!vide&&!ok&&[min,max,pas].every(v=>v.trim())?<p role="status" data-plage-invalide>{t("planche.ajuster-dynamique.plage-invalide",{max:String(POSITIONS_PLAGE_MAX)})}</p>:null}
  </fieldset>;
}
