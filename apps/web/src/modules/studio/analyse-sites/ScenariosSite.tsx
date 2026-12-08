import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError, apiRequest } from "../../../lib/api";

interface Source { id: string; nom: string; revision: string }
interface Recu { id:string; producteur:string; source_id:string; revision_source:string; revision_etude:number; objet_id:string }
export function ScenariosSite({ etude, modifie }: { etude: {id:string;revision:number}; modifie:boolean }) {
  const [producteur, choisirProducteur] = useState("00");
  const [id, choisirSource] = useState("");
  const [objet, choisirObjet] = useState("");
  const [attente, patienter] = useState(false);
  const [message, informer] = useState("");
  const base = "/studio05/api";
  const adresse = base + "/scenario-sources/" + producteur;
  const destination = base + "/studies/" + encodeURIComponent(etude.id) + "/scenarios";
  const sources = useQuery({queryKey:["studio05","scenarios",producteur],queryFn:({signal})=>apiRequest<{sources:Source[]}>(adresse,{signal})});
  const selection = useQuery({queryKey:["studio05","scenarios",producteur,id],enabled:!!id,queryFn:({signal})=>
    apiRequest<{revision:string;objets:string[]}>(adresse + "/" + encodeURIComponent(id),{signal})});
  const recus = useQuery({queryKey:["studio05","scenarios-etude",etude.id],queryFn:({signal})=>apiRequest<{scenarios:Recu[]}>(destination,{signal})});
  async function retenir() {
    if (!selection.data || !objet || modifie || attente) return;
    patienter(true);
    try {
      await apiRequest(destination,{method:"POST",body:JSON.stringify({revisionEtude:etude.revision,producteur,sourceId:id,
        revisionSource:selection.data.revision,objetId:objet})});
      await recus.refetch(); informer("Segment rattaché à la révision enregistrée.");
    } catch(e) {
      if (e instanceof ApiError && e.status === 409) {
        choisirObjet(""); void selection.refetch(); informer("Révision modifiée. Vérifiez la source et rouvrez l’étude avant de confirmer.");
      } else informer("Rattachement impossible. Vérifiez les droits sur l’étude et la source.");
    } finally {patienter(false);}
  }
  return <fieldset disabled={attente}><legend>Scénarios de site</legend>
    <label>Producteur <select value={producteur} onChange={e=>{choisirProducteur(e.target.value); choisirSource(""); choisirObjet(""); informer("");}}>
      <option value="00">00 · Sandbox</option><option value="01">01 · Dessin et modélisation</option>
    </select></label>
    <label>Source <select value={id} onChange={e=>{choisirSource(e.target.value); choisirObjet(""); informer("");}}>
      <option value="">Choisir une source</option>{sources.data?.sources.map(s=><option key={s.id} value={s.id}>{s.nom} · {s.revision}</option>)}
    </select></label>
    <label>Segment physique <select value={objet} onChange={e=>choisirObjet(e.target.value)}>
      <option value="">Choisir un segment</option>{selection.data?.objets.map(o=><option key={o} value={o}>{o}</option>)}
    </select></label>
    {selection.data?.objets.length === 0 && <p>Aucun segment pris en charge dans cette source.</p>}
    {(sources.isError || selection.isError || recus.isError) && <p role="alert">Lecture des scénarios indisponible.</p>}
    <button type="button" disabled={!objet || modifie} onClick={()=>void retenir()}>Rattacher le segment à l’étude r{etude.revision}</button>
    {modifie && <p>Enregistrez le brouillon avant de rattacher un scénario.</p>}
    <p role="status">{message}</p>
    <ul>{recus.data?.scenarios.map(s=><li key={s.id}>Étude r{s.revision_etude} · {s.producteur} · {s.source_id} · {s.revision_source} · {s.objet_id}</li>)}</ul>
  </fieldset>;
}
