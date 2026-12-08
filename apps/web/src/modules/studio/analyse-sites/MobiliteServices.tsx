import { useEffect, useRef, useState, type FormEvent } from "react";
import { lireGeo } from "./Globe";

interface Couche { id: string; titre: string; typeGeometrie: string; proprietesExposees: string[]; version: { periode: string | null; synthetique: boolean; qualification: { etat: string } } }
type Source = { source: string; producteur: string; version: string; periode: string; empreinte: string };
type Resultat = { motif?: string; valeur?: number; unite?: string; offre?: { nom: string; categorie: string; portee: string; horaires: string | null; accessibilite: string | null }; sources?: Source[] };
const motifs: Record<string, string> = {
  "reseau-trop-grand": "Le réseau dépasse la limite de calcul.",
  "impedance-incomplete": "Les coûts de traversée du réseau sont incomplets.",
  "sans-chemin": "Aucun chemin dans le réseau documenté pour ce mode.",
  "acces-non-reference": "Le point d’accès est absent du réseau sélectionné.",
  "source-inadaptee": "La source ne satisfait pas les critères de la méthode.",
  "offre-non-documentee": "La catégorie ou la portée de service manque.",
  "usage-refuse": "Les droits de calcul sont insuffisants.",
  "indisponible": "Source ou service indisponible.",
};
export function MobiliteServices({ offreSeule }: { offreSeule: boolean }) {
  const [catalogue, setCatalogue] = useState<Couche[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [methode, setMethode] = useState("directe");
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [attente, setAttente] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const lecture = new AbortController();
    lireGeo<{ couches: Couche[] }>("catalogue", lecture.signal).then(v => {
      if (!lecture.signal.aborted) setCatalogue(v.couches.filter(c => c.version.qualification.etat === "qualifiee" && c.version.periode && !c.version.synthetique));
    }).catch(() => { if (!lecture.signal.aborted) setErreur(true); });
    return () => { lecture.abort(); active.current?.abort(); };
  }, []);
  const equipements = catalogue?.filter(c => c.typeGeometrie === "point" && ["categorie", "portee_service"].every(k => c.proprietesExposees.includes(k))) ?? [];
  const reseaux = catalogue?.filter(c => c.typeGeometrie === "ligne" && ["noeud_depart", "noeud_arrivee", "mode", ...(methode === "temps-reseau" ? ["duree_s"] : [])].every(k => c.proprietesExposees.includes(k))) ?? [];
  const reseau = !offreSeule && methode !== "directe";
  function effacer() { active.current?.abort(); setAttente(false); setResultat(null); }
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    effacer();
    const f = new FormData(e.currentTarget);
    const params = { ...Object.fromEntries(f), methode: offreSeule ? "offre" : methode, lon: Number(f.get("lon")), lat: Number(f.get("lat")) };
    const requete = new AbortController();
    active.current = requete;
    setAttente(true);
    try {
      const r = await fetch("/geodata/api/studio05/mobilite", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params), signal: requete.signal });
      const v: Resultat = await r.json();
      if (!requete.signal.aborted) setResultat(r.ok || v.motif ? v : { motif: "indisponible" });
    } catch { if (!requete.signal.aborted) setResultat({ motif: "indisponible" }); }
    finally { if (!requete.signal.aborted) setAttente(false); }
  }
  if (erreur) return <p role="status">Source ou service indisponible.</p>;
  if (!catalogue) return <p role="status">Chargement des sources…</p>;
  if (!equipements.length) return <p role="status">Aucune couche d’équipements datée et qualifiée disponible.</p>;
  return <article><form onSubmit={envoyer} onChange={effacer}>
    <label>Couche d’équipements <select required name="equipements">{equipements.map(c => <option key={c.id} value={c.id}>{c.titre}</option>)}</select></label>
    <label>Code de l’équipement <input required name="code" maxLength={200} /></label>
    {!offreSeule && <><label>Méthode de déplacement <select value={methode} onChange={e => setMethode(e.target.value)}>
      <option value="directe">Distance directe</option><option value="distance-reseau">Distance sur réseau</option><option value="temps-reseau">Temps sur réseau</option></select></label>
      {reseau ? <><label>Réseau orienté <select required name="reseau" defaultValue=""><option value="">Choisir un réseau</option>
        {reseaux.map(c => <option key={c.id} value={c.id}>{c.titre}</option>)}</select></label>
        {!reseaux.length && <p>Aucun réseau qualifié pour cette méthode.</p>}
        <label>Nœud de départ du site <input required name="depart" maxLength={200} /></label>
        <label>Mode de déplacement <select name="mode"><option value="marche">Marche</option><option value="pmr">Mobilité réduite</option><option value="velo">Vélo</option><option value="voiture">Voiture</option></select></label></> :
        <fieldset><legend>Point d’accès du site (WGS 84)</legend>
          <label>Longitude <input name="lon" required type="number" min="-180" max="180" step="any" /></label>
          <label>Latitude <input name="lat" required type="number" min="-90" max="90" step="any" /></label></fieldset>}</>}
    <button disabled={attente || (reseau && !reseaux.length)}>{offreSeule ? "Consulter l’offre" : "Calculer le trajet"}</button>
  </form><div aria-live="polite">{resultat && <>
    {resultat.motif && <p>{motifs[resultat.motif] ?? motifs.indisponible}</p>}
    {typeof resultat.valeur === "number" && <p><output>{resultat.valeur.toLocaleString(undefined, { maximumFractionDigits: 1 })} {resultat.unite}</output></p>}
    {resultat.offre && <dl>{([["Équipement", resultat.offre.nom], ["Catégorie", resultat.offre.categorie], ["Portée du service", resultat.offre.portee], ["Horaires", resultat.offre.horaires], ["Accessibilité déclarée", resultat.offre.accessibilite]] as const).map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v ?? "Non documenté"}</dd></div>)}</dl>}
    {resultat.sources?.map(s => <p key={s.version}>{s.source} · {s.producteur} · {s.periode} · {s.version} · <code>{s.empreinte}</code></p>)}
  </>}</div></article>;
}
