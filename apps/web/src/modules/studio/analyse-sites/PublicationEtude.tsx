import { ReceptionParcours } from "./ReceptionParcours";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../../lib/api";

const base = "/studio05/api";
const poster = <T,>(path: string, body: object) => apiRequest<T>(base+path,{method:"POST",body:JSON.stringify(body)});
interface Apercu {
  empreinte:string;
  rapport:{ mesures?:{scenario:string;critere:number;valeur:number;surfaceM2:number;zone:string;revisionZone:number;couche:string;source:{id:string;empreinte:string;licence:string;attribution:string}}[]; titre:string; revision:number; auteur:string; contexte:string[]; sources:{id:string;titre:string;attribution:string;empreinte:string;licence:string}[]; recit:string[]; limites:string[] };
}
function Revue({etude,revision}:{etude:string;revision:number}) {
  const [options,changer]=useState({contexte:true,sources:true,recit:true});
  const [publication,publier]=useState("");
  const [message,informer]=useState("");
  const [occupe,attendre]=useState(false);
  const [envoi,choisirEnvoi]=useState("");
  const [destinataire,destiner]=useState("");
  const [module,cibler]=useState("06");
  const apercu=useQuery({queryKey:["studio05","apercu",etude,revision,options],queryFn:()=>poster<Apercu>("/rapports/apercu",{etude,revision,options}),staleTime:0});
  async function agir(action:()=>Promise<void>) {
    attendre(true);informer("");
    try { await action(); } catch { informer("Opération refusée. Vérifiez les droits et relisez la révision."); }
    finally { attendre(false); }
  }
  const r=apercu.data?.rapport;
  return <fieldset disabled={occupe}><legend>Sections du rapport</legend>
    {(["contexte","sources","recit"] as const).map((k,i)=><label key={k}><input type="checkbox" checked={options[k]} onChange={e=>{changer({...options,[k]:e.target.checked});publier("");choisirEnvoi("");informer("");}}/>{["Contexte","Sources","Récit"][i]}</label>)}
    <label><input type="checkbox" checked disabled/>Limites</label>
    {apercu.isError && <p role="alert">La révision est inaccessible.</p>}
    {r && <article className="as-paper as-apercu-publication"><h2>{r.titre}</h2><p>{r.auteur} · r{r.revision}</p>{r.contexte.map((s,i)=><p key={i}>{s}</p>)}
      {r.sources.map(s=><p key={s.id}>{s.titre} · {s.id} · {s.empreinte} · {s.licence} · {s.attribution}</p>)}
      {r.mesures?.map(m=><section key={m.scenario+"/"+m.critere}><h3>{m.scenario} · {m.critere}</h3><p>{m.valeur.toFixed(2)} %</p>
        <table><tbody><tr><th>Couverture</th><td>{m.valeur.toFixed(2)} %</td></tr><tr><th>Surface mesurée</th><td>{m.surfaceM2.toFixed(2)} m²</td></tr></tbody></table>
        <figure><meter min={0} max={100} value={m.valeur}/><figcaption>{m.valeur.toFixed(2)} %</figcaption></figure>
        <p>{m.zone} · r{m.revisionZone} · {m.couche} · {m.source.id} · {m.source.empreinte} · {m.source.licence} · {m.source.attribution} · EPSG:6933</p></section>)}
      {r.recit.map((s,i)=><p key={i}>{s}</p>)}<h3>Limites</h3>{r.limites.map(s=><p key={s}>{s}</p>)}</article>}
    <button type="button" disabled={!apercu.data || apercu.isFetching} onClick={()=>void agir(async()=>{
      const p=await poster<{id:string}>("/publications",{etude,revision,options,revue:apercu.data!.empreinte});publier(p.id);
    })}>Publier la révision relue</button>
    {publication && <div><a href={base+"/publications/"+publication+"/rapport.html"}>Télécharger le rapport HTML</a>
      <a href={base+"/publications/"+publication+"/imprimer"} target="_blank" rel="noreferrer">Ouvrir pour impression ou PDF</a>
      <a href={base+"/publications/"+publication+"/manifeste"}>Manifeste de publication</a>
      <label>Compte destinataire<input value={destinataire} onChange={e=>destiner(e.target.value)}/></label>
      <label>Module destinataire<select value={module} onChange={e=>cibler(e.target.value)}>{["06","Parcours","00/01","04"].map(s=><option key={s}>{s}</option>)}</select></label>
      <button type="button" disabled={!destinataire.trim()} onClick={()=>void agir(async()=>{
        const e=await poster<{id:string;recu_le:string|null}>("/publications/"+publication+"/transmissions",{destinataire:destinataire.trim(),module});choisirEnvoi(e.id);informer(e.recu_le?"Réception confirmée.":"Transmission enregistrée, en attente du destinataire.");
      })}>Transmettre au compte</button>{envoi && <a href={base+"/transmissions/"+envoi+"/manifeste"}>Manifeste de transmission</a>}</div>}
    <p role="status">{message}</p>
  </fieldset>;
}
export function PublicationEtude() {
  const [etude,choisir]=useState("");
  const [erreur,signaler]=useState(false);
  const liste=useQuery({queryKey:["studio05","studies"],queryFn:()=>apiRequest<{studies:{id:string;revision:number;nom:string}[]}>(base+"/studies")});
  const boite=useQuery({queryKey:["studio05","transmissions"],queryFn:()=>apiRequest<{envois:{id:string;publication:string;module:string;recu_le:string|null}[]}>(base+"/transmissions")});
  const selection=liste.data?.studies.find(v=>v.id===etude);
  return <section><h2>Publication et transmission</h2><label>Révision à relire<select value={etude} onChange={e=>choisir(e.target.value)}><option value="">Choisir une étude</option>
    {liste.data?.studies.map(v=><option key={v.id} value={v.id}>{v.nom} · r{v.revision}</option>)}</select></label>
    {selection && <Revue key={etude+"/"+selection.revision} etude={etude} revision={selection.revision}/>}
    {boite.data?.envois.map(e=><div key={e.id}><p>{e.module} · {e.publication} <a href={base+"/transmissions/"+e.id+"/manifeste"}>Manifeste de transmission</a> {e.recu_le?<a href={base+"/publications/"+e.publication+"/rapport.html"}>Télécharger le rapport HTML</a>:
      <button type="button" onClick={async()=>{try{await poster("/transmissions/"+e.id+"/reception",{});signaler(false);await boite.refetch();}catch{signaler(true);}}}>Accuser réception</button>}</p>{e.recu_le && e.module==="Parcours" && <ReceptionParcours envoi={e.id}/>}</div>)}
    {(erreur || boite.isError || liste.isError) && <p role="alert">Les données de publication sont indisponibles.</p>}
  </section>;
}
