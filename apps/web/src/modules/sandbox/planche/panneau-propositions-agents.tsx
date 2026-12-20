import { useEffect,useRef,useState } from "react";
import { entreeOutil } from "@parcours/sandbox-planche-model";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { t } from "../messages";
import { apiAgentsPlanche,RefusAgents,type ChoixC5,type VerdictC5,type JournalPropositionAgent,type PropositionAgentLue } from "./agents-client";

type Refus="indeterminee"|"perimee"|"portee"|"indisponible";
export interface PropsPropositionsAgents {
  readonly planche:string;
  readonly verifier:(p:PropositionAgentLue)=>Refus|null;
  readonly surbrillance:(p:PropositionAgentLue|null,element?:string)=>void;
  readonly selectionDisponible?:(p:PropositionAgentLue)=>boolean;
  readonly appliquer:(p:PropositionAgentLue,selection?:ChoixC5)=>Promise<Refus|"conservee"|null>;
  readonly rejouer:(p:JournalPropositionAgent)=>Promise<boolean>;
  /** Issue indéterminée : vérifie seulement si l'acceptation précédente a été appliquée (contre-revue #767). */
  readonly reconcilier:(p:PropositionAgentLue)=>Promise<"appliquee"|"conservee"|"absente"|Refus>;
}
export function PanneauPropositionsAgents({planche,verifier,surbrillance,selectionDisponible,appliquer,rejouer,reconcilier}:PropsPropositionsAgents){
  // Chaque proposition garde sa propre intention de lecture, même si la liste
  // actualisée ne la renvoie plus ou si une autre décision reste sans accusé.
  const [reprises,modifierReprises]=useState<ReadonlyMap<string,{proposition:PropositionAgentLue;action:ChoixC5}>>(()=>new Map());
  const garder=(proposition:PropositionAgentLue,action:ChoixC5)=>
    modifierReprises(avant=>new Map(avant).set(proposition.id,{proposition,action}));
  const [recues,setListe]=useState<readonly PropositionAgentLue[]>([]);
  const liste=[
    ...Array.from(reprises.values(),r=>({...r.proposition,indeterminee:true as const})),
    ...recues.filter(x=>!reprises.has(x.id)),
  ];
  const [journal,setJournal]=useState<readonly JournalPropositionAgent[]>([]);
  const [choisie,setChoisie]=useState<string|null>(null);
  type Avis=Refus|"appliquee"|"conservee"|"refusee"|"rejeu"|"absente";
  // Une relecture lente ne réserve que la proposition qui porte la décision.
  const enCours=useRef(new Set<string>());
  const [attentes,setAttentes]=useState<ReadonlySet<string>>(()=>new Set());
  const [resultats,setResultats]=useState<ReadonlyMap<string,Avis>>(()=>new Map());
  // Garder le verdict si la proposition disparaît au rafraîchissement.
  const [derniere,memoriser]=useState<string|null>(null);
  const cible=choisie??derniere;
  const [avisJournal,noterRejeu]=useState<ReadonlyMap<string,"rejeu"|"indisponible"|"attente">>(()=>new Map());
  // Une relecture terminée peut retirer la proposition de la liste. Conserver
  // son libellé avec le verdict, sans rattacher celui-ci à la sélection courante.
  const [verdicts,noterVerdicts]=useState<ReadonlyMap<string,{nom:string;dessinConserve:boolean;etat:Avis|"partielle"|"ensembleAccepte"|"ensembleRefuse"}>>(()=>new Map());
  const avis=cible?resultats.get(cible):undefined;
  const rejouerEntree=async(x:JournalPropositionAgent)=>{
    const noter=(etat:"rejeu"|"indisponible"|"attente")=>noterRejeu(avant=>new Map(avant).set(x.id,etat));
    noter("attente");
    try{
      noter(await rejouer(x)?"rejeu":"indisponible");
      rafraichir(i=>i+1);
    }catch{noter("indisponible");}
  };
  const occupe=!!choisie&&attentes.has(choisie);
  const setAvis=(valeur:Avis|null,id=cible)=>{
    if(!id)return;
    setResultats(avant=>{
      const suite=new Map(avant);
      if(valeur)suite.set(id,valeur);else suite.delete(id);
      return suite;
    });
  };
  const commencer=(id:string)=>{
    if(enCours.current.has(id))return false;
    enCours.current.add(id);setAttentes(new Set(enCours.current));setAvis(null,id);
    noterVerdicts(avant=>{const suite=new Map(avant);suite.delete(id);return suite;});
    return true;
  };
  const terminer=(id:string)=>{
    enCours.current.delete(id);setAttentes(new Set(enCours.current));rafraichir(i=>i+1);
  };
  const [tick,rafraichir]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    let occupe=false;
    const charger=async()=>{
      if(occupe)return;occupe=true;
      try{
        const [l,j]=await Promise.all([apiAgentsPlanche.propositions(planche,c.signal),apiAgentsPlanche.journalPropositions(planche,c.signal)]);
        if(!c.signal.aborted){
          setListe(l);setJournal(j);setChoisie(id=>id&&(reprises.has(id)||l.some(x=>x.id===id))?id:null);
        }
      }catch{if(!c.signal.aborted)setListe([]);}
      finally{occupe=false;}
    };
    void charger();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void charger();},8000);
    return ()=>{window.clearInterval(timer);c.abort();};
  },[planche,tick,reprises]);
  const p=liste.find(x=>x.id===choisie);
  const reprise=p&&reprises.get(p.id);
  // Issue indéterminée : la réconciliation ne dépend ni du dessin local ni de l'échéance (seul le serveur tranche).
  const raison=p&&!p.indeterminee?p.perimee?"perimee":verifier(p):null;
  const [selection,selectionner]=useState("");
  const disponible=!!p&&!raison&&!p.indeterminee&&!!p.ensembles?.length&&!!selectionDisponible?.(p);
  const restant=p?.ensembles?.map(e=>e.indice).join(",");
  const element=p?.ensembles?.find(e=>String(e.indice)===selection);
  const empreinte=p?.empreinte,id=p?.id;
  const [masquee,masquer]=useState<string|null>(null);
  const couche=!!p&&!p.indeterminee&&!raison&&p.demande.script===undefined&&
    !!(p.bilan.crees.length||p.bilan.modifies.length||p.bilan.effaces.length);
  const visible=couche&&masquee!==empreinte;
  useEffect(()=>{
    if(p&&visible)surbrillance(p);else surbrillance(null);
    return ()=>surbrillance(null);
  // Le polling renvoie un nouvel objet à contenu égal sans perturber la sélection visuelle.
  },[id,empreinte,restant,raison,visible,surbrillance]); // eslint-disable-line react-hooks/exhaustive-deps
  const appliquerEnsemble=async(proposition:PropositionAgentLue,action:ChoixC5)=>{
    let verdict:VerdictC5|undefined;
    const adoption=await appliquer(proposition,{...action,surVerdict:v=>{verdict=v;}});
    // Le client ne transmet le verdict que pour le même dessin et la même
    // incarnation. Après confirmation, seule l’adoption locale peut être périmée.
    const confirme=action.choix==="accepter"&&(verdict==="partielle"||verdict==="appliquee");
    const r=adoption==="perimee"&&confirme?"conservee":adoption;
    if(r&&r!=="conservee"){setAvis(r,proposition.id);return r;}
    // Le résultat du serveur et la conservation locale peuvent coexister.
    const accepte=action.choix==="accepter";
    const etat=verdict==="partielle" ? verdict
      : r ?? (verdict==="attente" ? (accepte?"ensembleAccepte":"ensembleRefuse")
        : verdict ?? (accepte?"appliquee":"refusee"));
    noterVerdicts(avant=>new Map(avant).set(proposition.id,{
      nom:proposition.demande.proposition.nom,etat,dessinConserve:r==="conservee"&&etat==="partielle",
    }));
    return r;
  };
  const verifierIssue=async()=>{
    if(!p||!commencer(p.id))return;
    try{
      if(reprise){
        const r=await appliquerEnsemble(reprise.proposition,{...reprise.action,relire:true});
        if(r!=="indeterminee"&&r!=="indisponible")modifierReprises(avant=>{
          const suite=new Map(avant);suite.delete(p.id);return suite;
        });
        return;
      }
      const r=await reconcilier(p);setAvis(r);if(r==="appliquee"||r==="conservee")setChoisie(id=>id===p.id?null:id);}
    catch{setAvis("indisponible");}
    finally{terminer(p.id);}
  };
  const partiel=async(choix:ChoixC5["choix"])=>{
    if(!p||!element||!disponible||!commencer(p.id))return;
    selectionner("");
    const action={choix,indice:element.indice,decision:crypto.randomUUID()};
    try{
      const refus=await appliquerEnsemble(p,action);
      if(refus==="indeterminee")garder(p,action);

    }catch(e){
      if(e instanceof RefusAgents&&e.code==="indeterminee")garder(p,action);
      setAvis("indisponible");
    }
    finally{terminer(p.id);}
  };
  const decider=async(oui:boolean)=>{
    if(!p||p.fractionnee||(oui&&raison)||!commencer(p.id))return;
    try{
      if(oui){
        const refus=await appliquer(p);setAvis(refus??"appliquee");
        if(!refus)setChoisie(id=>id===p.id?null:id);
      }else{
        await apiAgentsPlanche.refuserProposition(planche,p);setAvis("refusee");setChoisie(id=>id===p.id?null:id);
      }
    }catch(e){setAvis(e instanceof RefusAgents&&(e.code==="perimee"||e.code==="portee")?e.code:"indisponible");}
    finally{terminer(p.id);}
  };
  return <section className="planche-agents-propositions" data-planche-agents-propositions>
    <h3>{t("planche.agents.proposition.titre")}</h3>
    {!liste.length&&<p>{t("planche.agents.proposition.vide")}</p>}
    {liste.map(x=><button key={x.id} type="button" aria-pressed={choisie===x.id} data-planche-agent-proposition={x.id} onClick={()=>{
      memoriser(x.id);selectionner("");setChoisie(x.id);
    }}>{x.demande.proposition.nom}</button>)}
    {p&&<article data-planche-agent-proposition-choisie={p.id}>
      <h4>{p.demande.proposition.nom}</h4>
      <section className="c3-dossier" data-c5-couche>
        <button type="button" disabled={!couche} aria-pressed={visible} onClick={()=>masquer(visible?p.empreinte:null)}>
          <Pictogramme picto={entreeOutil("intersection").pictogramme}/>{visible?"Masquer la couche proposée":"Afficher la couche proposée"}
        </button>
        <label>Ensemble indépendant<select disabled={!disponible||occupe} value={element?selection:""} onChange={e=>selectionner(e.target.value)}>
          <option value="">{p.ensembles?.length?"Choisir…":"Aucun ensemble vérifié"}</option>
          {p.ensembles?.map(e=><option key={e.indice} value={e.indice} translate="no">{e.indice+1} · {e.elements.join(", ")}</option>)}
        </select></label>
        <p>Une opération indivisible reste entière. Si le dessin a changé, vérifiez de nouveau la proposition avant toute décision.</p>
        {!p.ensembles?.length&&<p>Décision partielle non disponible côté serveur</p>}
        <button type="button" disabled={!disponible||!element||occupe} onClick={()=>void partiel("accepter")}>Accepter la sélection vérifiée</button>
        <button type="button" disabled={!disponible||!element||occupe} onClick={()=>void partiel("refuser")}>Refuser la sélection</button>
      </section>
      <p>{p.nomJeton} : {p.demande.demande}</p>
      <p>{t("planche.agents.proposition.version",{version:String(p.demande.versionBase)})}</p>
      <p>{t(`planche.agents.proposition.portee.${p.demande.portee.genre}`)} :
        {" "}{p.demande.portee.genre==="selection"?p.demande.portee.ids.join(", "):p.demande.portee.id}</p>
      <details open><summary>{t("planche.agents.proposition.hypotheses")}</summary>
        <ul>{p.demande.proposition.hypotheses.map((h,i)=><li key={i}>{h.texte} ({h.motif})</li>)}</ul>
      </details>
      {p.demande.script!==undefined?<pre data-planche-agent-script tabIndex={0} aria-label={t("planche.agents.script.source")}>{p.demande.script}</pre>:<dl>{(["crees","modifies","effaces"] as const).map(k=>
        <div key={k}><dt>{t(`planche.agents.proposition.${k}`)} : {p.bilan[k].length}</dt>
        <dd>{p.bilan[k].slice(0,150).map(id=><button type="button" disabled={!visible} key={id} onClick={()=>surbrillance(p,id)}>{id}</button>)}</dd></div>)}
      </dl>}
      {p.indeterminee&&!raison&&<p role="status" data-planche-agent-proposition-indeterminee>{reprise
        ?"Issue indéterminée. Le résultat de cette décision est indisponible. Vous pouvez le relire sans renvoyer la décision."
        :t("planche.agents.proposition.etat.indeterminee")}</p>}
      {raison&&<p role="alert" data-planche-agent-proposition-erreur={raison}>{t(`planche.agents.proposition.etat.${raison}`)}</p>}
      {!p.indeterminee&&<button type="button" disabled={occupe||p.fractionnee} onClick={()=>void decider(false)} data-planche-agent-proposition-refuser>{t("planche.agents.proposition.refuser")}</button>}
      {p.indeterminee?<button type="button" disabled={occupe} onClick={()=>void verifierIssue()} data-planche-agent-proposition-reconcilier>{reprise?"Relire la décision":t("planche.agents.proposition.reconcilier")}</button>:
      <button type="button" disabled={occupe||!!raison||p.fractionnee} onClick={()=>void decider(true)} data-planche-agent-proposition-accepter>{t(p.demande.script===undefined?"planche.agents.proposition.accepter":"planche.agents.script.accepter")}</button>}
    </article>}
    {avis&&!(reprise&&avis==="indeterminee")&&<p role="status" data-planche-agent-proposition-avis={avis}>{t(`planche.agents.proposition.etat.${avis}`)}</p>}
    {Array.from(verdicts,([identifiant,v])=><div key={identifiant} data-planche-verdict={identifiant}>
      <strong translate="no">{v.nom}</strong>
      {v.etat==="ensembleRefuse"||v.etat==="ensembleAccepte"
        ?<p role="status" data-avis-ensemble={identifiant}>{t(`planche.agents.proposition.etat.${v.etat}`)}</p>
        :<p role="status" data-planche-agent-proposition-avis={v.etat}>{t(`planche.agents.proposition.etat.${v.etat}`)}</p>}
      {v.dessinConserve&&<p role="status" data-planche-agent-proposition-avis="conservee">{t("planche.agents.proposition.etat.conservee")}</p>}
    </div>)}
    {journal.length>0&&<details data-planche-agent-proposition-journal><summary>{t("planche.agents.proposition.historique")}</summary>
      {journal.map(x=>{
        const retour=avisJournal.get(x.id);
        return <details key={x.id}><summary>{t("planche.agents.proposition.auteur")} : {x.demande.proposition.nom}</summary>
        <p>{x.demande.demande}</p><code>{x.empreinte}</code><pre>{x.demande.script??JSON.stringify(x.demande.proposition,null,2)}</pre>
        <button type="button" disabled={attentes.has(x.id)||retour==="attente"} onClick={()=>void rejouerEntree(x)}>{t("planche.agents.proposition.rejouer")}</button>
        {retour&&retour!=="attente"&&<p role="status" data-planche-agent-rejeu-avis={x.id}>{t(`planche.agents.proposition.etat.${retour}`)}</p>}
      </details>;})}
    </details>}
  </section>;
}
