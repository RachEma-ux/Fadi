import { useEffect,useMemo,useRef,useState } from "react";
import { entreeOutil,type DesignationObjet } from "@parcours/sandbox-planche-model";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { t } from "../messages";
import { compterObjets,libelleObjet } from "./libelle-objet";
import { SectionPliable } from "./section-pliable";
import "./planche-c3-consultation.css";
import { apiAgentsPlanche,RefusAgents,type ChoixC5,type VerdictC5,type JournalPropositionAgent,type PropositionAgentLue } from "./agents-client";

type Refus="indeterminee"|"perimee"|"portee"|"indisponible";
export interface PropsPropositionsAgents {
  readonly planche:string;
  readonly revisionExterne?:number;
  readonly verifier:(p:PropositionAgentLue)=>Refus|null;
  readonly surbrillance:(p:PropositionAgentLue|null,element?:string)=>void;
  readonly selectionDisponible?:(p:PropositionAgentLue)=>boolean;
  /** Nom et type des objets de la proposition ; absent ou inconnu : « Objet n ». */
  readonly designer?:(p:PropositionAgentLue)=>(id:string)=>DesignationObjet|null;
  readonly appliquer:(p:PropositionAgentLue,selection?:ChoixC5)=>Promise<Refus|"conservee"|null>;
  readonly rejouer:(p:JournalPropositionAgent)=>Promise<boolean>;
  /** Issue indéterminée : vérifie seulement si l'acceptation précédente a été appliquée (contre-revue #767). */
  readonly reconcilier:(p:PropositionAgentLue)=>Promise<"appliquee"|"conservee"|"absente"|Refus>;
}
/** Nombre d'objets nommés un par un ; au-delà, un compte par type. */
const NOMMES=3;
const nombre=(cle:"hypotheses"|"historique",n:number)=>
  n===1?t(`planche.agents.proposition.${cle}.une`):t(`planche.agents.proposition.${cle}.nombre`,{n:String(n)});
/** « 2 ensembles acceptés, 1 refusé » : les deux comptes, même nuls. */
const resumePartielle=(x:NonNullable<JournalPropositionAgent["partielle"]>)=>
  t(x.acceptes>1?"planche.agents.proposition.partie.acceptes":"planche.agents.proposition.partie.accepte",{n:String(x.acceptes)})+", "+
  t(x.refuses>1?"planche.agents.proposition.partie.refuses":"planche.agents.proposition.partie.refuse",{n:String(x.refuses)});
