import { useEffect, useState } from "react";
import { Icon } from "../../../components/Icon";
import { ApiError, apiRequest } from "../../../lib/api";
import { LOCALE } from "../../../lib/i18n";
import { MESSAGES_SCENARIOS as M } from "./messages-scenarios";
import { SectionPliee } from "./SectionPliee";
import "./scenarios.css";

export const API_SOURCES_SCENARIOS = "/studio05/api/scenarios/sources/";
const adresseRecus = (etude: string) => "/studio05/api/studies/" + encodeURIComponent(etude) + "/scenarios";

type Producteur = "00" | "01";
interface Source { readonly id: string; readonly nom: string; readonly revision: string }
interface SegmentDisponible { readonly id: string; readonly repere: string; readonly unite: string }
export type MotifEcart = keyof typeof M.motifs;
/** Ce que la source contient hors des segments repris : le nombre et les premiers objets (leur nom, sinon leur identifiant), par motif. */
interface Ecart { readonly motif: MotifEcart; readonly nombre: number; readonly exemples: readonly string[] }
interface Tete {
  readonly revision: string;
  readonly incarnation: string | null;
  readonly segments: readonly SegmentDisponible[];
  /** Absents d'un serveur plus ancien. */
  readonly lisible?: boolean;
  readonly ecarts?: readonly Ecart[];
}
interface Point { readonly x: number; readonly y: number; readonly z?: number }
export interface Recu {
  readonly id: string;
  readonly revisionEtude: number;
  readonly producteur: Producteur;
  readonly sourceId: string;
  readonly revisionSource: string;
  readonly objetId: string;
  /** Faux quand le compte de l'auteur de la source est supprimé. */
  readonly auteurDisponible: boolean;
  readonly segment: { readonly repere: string; readonly unite: string; readonly debut: Point; readonly fin: Point };
}
type Lecture<T> = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; valeur: T };

const nombre = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 });
export const textePoint = (p: Point) => `(${[p.x, p.y, ...(p.z === undefined ? [] : [p.z])].map(v => nombre.format(v)).join(" ; ")})`;

/** Résumé d'une ligne de la section pliée. */
export function resumeScenarios(recus: Lecture<readonly Recu[]>, revision: number): string {
  if (recus.etat !== "prete") return recus.etat === "erreur" ? M.lectureIndisponible : M.chargement;
  const n = recus.valeur.filter(r => r.revisionEtude === revision).length;
  return n === 0 ? M.aucunRecu.replace("{0}", String(revision))
    : (n > 1 ? M.segmentsRattaches : M.segmentRattache).replace("{0}", String(n)).replace("{1}", String(revision));
}

