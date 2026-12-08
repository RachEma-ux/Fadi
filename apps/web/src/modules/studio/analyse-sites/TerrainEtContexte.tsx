import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { SITE_OBSERVATION_LABELS } from "@parcours/domain-model";
import { listerSites, lireSite } from "../../../lib/sites/client";
import { lireGeo } from "./Globe";
import type { Reference } from "./configuration";
import { retenirPerimetre, referencePerimetre, demanderProfil, lirePerimetre, profilQualifie, surfacesParcelle, type ZoneEtude } from "./contexte-terrain";

function Profil() {
  const [coupe, choisir] = useState<{ ligne: [number, number][]; pas: number } | null>(null);
  const q = useQuery({ queryKey: ["studio05-contexte-prive", "profil", coupe], enabled: !!coupe,
    queryFn: ({ signal }) => demanderProfil(coupe!.ligne, coupe!.pas, signal), retry: false, gcTime: 0 });
  function soumettre(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const champs = new FormData(e.currentTarget);
    const nombre = (nom: string) => Number(champs.get(nom));
    choisir({ ligne: [[nombre("lon1"), nombre("lat1")], [nombre("lon2"), nombre("lat2")]], pas: nombre("pas") });
  }
  return <article>
    <h3>Profil du terrain naturel</h3>
    <form onSubmit={soumettre} onChange={() => choisir(null)}>
      {["Départ WGS 84", "Arrivée WGS 84"].map((libelle, i) => <fieldset key={libelle}>
        <legend>{libelle}</legend>
        <label>Longitude <input name={"lon" + (i + 1)} type="number" min="-180" max="180" step="any" required /></label>
        <label>Latitude <input name={"lat" + (i + 1)} type="number" min="-90" max="90" step="any" required /></label>
      </fieldset>)}
      <label>Pas d’échantillonnage (m) <input name="pas" type="number" min="0.05" max="10000" step="any" required /></label>
      <button type="submit">Lire le profil</button>
    </form>
    {coupe && q.isPending && <p role="status">Chargement du profil…</p>}
    {q.isError && <p role="alert">Profil indisponible.</p>}
    {coupe && !q.isError && q.data && <>
      <p>{q.data.chainage}</p>
      <ul>{q.data.sources.map(s => <li key={s.versionId}>{s.titre} · {s.versionId} · {s.attribution} · {s.pas.metres} m</li>)}</ul>
      {q.data.referencesEcartees.length > 0 && <p>Références verticales écartées <span>{q.data.referencesEcartees.join(", ")}</span></p>}
      <div style={{ maxHeight: "22rem", overflow: "auto" }} tabIndex={0}>
        <table><thead><tr><th>Chaînage (m)</th><th>Altitude (m)</th><th>Pente (%)</th><th>Référence verticale</th><th>Version source</th></tr></thead>
          <tbody>{profilQualifie(q.data).map((p, i) => <tr key={i}><td>{p.chainage.toFixed(1)}</td>
            <td>{p.altitude ?? "NoData"} {p.interpolee && <small>interpolée</small>}</td><td>{p.pente?.toFixed(2) ?? "—"}</td><td>{p.reference ?? "—"}</td><td>{p.source ?? "—"}</td></tr>)}</tbody></table>
      </div>
    </>}
  </article>;
}

