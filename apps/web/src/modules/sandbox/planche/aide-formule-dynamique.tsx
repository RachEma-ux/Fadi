import { useEffect,useId,useMemo,useRef,useState,type InputHTMLAttributes } from "react";
import {
  completerFormuleDynamique, diagnostiquerFormuleDynamique, insererPropositionFormule,
  type ContexteCompletionDynamique,type EditeurFormuleDynamique,type ErreurDynamique,
  type GrapheFormulesDynamiques,type Id,type Modele,
} from "@parcours/sandbox-planche-model";
import { t,type CleMessage } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { SectionPliable } from "./section-pliable";

/** Reprend la validation habituelle au flou ou Entrée. Compléter ne publie jamais une révision. */
export function ChampFormuleDynamique({valeur,onValider,modele,definition,champ,contexte,...attrs}:{
  valeur:string;onValider:(s:string)=>void;modele:Modele;definition:Id;champ:EditeurFormuleDynamique;
  contexte:ContexteCompletionDynamique;
}&Omit<InputHTMLAttributes<HTMLInputElement>,"value"|"onChange"|"onBlur">){
  const [texte,setTexte]=useState(valeur),[position,setPosition]=useState(valeur.length);
  const [ouvert,setOuvert]=useState(false),[rang,setRang]=useState(0),[erreur,setErreur]=useState<ErreurDynamique|null>(null);
  const courant=useRef(texte), champRef=useRef<HTMLInputElement>(null);
  const listeId=useId(), erreurId=useId();
  const {type,index}=champ;
  const completion=useMemo(()=>completerFormuleDynamique(texte,position,contexte),[texte,position,contexte]);
  const options=ouvert&&!attrs.disabled?completion.propositions:[];
  const actif=options.length?Math.min(rang,options.length-1):0;
  useEffect(()=>{
    if(!ouvert||attrs.disabled||texte===valeur){setErreur(null);return;}
    const minuteur=setTimeout(()=>setErreur(diagnostiquerFormuleDynamique(modele,definition,{type,index},texte)),180);
    return ()=>clearTimeout(minuteur);
  },[modele,definition,type,index,texte,valeur,ouvert,attrs.disabled]);
  const saisir=(s:string,pos:number)=>{
    courant.current=s;setTexte(s);setPosition(pos);setRang(0);
  };
  const prendre=(i:number)=>{
    const p=options[i];if(!p)return;
    const r=insererPropositionFormule(texte,completion,p);
    if(r.texte.length>500)return;
    saisir(r.texte,r.position);
    requestAnimationFrame(()=>{champRef.current?.focus();champRef.current?.setSelectionRange(r.position,r.position);});
  };
  return <div className="planche-aide-formule" style={{minWidth:0,maxWidth:"100%"}}>
    <input {...attrs} ref={champRef} value={texte} maxLength={500} autoComplete="off" role="combobox"
      aria-autocomplete="list" aria-expanded={options.length>0} aria-controls={options.length?listeId:undefined}
      aria-activedescendant={options.length?`${listeId}-${actif}`:undefined}
      aria-invalid={!!erreur} aria-describedby={erreur?erreurId:undefined}
      onFocus={e=>{setOuvert(true);setPosition(e.currentTarget.selectionStart??texte.length);}}
      onClick={e=>setPosition(e.currentTarget.selectionStart??texte.length)}
      onChange={e=>{setOuvert(true);saisir(e.currentTarget.value,e.currentTarget.selectionStart??e.currentTarget.value.length);}}
      onKeyUp={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"||e.key==="Home"||e.key==="End")setPosition(e.currentTarget.selectionStart??texte.length);}}
      onKeyDown={e=>{
        e.stopPropagation();if(e.nativeEvent.isComposing)return;
        if((e.key==="ArrowDown"||e.key==="ArrowUp")&&options.length){e.preventDefault();setRang((actif+(e.key==="ArrowDown"?1:-1)+options.length)%options.length);return;}
        if(e.key==="Enter"){e.preventDefault();if(options.length)prendre(actif);else e.currentTarget.blur();return;}
        if(e.key==="Escape"){
          e.preventDefault();
          if(options.length){setOuvert(false);return;}
          saisir(valeur,valeur.length);setOuvert(false);e.currentTarget.blur();
        }
      }}
      onBlur={()=>{setOuvert(false);if(courant.current!==valeur)onValider(courant.current);}}
      data-planche-aide-formule={type}
    />
    {options.length>0&&<ul id={listeId} role="listbox" aria-label={t("planche.formules.completion")} style={{maxHeight:"9rem",overflow:"auto",margin:0,padding:0,listStyle:"none"}}>
      {options.map((p,i)=><li key={p.texte} id={`${listeId}-${i}`} role="option" aria-selected={i===actif}
        style={{cursor:"pointer",padding:".3rem .45rem",textAlign:"start",fontWeight:i===actif?700:400}}
        onPointerDown={e=>e.preventDefault()} onClick={()=>prendre(i)} data-formule-proposition={p.texte}>{p.libelle}</li>)}
    </ul>}
    {erreur&&<p id={erreurId} role="alert" data-planche-formule-diagnostic style={{overflowWrap:"anywhere"}}>
      {t(`planche.dynamique.erreur.${erreur.cle}` as CleMessage,erreur.args)}
    </p>}
  </div>;
}

export function GrapheFormules({graphe,erreurs=[]}:{graphe:GrapheFormulesDynamiques;erreurs?:readonly ErreurDynamique[]}){
  const noms=new Map(graphe.noeuds.map(n=>[n.id,n.etiquette]));
  const absents=graphe.noeuds.filter(n=>n.manquant);
  const n=graphe.liens.length;
  return <div data-planche-graphe-formules><SectionPliable nom="dynamique-graphe" titre={t("planche.formules.graphe")}
    resume={t(`planche.formules.liens.${n>1?"n":n===1?1:0}`,{n:String(n)})} alerte={graphe.cycles.length>0||absents.length>0||graphe.diagnostics.length>0||erreurs.length>0}>
    {graphe.cycles.length>0&&<div role="alert" data-planche-graphe-cycles>
      {graphe.cycles.map(c=><p key={c.join("|")}>{t("planche.formules.cycle",{noms:c.map(id=>noms.get(id)??id).join(" · ")})}</p>)}
    </div>}
    {erreurs[0]&&<p role="alert" data-planche-graphe-erreur-moteur>{erreurs[0].ou} : {t(`planche.dynamique.erreur.${erreurs[0].cle}` as CleMessage,erreurs[0].args)}</p>}
    {absents.length>0&&<p role="status" data-planche-graphe-absentes>{t("planche.formules.manquants",{noms:absents.map(n=>n.etiquette).join(", ")})}</p>}
    {graphe.diagnostics.map((e,i)=><p role="alert" key={`${e.cible}/${i}`}>{noms.get(e.cible)} : {t(`planche.dynamique.erreur.${e.cle}` as CleMessage,e.args)}</p>)}
    {graphe.liens.length===0?<p>{t("planche.formules.aucun-lien")}</p>:<ul style={{listStyle:"none",padding:0}}>
      {graphe.liens.map(e=><li key={JSON.stringify([e.depuis,e.vers])} data-planche-graphe-lien style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto minmax(0,1fr)",gap:6,alignItems:"start",overflowWrap:"anywhere"}}>
        <span>{noms.get(e.depuis)}</span><span role="img" aria-label={t("planche.formules.pilote")}><IconeSandbox nom="vers" /></span><span>{noms.get(e.vers)}</span>
      </li>)}
    </ul>}
  </SectionPliable></div>;
}
