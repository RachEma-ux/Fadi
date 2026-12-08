import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { apiRequest } from "../../../lib/api";
import { classer, sensibilite, type Regle } from "./comparaison";

interface Zone { id: string; nom: string; nature: string; revision: number }
interface Couche { id: string; titre: string; typeGeometrie: string; version: { id: string; qualification: { etat: string } } }
interface Mesure {
  definition: {id: string; version: number; repere: string};
  provenance: {zoneId: string; revisionZone: number; coucheId: string; versionId: string; periode: string | null; empreinte: string};
  resultat: {etat:"mesure"; pourcentage:number; denominateurM2:number} | {etat:"indisponible"};
}
export function ComparaisonSites({criteres, poids, contraintes}: {criteres: string[]; poids: number[]; contraintes: boolean}) {
  const [zonesIds,setZones] = useState(["","",""]);
  const [couchesIds,setCouches] = useState(criteres.map(() => ""));
  const [sens,setSens] = useState<Regle["sens"][]>(criteres.map(() => "croissant"));
  const [minima,setMinima] = useState(criteres.map(() => ""));
  const [demande,setDemande] = useState("");
  const zones = useQuery({queryKey:["studio05","ratio","zones"],queryFn:({signal})=>apiRequest<{zones:Zone[]}>("/geodata/api/zones",{signal})});
  const couches = useQuery({queryKey:["studio05","ratio","catalogue"],queryFn:({signal})=>apiRequest<{couches:Couche[]}>("/geodata/api/catalogue",{signal})});
  const zz=zonesIds.map(id=>zones.data?.zones.find(z=>z.id===id && z.nature==="zone"));
  const eligibles=couches.data?.couches.filter(c=>c.typeGeometrie==="polygone" && c.version.qualification.etat==="qualifiee") ?? [];
  const cc=couchesIds.map(id=>eligibles.find(c=>c.id===id));
  const couples=zz.flatMap((zone,i)=>cc.flatMap((couche,j)=>zone && couche ? [{i,j,choix:{zoneId:zone.id, revisionZone:zone.revision,coucheId:couche.id,versionId:couche.version.id}}]:[]));
  const cle=JSON.stringify(couples);
  const active=demande===cle && !zones.isError && !couches.isError;
  const reponses=useQueries({queries:couples.map(({choix})=>({
    queryKey:["studio05","comparaison-ratio",choix], enabled:active, retry:false, gcTime:0,
    queryFn:({signal}:{signal:AbortSignal})=>apiRequest<Mesure>("/geodata/api/ratios-spatiaux",{method:"POST",body:JSON.stringify(choix),signal}),
  }))});
  const regles=criteres.map((_,i)=>({poids:poids[i]!,sens:sens[i]!,minimum:minima[i] ? Number(minima[i]) : null}));
  const scenarios=zz.flatMap((zone,i)=>zone ? [{id:"ABC"[i]!,valeurs:cc.map((_,j)=>{
    const index=couples.findIndex(c=>c.i===i && c.j===j), q=reponses[index], m=q?.data, c=couples[index]?.choix;
    if (!active || !c || q?.isFetching || q?.isError || !m || m.resultat.etat!=="mesure" ||
      m.provenance.zoneId!==c.zoneId || m.provenance.revisionZone!==c.revisionZone || m.provenance.coucheId!==c.coucheId ||
      m.provenance.versionId!==c.versionId || m.definition.id!=="emprise-couche-sur-perimetre" || m.definition.version!==1) return null;
    return m.resultat.pourcentage;
  })}] : []);
  const doublon = new Set(zonesIds.filter(Boolean)).size!==zonesIds.filter(Boolean).length;
  const scores=classer(scenarios,regles);
  const variations=sensibilite(scenarios,regles);
  const changer=(liste:string[],i:number,valeur:string)=>liste.map((x,k)=>k===i?valeur:x);
  return <section aria-label="Comparaison des variantes">
    <p>Choisissez un périmètre versionné par variante. Pour chaque critère utilisé, choisissez la couche dont l’emprise représente votre hypothèse. Les résultats décrivent uniquement ces emprises.</p>
    <div className="as-cards">{zonesIds.map((id,i)=><article key={i}><h3>Variante {"ABC"[i]}</h3><label>Périmètre <select value={id} onChange={e=>{setZones(changer(zonesIds,i,e.target.value));setDemande("");}}>
      <option value="">Choisir un périmètre</option>{zones.data?.zones.filter(z=>z.nature==="zone").map(z=><option key={z.id} value={z.id}>{z.nom} · r{z.revision}</option>)}
    </select></label></article>)}</div>
    <h2>Base de comparaison</h2>
    <p>Même couche, même version et même méthode par critère. Chaque pourcentage utilise la surface mesurée de sa variante. Le score normalisé est le pourcentage, ou son complément à 100 si une petite emprise est préférable.</p>
    {criteres.map((titre,i)=><fieldset key={titre}><legend>{titre}</legend>
      <label>Couche <select value={couchesIds[i]} onChange={e=>{setCouches(changer(couchesIds,i,e.target.value));setDemande("");}}><option value="">Aucune mesure</option>
        {eligibles.map(c=><option key={c.id} value={c.id}>{c.titre} · {c.version.id}</option>)}</select></label>
      <label>Sens <select value={sens[i]} onChange={e=>setSens(sens.map((v,k)=>k===i && e.target.value==="decroissant"?"decroissant":k===i?"croissant":v))}><option value="croissant">Plus élevé</option><option value="decroissant">Plus faible</option></select></label>
      {contraintes && <label>Minimum impératif du score normalisé <input type="number" min="0" max="100" value={minima[i]} onChange={e=>setMinima(changer(minima,i,e.target.value))}/></label>}
    </fieldset>)}
    {doublon && <p role="alert">Choisissez des périmètres distincts.</p>}
    {(zones.isError || couches.isError) && <p role="alert">Les entrées GeoData sont indisponibles.</p>}
    <button disabled={doublon || scenarios.length<2 || !cc.some(Boolean) || zones.isError || couches.isError} onClick={()=>{if(active) reponses.forEach(q=>void q.refetch());else setDemande(cle);}}>Comparer les mesures</button>
    {active && <div aria-live="polite"><h2>Résultats et sensibilité</h2>
      {reponses.some(q=>q.isFetching) ? <p>Mesures en cours…</p> : <>
        {scores.map(v=><article key={v.id}><h3>Variante {v.id}</h3>
          <p>{v.score===null?v.motif:`Score pondéré : ${v.score.toFixed(2)} / 100`}</p>
          <ul>{criteres.map((titre,j)=>{const i="ABC".indexOf(v.id);const val=scenarios.find(s=>s.id===v.id)?.valeurs[j];const m=reponses[couples.findIndex(c=>c.i===i&&c.j===j)]?.data;
            return <li key={titre}>{titre} · {val==null?"Indisponible":`${val.toFixed(2)} % · ${m?.definition.repere} · ${m?.provenance.periode ?? "période non déclarée"} · ${m?.provenance.empreinte}`}</li>;})}</ul></article>)}
        {scores.filter(v=>v.score!==null).length>=2 && (variations.length ? variations.map(v=><p key={v.i+"-"+v.j}>Transférer 5 points de {criteres[v.i]} vers {criteres[v.j]} fait passer la tête de {v.avant} à {v.apres || "aucune variante qualifiée"}.</p>) : <p>La tête du classement reste stable pour les transferts de cinq points testés.</p>)}
      </>}
    </div>}
  </section>;
}