const roles = { "zone-etude": "Zone d’étude", contexte: "Contexte", comparaison: "Zone de comparaison" } as const;
interface ChoixEtude { references: Reference[]; onChange: (references: Reference[]) => void }
function Perimetres({ references, onChange }: ChoixEtude) {
  const [selection, choisir] = useState<string | null>(null);
  const [role, definir] = useState<keyof typeof roles>("zone-etude");
  const q = useQuery({ queryKey: ["studio05-contexte-prive", "zones-geodata"], queryFn: ({ signal }) => lireGeo<{ zones: ZoneEtude[] }>("zones", signal), gcTime: 0 });
  const zones = q.data?.zones.filter(z => z.nature === "zone") ?? [];
  const retenu = referencePerimetre(references, role);
  const id = selection ?? retenu?.id ?? "";
  const zone = zones.find(z => z.id === id);
  const p = zone && lirePerimetre(zone, role);
  return <article><h3>Périmètre GeoData</h3>
    {retenu && !q.isPending && !zones.some(z => z.id === retenu.id && z.revision === retenu.revision) &&
      <p role="alert">La révision retenue est indisponible.</p>}
    {q.isPending ? <p>Chargement…</p> : q.isError ? <p role="alert">Zones indisponibles.</p> :
      zones.length === 0 ? <p>Aucune zone enregistrée.</p> : <>
        <label>Zone <select value={id} onChange={e => choisir(e.target.value)}><option value="">Choisir une zone</option>
          {zones.map(z => <option key={z.id} value={z.id}>{z.nom}</option>)}</select></label>
        <label>Rôle à examiner <select value={role} onChange={e => { definir(e.target.value as keyof typeof roles); choisir(null); }}>
          {Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {zone && p && <><p>{roles[p.role]} · {p.geometrie.type} · EPSG:4326 · {p.provenance} · {p.id} / {p.revision}</p>
          <p>Surface géodésique mesurée (m²) <strong>{p.surfaceMesureeM2 ?? "—"}</strong></p><small>{p.methode}</small>
          <button disabled={retenu?.id === zone.id && retenu.revision === zone.revision}
            onClick={() => onChange(retenirPerimetre(references, role, zone))}>Retenir cette révision</button></>}
        {zone && !p && <p role="alert">Géométrie ou repère incompatible.</p>}
      </>}
  </article>;
}

function ContexteSite({ famille, references, onChange }: ChoixEtude & { famille: number }) {
  const retenu = referencePerimetre(references, "parcelle-juridique");
  const [selection, choisir] = useState<string | null>(null);
  const id = selection ?? retenu?.id ?? "";
  const liste = useQuery({ queryKey: ["studio05-contexte-prive", "sites"], queryFn: () => listerSites(), gcTime: 0 });
  const q = useQuery({ queryKey: ["studio05-contexte-prive", "site", id], enabled: !!id, queryFn: () => lireSite(id), gcTime: 0 });
  const s = q.isError || liste.isError ? undefined : q.data;
  const aire = s?.parcelle && surfacesParcelle(s.parcelle);
  return <article><h3>Site de référence</h3>
    {liste.isPending ? <p>Chargement…</p> : liste.isError ? <p role="alert">Sites indisponibles.</p> : <>
      <label>Site <select value={id} onChange={e => choisir(e.target.value)}>
        <option value="">Choisir un site</option>{liste.data.map(v => <option key={v.id} value={v.id}>{v.nom}</option>)}
      </select></label>
      {!liste.data.length && <p>Aucun site enregistré.</p>}
    </>}
    {id && q.isPending && <p>Chargement…</p>}{q.isError && <p role="alert">Site indisponible.</p>}
    {retenu && !liste.isPending && !liste.data?.some(site => site.id === retenu.id && site.revision === retenu.revision) &&
      <p role="alert">La révision retenue est indisponible.</p>}
    {s && <><p>{s.id} / {s.revision}</p>
      {famille === 1 ? aire ? <><h4>Parcelle juridique</h4><p>Surface de référence (m²) <strong>{aire.referenceM2 ?? "—"}</strong></p>
        <p>Surface plane mesurée (m²) <strong>{aire.mesureeM2 ?? "—"}</strong></p><small>{aire.crs} · {aire.source}</small>
        <button disabled={retenu?.id === s.id && retenu.revision === s.revision}
          onClick={() => onChange(retenirPerimetre(references, "parcelle-juridique", { ...s, nom: s.fiche.nom }))}>Retenir cette révision</button></> : <p>Parcelle non renseignée.</p>
        : <><h4>Observations déclarées</h4>
          <p>{SITE_OBSERVATION_LABELS.frontContext.find(([v]) => v === s.observations.frontContext)?.[1]} · {SITE_OBSERVATION_LABELS.backContext.find(([v]) => v === s.observations.backContext)?.[1]}</p>
          <p>{s.observations.note}</p><p>{s.observations.source || "Source non renseignée"} · {s.observations.observedAt || "Date non renseignée"}</p>
          <p>{famille === 3 ? "Hauteurs et volumes non évalués." : "Répartition des usages non évaluée."}</p></>}
    </>}
  </article>;
}

export function TerrainEtContexte({ famille, ...choix }: ChoixEtude & { famille: number }) {
  if (famille === 2) return <Profil />;
  return <>{famille === 1 && <Perimetres {...choix} />}<ContexteSite famille={famille} {...choix} /></>;
}