/** Rattacher un segment physique d'une source Sandbox ou Dessin à la révision enregistrée de l'étude (ASP-L11). */
export function ScenariosSite({ etude, enregistree }: { etude: { readonly id: string; readonly revision: number }; enregistree: boolean }) {
  const [producteur, choisirProducteur] = useState<Producteur>("00");
  const [sources, definirSources] = useState<Lecture<readonly Source[]>>({ etat: "chargement" });
  const [sourceId, choisirSource] = useState("");
  const [tete, definirTete] = useState<Lecture<Tete> | null>(null);
  const [objet, choisirObjet] = useState("");
  const [recus, definirRecus] = useState<Lecture<readonly Recu[]>>({ etat: "chargement" });
  const [generation, relire] = useState(0);
  const [attente, patienter] = useState(false);
  const [message, informer] = useState("");

  useEffect(() => {
    const c = new AbortController();
    definirSources({ etat: "chargement" });
    apiRequest<{ sources: Source[] }>(API_SOURCES_SCENARIOS + producteur, { signal: c.signal })
      .then(v => { if (!c.signal.aborted) definirSources({ etat: "prete", valeur: v.sources }); })
      .catch(() => { if (!c.signal.aborted) definirSources({ etat: "erreur" }); });
    return () => c.abort();
  }, [producteur]);

  useEffect(() => {
    if (!sourceId) { definirTete(null); return; }
    const c = new AbortController();
    definirTete({ etat: "chargement" });
    apiRequest<Tete>(API_SOURCES_SCENARIOS + producteur + "/" + encodeURIComponent(sourceId), { signal: c.signal })
      .then(v => { if (!c.signal.aborted) definirTete({ etat: "prete", valeur: v }); })
      .catch(() => { if (!c.signal.aborted) definirTete({ etat: "erreur" }); });
    return () => c.abort();
  }, [producteur, sourceId, generation]);

  useEffect(() => {
    const c = new AbortController();
    apiRequest<{ scenarios: Recu[] }>(adresseRecus(etude.id), { signal: c.signal })
      .then(v => { if (!c.signal.aborted) definirRecus({ etat: "prete", valeur: v.scenarios }); })
      .catch(() => { if (!c.signal.aborted) definirRecus({ etat: "erreur" }); });
    return () => c.abort();
  }, [etude.id, generation]);

  async function rattacher() {
    if (tete?.etat !== "prete" || !objet || !enregistree || attente) return;
    patienter(true);
    informer("");
    try {
      await apiRequest(adresseRecus(etude.id), { method: "POST", body: JSON.stringify({
        revisionEtude: etude.revision, producteur, sourceId, incarnationSource: tete.valeur.incarnation, revisionSource: tete.valeur.revision, objetId: objet,
      }) });
      informer(M.rattache);
    } catch (e) {
      informer(e instanceof ApiError && e.status === 409 ? M.conflit
        : e instanceof ApiError && e.status === 422 ? M.geometrieNonPriseEnCharge : M.refus);
    } finally {
      choisirObjet("");
      relire(n => n + 1);
      patienter(false);
    }
  }

  const ecarts = tete?.etat === "prete" ? tete.valeur.ecarts ?? [] : [];
  const ecartes = ecarts.reduce((n, e) => n + e.nombre, 0);
  const segments = tete?.etat === "prete" ? tete.valeur.segments : [];
  const libelleProducteur = (p: Producteur) => p === "00" ? M.sandbox : M.dessin;
  return (
    <details className="as-scenarios">
      <summary><Icon name="chevron-right" size={16} /><span className="as-scenarios-titre">{M.titre}</span><span className="as-scenarios-ligne">{resumeScenarios(recus, etude.revision)}</span></summary>
      <fieldset disabled={attente || !enregistree}>
        <legend>{M.titre}</legend>
        <label>{M.producteur}
          <select value={producteur} onChange={e => { choisirProducteur(e.target.value as Producteur); choisirSource(""); choisirObjet(""); informer(""); }}>
            <option value="00">{M.sandbox}</option>
            <option value="01">{M.dessin}</option>
          </select>
        </label>
        <label>{M.source}
          <select value={sourceId} onChange={e => { choisirSource(e.target.value); choisirObjet(""); informer(""); }}>
            <option value="">{M.choisirSource}</option>
            {sources.etat === "prete" && sources.valeur.map(s => (
              <option key={s.id} value={s.id} translate="no">{s.nom} · r{s.revision}</option>
            ))}
          </select>
        </label>
        {sources.etat === "prete" && sources.valeur.length === 0 && <p role="status">{M.aucuneSource}</p>}
        <label>{M.segment}
          <select value={objet} onChange={e => choisirObjet(e.target.value)} disabled={!segments.length}>
            <option value="">{M.choisirSegment}</option>
            {segments.map(s => <option key={s.id} value={s.id} translate="no">{s.id} · {s.repere} · {s.unite}</option>)}
          </select>
        </label>
        {tete?.etat === "prete" && segments.length === 0 && <p role="status">{
          tete.valeur.lisible === false ? M.documentIllisible
            : tete.valeur.ecarts && ecartes === 0 ? M.sourceVide : M.aucunSegment}</p>}
        {ecartes > 0 && (
          <SectionPliee titre={M.objetsParMotif} entier resume={(ecartes > 1 ? M.ecartes : M.ecarte).replace("{0}", String(ecartes))} data-scenarios-ecarts="">
            <ul>{ecarts.map(({ motif, nombre: n, exemples }) => (
              <li key={motif}>
                <span>{M.motifs[motif]}</span> <span translate="no">({n})</span>
                {exemples.length > 0 && <div>
                  <span translate="no">{exemples.join(", ")}</span>
                  {n > exemples.length && <>{" "}<span>{(n - exemples.length > 1 ? M.autres : M.autre).replace("{0}", String(n - exemples.length))}</span></>}
                </div>}
              </li>
            ))}</ul>
          </SectionPliee>
        )}
        {(sources.etat === "erreur" || tete?.etat === "erreur") && <p role="alert">{M.lectureIndisponible}</p>}
        <p>{M.repereSite}</p>
        <button type="button" disabled={!objet || !enregistree} onClick={() => void rattacher()}>{M.rattacher} {etude.revision}</button>
        {!enregistree && <p>{M.enregistrerAvant}</p>}
        <p role="status">{message}</p>
      </fieldset>
      {recus.etat === "erreur" && <p role="alert">{M.lectureIndisponible}</p>}
      {recus.etat === "prete" && recus.valeur.length > 0 && (
        <div className="as-profile-table" role="region" aria-label={M.recus} tabIndex={0}>
          <table>
            <caption>{M.recus}</caption>
            <thead><tr><th>{M.revisionEtude}</th><th>{M.producteur}</th><th>{M.source}</th><th>{M.segment}</th><th>{M.repere}</th><th>{M.debutFin}</th></tr></thead>
            <tbody>{recus.valeur.map(r => (
              <tr key={r.id}>
                <td>{r.revisionEtude}</td>
                <td>{libelleProducteur(r.producteur)}</td>
                <td>
                  <span translate="no">{r.sourceId} · r{r.revisionSource}</span>
                  {!r.auteurDisponible && <div>{M.auteurIndisponible}</div>}
                </td>
                <td translate="no">{r.objetId}</td>
                <td translate="no">{r.segment.repere} · {r.segment.unite}</td>
                <td translate="no">{textePoint(r.segment.debut)} → {textePoint(r.segment.fin)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </details>
  );
}
