import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { joindreReceptionParcours } from "./piece-parcours";

export function ReceptionParcours({envoi}:{envoi:string}) {
  const [ouvert,ouvrir]=useState(false);
  const [projet,choisirProjet]=useState("");
  const [etape,choisirEtape]=useState("");
  const [occupe,attendre]=useState(false);
  const [message,informer]=useState("");
  const projets=useQuery({queryKey:["studio05","projets-adoption"],enabled:ouvert,queryFn:api.listProjects});
  const etapes=useQuery({queryKey:["studio05","etapes-adoption",projet],enabled:ouvert && !!projet,queryFn:()=>api.listSteps(projet)});
  return <section><button type="button" aria-expanded={ouvert} onClick={()=>ouvrir(!ouvert)}>Joindre la référence à une étape Parcours</button>
    {ouvert && <fieldset disabled={occupe}><legend>Pièce de référence du projet</legend>
      <p>Les membres du projet pourront lire le lien. L’ouverture du manifeste exige les droits Studio 05.</p>
      <label>Projet destinataire<select value={projet} onChange={e=>{choisirProjet(e.target.value);choisirEtape("");informer("");}}>
        <option value="">Choisir un projet</option>{projets.data?.filter(p=>p.role==="editeur"||p.role==="proprietaire").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Étape destinataire<select value={etape} onChange={e=>{choisirEtape(e.target.value);informer("");}}>
        <option value="">Choisir une étape</option>{etapes.data?.map(e=><option key={e.number} value={e.number}>{e.number} · {e.title}</option>)}</select></label>
      <button type="button" disabled={!projet || !etape} onClick={async()=>{
        attendre(true);informer("");
        try {const piece=await joindreReceptionParcours(envoi,projet,Number(etape));informer(piece.name);}
        catch {informer("Ajout de la référence impossible.");}
        finally {attendre(false);}
      }}>Ajouter aux sources de l’étape</button>
      {(projets.isError || etapes.isError) && <p role="alert">Destination Parcours inaccessible.</p>}
      <p role="status">{message}</p>
    </fieldset>}
  </section>;
}
