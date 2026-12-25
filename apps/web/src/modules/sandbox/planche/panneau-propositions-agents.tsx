import { useEffect,useRef,useState } from "react";
import { SectionPliable } from "./section-pliable";
import { t } from "../messages";
import { apiAgentsPlanche,RefusAgents,type JournalPropositionAgent,type PropositionAgentLue } from "./agents-client";

type Refus="perimee"|"portee"|"indisponible";
export interface PropsPropositionsAgents {
  readonly planche:string;
  readonly revisionExterne?:number;
  readonly verifier:(p:PropositionAgentLue)=>Refus|null;
  readonly surbrillance:(p:PropositionAgentLue|null,element?:string)=>void;
  readonly appliquer:(p:PropositionAgentLue)=>Promise<Refus|null>;
  readonly rejouer:(p:JournalPropositionAgent)=>Promise<boolean>;
  /** Issue indéterminée : vérifie seulement si l'acceptation précédente a été appliquée (contre-revue #767). */
  readonly reconcilier:(p:PropositionAgentLue)=>Promise<"appliquee"|"conservee"|"absente"|Refus>;
}
export function PanneauPropositionsAgents({planche,verifier,surbrillance,appliquer,rejouer,reconcilier,revisionExterne}:PropsPropositionsAgents){
  const [liste,setListe]=useState<readonly PropositionAgentLue[]>([]);
  const [journal,setJournal]=useState<readonly JournalPropositionAgent[]>([]);
  const [choisie,setChoisie]=useState<string|null>(null);
  const [occupe,setOccupe]=useState(false);
  const enCours=useRef(false);
  const [avis,setAvis]=useState<Refus|"appliquee"|"conservee"|"refusee"|"rejeu"|"absente"|null>(null);
  const [tick,rafraichir]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    let occupe=false;
    const charger=async()=>{
      if(occupe)return;occupe=true;
      try{
        const [l,j]=await Promise.all([apiAgentsPlanche.propositions(planche,c.signal),apiAgentsPlanche.journalPropositions(planche,c.signal)]);
        if(!c.signal.aborted){
          setListe(l);setJournal(j);setChoisie(id=>l.some(x=>x.id===id)?id:null);
        }
      }catch{if(!c.signal.aborted)setListe([]);}
      finally{occupe=false;}
    };
    void charger();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void charger();},8000);
    return ()=>{window.clearInterval(timer);c.abort();};
  },[planche,tick,revisionExterne]);
  const p=liste.find(x=>x.id===choisie);
  // Issue indéterminée : la réconciliation ne dépend ni du dessin local ni de l'échéance (seul le serveur tranche).
  const raison=p&&!p.indeterminee?p.perimee?"perimee":verifier(p):null;
  const empreinte=p?.empreinte,id=p?.id;
  useEffect(()=>{
    if(p&&!raison&&p.demande.script===undefined)surbrillance(p);else surbrillance(null);
    return ()=>surbrillance(null);
  // Le polling renvoie un nouvel objet à contenu égal sans perturber la sélection visuelle.
  },[id,empreinte,raison,surbrillance]); // eslint-disable-line react-hooks/exhaustive-deps
  const verifierIssue=async()=>{
    if(!p||enCours.current)return;
    enCours.current=true;setOccupe(true);setAvis(null);
    try{const r=await reconcilier(p);setAvis(r);if(r==="appliquee"||r==="conservee")setChoisie(null);}
    catch{setAvis("indisponible");}
    finally{enCours.current=false;setOccupe(false);rafraichir(i=>i+1);}
  };
  const decider=async(oui:boolean)=>{
    if(!p||enCours.current||(oui&&raison))return;
    enCours.current=true;setOccupe(true);setAvis(null);
    try{
      if(oui){
        const refus=await appliquer(p);setAvis(refus??"appliquee");
        if(!refus)setChoisie(null);
      }else{
        await apiAgentsPlanche.refuserProposition(planche,p);setAvis("refusee");setChoisie(null);
      }
    }catch(e){setAvis(e instanceof RefusAgents&&(e.code==="perimee"||e.code==="portee")?e.code:"indisponible");}
    finally{enCours.current=false;setOccupe(false);rafraichir(i=>i+1);}
  };
  return <section className="planche-agents-propositions" data-planche-agents-propositions>
    <h3>{t("planche.agents.proposition.titre")}</h3>
    {!liste.length&&<p>{t("planche.agents.proposition.vide")}</p>}
    {liste.map(x=><button key={x.id} type="button" aria-pressed={choisie===x.id} data-planche-agent-proposition={x.id} onClick={()=>{
      setAvis(null);setChoisie(x.id);
    }} translate="no">{x.demande.proposition.nom}</button>)}
    {p&&<article data-planche-agent-proposition-choisie={p.id}>
      <h4 translate="no">{p.demande.proposition.nom}</h4>
      <p>{p.nomJeton} : {p.demande.demande}</p>
      <p>{t("planche.agents.proposition.version",{version:String(p.demande.versionBase)})}</p>
      <p>{t(`planche.agents.proposition.portee.${p.demande.portee.genre}`)} :
        {" "}{p.demande.portee.genre==="selection"?p.demande.portee.ids.join(", "):p.demande.portee.id}</p>
      <details open><summary>{t("planche.agents.proposition.hypotheses")}</summary>
        <ul>{p.demande.proposition.hypotheses.map((h,i)=><li key={i}>{h.texte} ({h.motif})</li>)}</ul>
      </details>
      {p.demande.script!==undefined?<pre data-planche-agent-script tabIndex={0} aria-label={t("planche.agents.script.source")}>{p.demande.script}</pre>:<dl>{(["crees","modifies","effaces"] as const).map(k=>
        <div key={k}><dt>{t(`planche.agents.proposition.${k}`)} : {p.bilan[k].length}</dt>
        <dd>{p.bilan[k].slice(0,150).map(id=><button type="button" disabled={!!raison} key={id} onClick={()=>surbrillance(p,id)}>{id}</button>)}</dd></div>)}
      </dl>}
      {p.indeterminee&&!raison&&<p role="status" data-planche-agent-proposition-indeterminee>{t("planche.agents.proposition.etat.indeterminee")}</p>}
      {raison&&<p role="alert" data-planche-agent-proposition-erreur={raison}>{t(`planche.agents.proposition.etat.${raison}`)}</p>}
      {!p.indeterminee&&<button type="button" disabled={occupe} onClick={()=>void decider(false)} data-planche-agent-proposition-refuser>{t("planche.agents.proposition.refuser")}</button>}
      {p.indeterminee?<button type="button" disabled={occupe} onClick={()=>void verifierIssue()} data-planche-agent-proposition-reconcilier>{t("planche.agents.proposition.reconcilier")}</button>:
      <button type="button" disabled={occupe||!!raison} onClick={()=>void decider(true)} data-planche-agent-proposition-accepter>{t(p.demande.script===undefined?"planche.agents.proposition.accepter":"planche.agents.script.accepter")}</button>}
    </article>}
    {avis&&<p role="status" data-planche-agent-proposition-avis={avis}>{t(`planche.agents.proposition.etat.${avis}`)}</p>}
    {journal.length>0&&<div data-planche-agent-proposition-journal><SectionPliable nom="agents-propositions-journal" titre={t("planche.agents.proposition.historique")} resume={t("planche.agents.proposition.historique.resume",{n:String(journal.length)})}>
      {journal.map(x=><details key={x.id}><summary>{t("planche.agents.proposition.auteur")} : {x.demande.proposition.nom}</summary>
        <p>{x.demande.demande}</p><code>{x.empreinte}</code><pre>{x.demande.script??JSON.stringify(x.demande.proposition,null,2)}</pre>
        <button type="button" disabled={occupe} onClick={()=>void rejouer(x).then(ok=>{
          setAvis(ok?"rejeu":"indisponible");rafraichir(i=>i+1);
        }).catch(()=>setAvis("indisponible"))}>{t("planche.agents.proposition.rejouer")}</button>
      </details>)}
    </SectionPliable></div>}
  </section>;
}
