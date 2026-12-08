import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

interface Zone { id: string; nom: string; nature: string; revision: number }
interface Couche { id: string; titre: string; typeGeometrie: string; version: { id: string; qualification: { etat: string } } }
interface Choix { zoneId: string; revisionZone: number; coucheId: string; versionId: string }
interface Mesure {
  resultat: { etat: "mesure"; numerateurM2: number; denominateurM2: number; nonClasseM2: number; pourcentage: number }
    | { etat: "indisponible"; motif: string; refuses?: number };
  definition: { id: string; version: number; repere: string; arrondiAffichage: number };
  provenance: Choix & { sourceId: string; empreinte: string; periode: string | null };
}
async function lire<T>(path: string, signal: AbortSignal, choix?: Choix): Promise<T> {
  const reponse = await fetch("/geodata/api/" + path, {
    credentials: "include", signal, ...(choix && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(choix) }),
  });
  if (!reponse.ok) throw Error(String(reponse.status));
  return reponse.json();
}

export default function RatiosSpatiaux() {
  const [zoneId, zone] = useState(""), [coucheId, couche] = useState("");
  const [demande, calculer] = useState<Choix | null>(null);
  const zones = useQuery({ queryKey: ["studio05", "ratio", "zones"], queryFn: ({ signal }) => lire<{ zones: Zone[] }>("zones", signal) });
  const couches = useQuery({ queryKey: ["studio05", "ratio", "catalogue"], queryFn: ({ signal }) => lire<{ couches: Couche[] }>("catalogue", signal) });
  const z = zones.data?.zones.find(item => item.id === zoneId && item.nature === "zone");
  const eligibles = couches.data?.couches.filter(item => item.typeGeometrie === "polygone" && item.version.qualification.etat === "qualifiee") ?? [];
  const c = eligibles.find(item => item.id === coucheId);
  const choix = z && c ? { zoneId, revisionZone: z.revision, coucheId, versionId: c.version.id } : null;
  const active = !!demande && !!choix && choix.zoneId === demande.zoneId && choix.coucheId === demande.coucheId
    && choix.revisionZone === demande.revisionZone && choix.versionId === demande.versionId;
  const mesure = useQuery({
    queryKey: ["studio05", "ratio", demande], enabled: active, retry: false, refetchOnWindowFocus: false, gcTime: 0,
    queryFn: ({ signal }) => lire<Mesure>("ratios-spatiaux", signal, demande!),
  });
  const resultat = active && !mesure.isFetching && !mesure.isError ? mesure.data : undefined;
  const format = new Intl.NumberFormat(document.documentElement.lang || "fr", { maximumFractionDigits: resultat?.definition.arrondiAffichage ?? 2 });
  return <article>
    <h3>Emprise d’une couche dans le périmètre</h3>
    <p>Les polygones qui se recouvrent comptent une seule fois. Le reste du périmètre demeure non classé.</p>
    <label>Périmètre de mesure<select value={zoneId} onChange={e => { zone(e.target.value); calculer(null); }}>
      <option value="">Choisir une zone</option>
      {zones.data?.zones.filter(item => item.nature === "zone").map(item => <option key={item.id} value={item.id} translate="no">{item.nom}</option>)}
    </select></label>
    <label>Couche polygonale qualifiée<select value={coucheId} onChange={e => { couche(e.target.value); calculer(null); }}>
      <option value="">Choisir une couche</option>
      {eligibles.map(item => <option key={item.id} value={item.id} translate="no">{item.titre}</option>)}
    </select></label>
    {zones.isError || couches.isError ? <p role="alert">Impossible de charger les entrées GeoData.</p> :
      !zones.isPending && !couches.isPending && (!zones.data?.zones.some(item => item.nature === "zone") || !eligibles.length) && <p>Aucun couple périmètre et couche qualifiée disponible.</p>}
    <button disabled={!choix || mesure.isFetching} onClick={() => { if (active) void mesure.refetch(); else calculer(choix); }}>Calculer l’emprise</button>
    {active && mesure.isFetching && <p role="status">Calcul en cours…</p>}
    {active && mesure.isError && <p role="alert">{mesure.error.message === "409" ? "Le périmètre a changé. Rechargez les entrées." :
      mesure.error.message === "403" ? "Le calcul est refusé pour cette source." : "Impossible de calculer la mesure."}</p>}
    {active && mesure.isError && mesure.error.message === "409" && <button onClick={() => {
      calculer(null);
      void zones.refetch();
    }}>Recharger le périmètre</button>}
    {resultat && <div aria-live="polite">
      {resultat.resultat.etat === "mesure" ? <dl>
        <dt>Part du périmètre</dt><dd>{format.format(resultat.resultat.pourcentage)} %</dd>
        <dt>Emprise après union</dt><dd>{format.format(resultat.resultat.numerateurM2)} m²</dd>
        <dt>Surface du périmètre mesuré</dt><dd>{format.format(resultat.resultat.denominateurM2)} m²</dd>
        <dt>Surface non classée</dt><dd>{format.format(resultat.resultat.nonClasseM2)} m²</dd>
      </dl> : <p>{resultat.resultat.motif === "geometries" ? "Géométries refusées" : "Surface indisponible ou incohérente"} {resultat.resultat.refuses}</p>}
      <details><summary>Origine de cette valeur</summary>
        <dl><dt>Définition et repère</dt><dd translate="no">{resultat.definition.id}/{resultat.definition.version} · {resultat.definition.repere}</dd>
          <dt>Périmètre et révision</dt><dd translate="no">{resultat.provenance.zoneId} · {resultat.provenance.revisionZone}</dd>
          <dt>Source, couche et version</dt><dd translate="no">{resultat.provenance.sourceId} · {resultat.provenance.coucheId} · {resultat.provenance.versionId}</dd>
          <dt>Empreinte</dt><dd translate="no">{resultat.provenance.empreinte}</dd>
          <dt>Période</dt><dd>{resultat.provenance.periode || "Non déclarée"}</dd>
        </dl>
      </details>
    </div>}
  </article>;
}
