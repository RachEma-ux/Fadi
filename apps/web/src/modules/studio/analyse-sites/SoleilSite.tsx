import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listerSites, lireSite, type SiteOuvert } from "../../../lib/sites/client";
import { courseSite, instantsCivils } from "./soleil";

export function SoleilSite({ exposition }: { exposition: boolean }) {
  const [id, choisir] = useState("");
  const sites = useQuery({queryKey:["studio05-contexte-prive","sites"],queryFn:()=>listerSites(),gcTime:0});
  const site = useQuery({queryKey:["studio05-contexte-prive","site",id],queryFn:()=>lireSite(id),enabled:!!id,gcTime:0});
  return <section><label>Emplacement de calcul<select value={id} onChange={e=>choisir(e.target.value)}>
    <option value="">Coordonnées saisies</option>
    {sites.data?.map(s=><option key={s.id} value={s.id}>{s.nom}</option>)}</select></label>
    {(!id || site.data?.position)
      ? <ParametresSoleil key={id+":"+site.data?.revision} site={id ? site.data : undefined} exposition={exposition}/>
      : <p>Position du site indisponible.</p>}
  </section>;
}

function ParametresSoleil({site, exposition}: {site?: SiteOuvert; exposition:boolean}) {
  const [lieu,setLieu] = useState({latitude:site?.position ? String(site.position.latitude) : "",
    longitude:site?.position ? String(site.position.longitude) : "",nord:"0"});
  const [civil,setCivil] = useState("");
  const [zone,setZone] = useState("UTC");
  const [resultat,setResultat] = useState<ReturnType<typeof courseSite> | null>(null);
  const [erreur,setErreur] = useState(false);
  const effacer = () => { setResultat(null); setErreur(false); };
  return <article><form onSubmit={e=>{
    e.preventDefault();
    const instants=instantsCivils(civil,zone);
    if(instants.length!==1){setErreur(true);return;}
    const t=instants[0]!;
    setResultat(courseSite({latitude:Number(lieu.latitude),longitude:Number(lieu.longitude),nord:Number(lieu.nord),reference:site?.position ? {id:site.id,revision:site.revision,source:site.position.source,hypothese:site.position.hypothese} : undefined},t,t+3600000,10));
  }}>
    {(["latitude","longitude","nord"] as const).map((cle,i)=><label key={cle}>
      {["Latitude WGS84 (°)","Longitude WGS84 (°)","Nord du modèle (°)"][i]}
      <input type="number" readOnly={!!site && cle!=="nord"} required step="any" min={-[90,180,360][i]!} max={[90,180,360][i]}
        value={lieu[cle]} onChange={e=>{effacer();setLieu({...lieu,[cle]:e.target.value});}}/></label>)}
    <label>Date et heure civiles<input required type="datetime-local" value={civil}
      onChange={e=>{effacer();setCivil(e.target.value);}}/></label>
    <label>Fuseau IANA<input required value={zone} onChange={e=>{effacer();setZone(e.target.value);}}/></label>
    <button>Calculer la trajectoire sur une heure</button>
  </form>
  {erreur && <p role="alert">Date, heure ou fuseau invalide ou ambigu. Précisez l’instant en UTC.</p>}
  {resultat && <section aria-live="polite"><p>{resultat.methode} · {new Date(resultat.provenance.debut).toISOString()}</p>
    {site?.position && <p>{site.id} · r{site.revision} · {site.position.source} · {site.position.hypothese ? "Hypothèse" : "Position du site"}</p>}
    <p>Hauteur géométrique / azimut vrai (°) · {resultat.position.hauteur.toFixed(2)} / {resultat.position.azimut.toFixed(2)}</p>
    <table><caption>Trajectoire échantillonnée au milieu de chaque intervalle de dix minutes</caption>
      <thead><tr><th>UTC</th><th>Hauteur (°)</th><th>Azimut (°)</th></tr></thead>
      <tbody>{resultat.points.map(p=><tr key={p.utc}><td>{new Date(p.utc).toISOString().slice(11,16)}</td>
      <td>{p.hauteur.toFixed(2)}</td><td>{p.azimut.toFixed(2)}</td></tr>)}</tbody></table></section>}
  {exposition && <p>Durée d’exposition indisponible sans obstacles et récepteur référencés. Irradiation indisponible sans méthode énergétique.</p>}
  </article>;
}
