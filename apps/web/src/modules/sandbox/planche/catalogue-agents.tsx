import { useId, useState } from "react";
import { CATALOGUE_AGENT,GROUPES_ACTIONS_NATIVES,estActionNative } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { SectionPliable } from "./section-pliable";
const OUTILS_LOCAUX=["booleens","scenes","debit","exports","controle"] as const;
const C=(cle:string)=>t(`planche.catalogue-agents.${cle}` as CleMessage);
const entree=(nom:string)=>C(`entree.${nom}`);
const normal=(x:string)=>x.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
function cherche(requete:string,chaine:string):boolean{
  const base=normal(chaine);
  return normal(requete).split(/\s+/u).every(m=>base.includes(m));
}

export function CatalogueAgents(){
  const id=useId();
  const [filtre,filtrer]=useState("");
  const groupes=new Map<string,typeof CATALOGUE_AGENT[number][]>();
  for(const a of CATALOGUE_AGENT){
    const cle=estActionNative(a.id)?GROUPES_ACTIONS_NATIVES[a.id]:"dessin";
    const titre=C(`action.${a.id}.titre`),effet=C(`action.${a.id}.effet`);
    if(!cherche(filtre,`${cle} ${a.id} ${titre} ${effet} ${C(`categorie.${cle}`)} ${a.parametres.map(p=>entree(p.nom)).join(" ")}`))continue;
    groupes.set(cle,[...(groupes.get(cle)??[]),a]);
  }
  const locaux=OUTILS_LOCAUX.filter(o=>cherche(filtre,`${o} ${C(`local.${o}.titre`)} ${C(`local.${o}.detail`)}`));
  return <div data-planche-catalogue-agents><SectionPliable nom="agents-catalogue" titre={C("resume")} resume={t("planche.catalogue-agents.nombre",{n:String(CATALOGUE_AGENT.length)})}>
    <p>{C("intro")}</p>
    <label htmlFor={id}>{C("rechercher")}</label>{" "}
    <input id={id} value={filtre} onChange={e=>filtrer(e.target.value)} type="search" />
    {!groupes.size&&!locaux.length&&<p role="status">{C("aucun")}</p>}
    {[...groupes].map(([cle,actions])=><section aria-label={C(`categorie.${cle}`)} key={cle}>
      <h4>{C(`categorie.${cle}`)}</h4>
      <ul>{actions.map(a=>{
        const titre=C(`action.${a.id}.titre`),effet=C(`action.${a.id}.effet`);
        return <li key={a.id} data-planche-catalogue-action={a.id}>
          <strong>{titre}</strong>{" "}<code>{a.id}</code>
          <p>{effet}</p>
          <ul>{a.parametres.map(p=><li key={p.nom}>{entree(p.nom)}{" "}
            {p.unite?<span>({p.unite==="m"?"m":C("degres")})</span>:null}
            {!p.requis?<span> · {C("facultatif")}</span>:null}</li>)}</ul>
        </li>;
      })}</ul>
    </section>)}
    {!!locaux.length&&<section aria-label={C("locaux")}>
      <h4>{C("locaux")}</h4>
      <ul>{locaux.map(o=><li key={o} data-planche-catalogue-local={o}><strong>{C(`local.${o}.titre`)}</strong> : {C(`local.${o}.detail`)}</li>)}</ul>
    </section>}
  </SectionPliable></div>;
}