export function PanneauPropositionsAgents({planche,verifier,surbrillance,selectionDisponible,designer,appliquer,rejouer,reconcilier,revisionExterne}:PropsPropositionsAgents){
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
  type Avis=Refus|"resteRefuse"|"appliquee"|"conservee"|"refusee"|"rejeu"|"absente";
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
  },[planche,tick,reprises,revisionExterne]);
  const p=liste.find(x=>x.id===choisie);
  const reprise=p&&reprises.get(p.id);
  // Issue indéterminée : la réconciliation ne dépend ni du dessin local ni de l'échéance (seul le serveur tranche).
  const raison=p&&!p.indeterminee?p.perimee?"perimee":verifier(p):null;
  const [selection,selectionner]=useState("");
  const disponible=!!p&&!raison&&!p.indeterminee&&!!p.ensembles?.length&&!!selectionDisponible?.(p);
  const restant=p?.ensembles?.map(e=>e.indice).join(",");
  const element=p?.ensembles?.find(e=>String(e.indice)===selection);
  const empreinte=p?.empreinte,id=p?.id;
  // Les noms suivent la proposition et son reliquat, pas chaque relecture périodique.
  const {nommer,compter}=useMemo(()=>{
    if(!p)return {nommer:(_:string)=>"",compter:(_:readonly string[])=>""};
    const trouver=designer?.(p),portee=p.demande.portee;
    const rangs=new Map([...new Set([...(portee.genre==="selection"?portee.ids:[]),...p.bilan.crees,...p.bilan.modifies,...p.bilan.effaces,
      ...(p.ensembles??[]).flatMap(e=>e.elements)])].map((x,i)=>[x,i+1]));
    return {nommer:(x:string)=>libelleObjet(trouver?.(x)??null,rangs.get(x)),
      compter:(ids:readonly string[])=>compterObjets(ids.map(x=>trouver?.(x)??null))};
  },[id,empreinte,restant,raison,designer]); // eslint-disable-line react-hooks/exhaustive-deps
  // Quelques objets se nomment ; au-delà, un compte par type suffit, le détail reste plié.
  const enumerer=(ids:readonly string[])=>ids.length>NOMMES?compter(ids):ids.map(nommer).join(", ");
  const boutons=(ids:readonly string[])=>ids.slice(0,150).map(id=><button type="button" disabled={!visible} key={id} translate="no" onClick={()=>surbrillance(p??null,id)}>{nommer(id)}</button>);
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
    if(!p||(oui&&(raison||p.fractionnee))||!commencer(p.id))return;
    try{
      if(oui){
        const refus=await appliquer(p);setAvis(refus??"appliquee");
        if(!refus)setChoisie(id=>id===p.id?null:id);
      }else{
        await apiAgentsPlanche.refuserProposition(planche,p);setAvis(p.fractionnee?"resteRefuse":"refusee");setChoisie(id=>id===p.id?null:id);
      }
    }catch(e){setAvis(e instanceof RefusAgents&&(e.code==="perimee"||e.code==="portee")?e.code:"indisponible");}
    finally{terminer(p.id);}
  };
  return <section className="planche-agents-propositions" data-planche-agents-propositions>
    <h3>{t("planche.agents.proposition.titre")}</h3>
    {!liste.length&&<p>{t("planche.agents.proposition.vide")}</p>}
    {liste.map(x=><button key={x.id} id={"proposition-"+x.id} type="button" aria-pressed={choisie===x.id} data-planche-agent-proposition={x.id} onClick={()=>{
      memoriser(x.id);selectionner("");setChoisie(x.id);
    }}><span translate="no">{x.demande.proposition.nom}</span></button>)}
    {p&&<article data-planche-agent-proposition-choisie={p.id} aria-labelledby={"proposition-"+p.id}>
      <section className="c3-dossier" data-c5-couche>
        <button type="button" disabled={!couche} aria-pressed={visible} onClick={()=>masquer(visible?p.empreinte:null)}>
          <Pictogramme picto={entreeOutil("intersection").pictogramme}/>{visible?"Masquer la couche proposée":"Afficher la couche proposée"}
        </button>
        <label>Ensemble indépendant<select disabled={!disponible||occupe} value={element?selection:""} onChange={e=>selectionner(e.target.value)}>
          <option value="">{p.ensembles?.length?"Choisir…":p.preuve==="en-cours"?"Vérification en cours…":"Aucun ensemble vérifié"}</option>
          {p.ensembles?.map(e=><option key={e.indice} value={e.indice} translate="no">{t("planche.agents.proposition.ensemble",{n:String(e.indice+1),objets:enumerer(e.elements)})}</option>)}
        </select></label>
        <p>Une opération indivisible reste entière. Si le dessin a changé, vérifiez de nouveau la proposition avant toute décision.</p>
        {!raison&&!p.indeterminee&&!p.ensembles?.length&&<p role="status" data-c5-preuve={p.preuve??"indivisible"}>{t(`planche.agents.proposition.preuve.${p.preuve==="en-cours"||p.preuve==="trop-longue"?p.preuve:"indivisible"}`)}</p>}
        <button type="button" disabled={!disponible||!element||occupe} onClick={()=>void partiel("accepter")}>Accepter la sélection vérifiée</button>
        <button type="button" disabled={!disponible||!element||occupe} onClick={()=>void partiel("refuser")}>Refuser la sélection</button>
      </section>
      <p translate="no">{p.nomJeton} : {p.demande.demande}</p>
      <p>{t("planche.agents.proposition.version",{version:String(p.demande.versionBase)})}</p>
      <p>{t(`planche.agents.proposition.portee.${p.demande.portee.genre}`)} :
        {" "}<span translate="no">{enumerer(p.demande.portee.genre==="selection"?p.demande.portee.ids:[p.demande.portee.id])}</span></p>
      <SectionPliable nom="hypotheses-agent" titre={t("planche.agents.proposition.hypotheses")}
        resume={nombre("hypotheses",p.demande.proposition.hypotheses.length)}>
        <ul translate="no">{p.demande.proposition.hypotheses.map((h,i)=><li key={i}>{h.texte} ({h.motif})</li>)}</ul>
      </SectionPliable>
      {p.demande.script!==undefined?<pre data-planche-agent-script tabIndex={0} aria-label={t("planche.agents.script.source")}>{p.demande.script}</pre>:<dl>{(["crees","modifies","effaces"] as const).map(k=>
        <div key={k}><dt>{t(`planche.agents.proposition.${k}`)} : {p.bilan[k].length}</dt>
        <dd>{p.bilan[k].length>NOMMES
          ?<SectionPliable nom={`objets-${k}`} titre={t("planche.agents.proposition.detail")} resume={<span translate="no">{compter(p.bilan[k])}</span>}>{boutons(p.bilan[k])}</SectionPliable>
          :boutons(p.bilan[k])}</dd></div>)}
      </dl>}
      <SectionPliable nom="references-proposition" titre={t("planche.agents.proposition.references")} resume={t("planche.agents.proposition.references.resume")}>
        <p>{t("planche.agents.proposition.empreinte")} : <code translate="no">{p.empreinte}</code></p>
        <ul className="planche-agents-references" translate="no">{[...new Set([...(p.demande.portee.genre==="selection"?p.demande.portee.ids:[]),
          ...p.bilan.crees,...p.bilan.modifies,...p.bilan.effaces])].slice(0,150).map(x=><li key={x}>{nommer(x)} : <code>{x}</code></li>)}
          {p.demande.portee.genre!=="selection"&&<li><code>{p.demande.portee.id}</code></li>}</ul>
      </SectionPliable>
      {p.indeterminee&&!raison&&<p role="status" data-planche-agent-proposition-indeterminee>{reprise
        ?"Issue indéterminée. Le résultat de cette décision est indisponible. Vous pouvez le relire sans renvoyer la décision."
        :t("planche.agents.proposition.etat.indeterminee")}</p>}
      {raison&&<p role="alert" data-planche-agent-proposition-erreur={raison}>{t(`planche.agents.proposition.etat.${raison}`)}</p>}
      {!p.indeterminee&&<button type="button" disabled={occupe} onClick={()=>void decider(false)} data-planche-agent-proposition-refuser>{t(p.fractionnee?"planche.agents.proposition.refuserReste":"planche.agents.proposition.refuser")}</button>}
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
    {journal.length>0&&<div data-planche-agent-proposition-journal><SectionPliable nom="journal-agent"
      titre={t("planche.agents.proposition.historique")} resume={nombre("historique",journal.length)}>
      {journal.map(x=>{
        const retour=avisJournal.get(x.id);
        return <div key={x.id} data-planche-journal-entree={x.id}><SectionPliable nom={`journal-${x.id}`}
          titre={<span translate="no">{x.demande.proposition.nom}</span>} resume={x.partielle?resumePartielle(x.partielle):t("planche.agents.proposition.auteur")}>
        <p translate="no">{x.demande.demande}</p>
        <SectionPliable nom={`references-${x.id}`} titre={t("planche.agents.proposition.references")} resume={t("planche.agents.proposition.references.resume")}>
          <p>{t("planche.agents.proposition.empreinte")} : <code translate="no">{x.empreinte}</code></p>
          <p>{t("planche.agents.proposition.contenu")}</p>
          <pre translate="no">{x.demande.script??JSON.stringify(x.demande.proposition,null,2)}</pre>
        </SectionPliable>
        {!x.partielle&&<button type="button" disabled={attentes.has(x.id)||retour==="attente"} onClick={()=>void rejouerEntree(x)}>{t("planche.agents.proposition.rejouer")}</button>}
        {retour&&retour!=="attente"&&<p role="status" data-planche-agent-rejeu-avis={x.id}>{t(`planche.agents.proposition.etat.${retour}`)}</p>}
      </SectionPliable></div>;})}
    </SectionPliable></div>}
  </section>;
}
