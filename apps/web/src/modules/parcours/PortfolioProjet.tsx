import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import type { ElementPortfolio, LectureVersionPortfolio, PropositionPortfolio, ValidationsPortfolio, VersionPortfolio, VuePortfolio } from "@parcours/domain-model";
import { ApiError, request } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";

const adresse = (dossier: string) => `/projects/${encodeURIComponent(dossier)}/portfolio`;
type Lecture<T> = { etat: "charge"; donnees: T } | { etat: "attente" | "refus" | "erreur" };

function useRelecture<T>(chemin: string | null, generation: number): Lecture<T> {
  const [reponse, setReponse] = useState<{ chemin: string; generation: number; lecture: Lecture<T> } | null>(null);
  useEffect(() => {
    if (chemin === null) return;
    const controle = new AbortController();
    request<T>(chemin, { cache: "no-store", signal: controle.signal }).then(
      (donnees) => { if (!controle.signal.aborted) setReponse({ chemin, generation, lecture: { etat: "charge", donnees } }); },
      (e: unknown) => {
        if (!controle.signal.aborted) setReponse({ chemin, generation, lecture: {
          etat: e instanceof ApiError && [401, 403, 404].includes(e.status) ? "refus" : "erreur",
        } });
      },
    );
    return () => controle.abort();
  }, [chemin, generation]);
  return reponse && reponse.chemin === chemin && reponse.generation === generation ? reponse.lecture : { etat: "attente" };
}

const cle = (x: ElementPortfolio) => JSON.stringify([x.ref.famille, x.ref.decision, x.ref.sha256]);

export function ContenuVersionPortfolio({ lecture }: { lecture: LectureVersionPortfolio }) {
  return <div style={{ overflowWrap: "anywhere" }} data-portfolio-version-lue={lecture.version.version}>
    {([["k5", "Études et conclusions approuvées"], ["k4", "Modèles et livrables approuvés"]] as const).map(([famille, titre]) => {
      const elements = lecture.elements.filter((x) => x.ref.famille === famille);
      return <section key={famille}>
        <h3>{titre}</h3>
        {!lecture.famillesQualifiees.includes(famille) ? <p>Non évalué : aucune source d’approbation qualifiée</p> :
          elements.length === 0 ? <p>Aucun résultat validé disponible</p> : <ul>
          {elements.map((x) => <li key={cle(x)}>
            <strong translate="no">{x.titre}</strong>{" · "}<span>Révision</span>{" "}<code translate="no">{x.revision}</code>
            {x.conclusions?.length ? <ul translate="no">{x.conclusions.map((texte, i) => <li key={i}>{texte}</li>)}</ul> : null}
            {x.chemin ? <Link to={x.chemin}>Voir la source autorisée</Link> : null}
          </li>)}
        </ul>}
      </section>;
    })}
    {lecture.sourceIndisponible ? <p role="status">Source indisponible</p> : null}
  </div>;
}

function MessageLecture({ etat }: { etat: "attente" | "refus" | "erreur" }) {
  if (etat === "attente") return <p role="status">Lecture du Portfolio…</p>;
  if (etat === "refus") return <p role="alert">Portfolio inaccessible</p>;
  return <p role="alert">Impossible de lire le Portfolio</p>;
}

function EditionPortfolio({ chemin, generation, parent, courant, onCree, onConflit }: {
  chemin: string; generation: number; parent: number | null; courant: readonly ElementPortfolio[];
  onCree: (v: number) => void; onConflit: () => void;
}) {
  const validations = useRelecture<ValidationsPortfolio>(`${chemin}/validations`, generation);
  const [selection, setSelection] = useState(() => new Set(courant.map(cle)));
  const [demande, setDemande] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [avis, setAvis] = useState<"conflit" | "refus" | "erreur" | null>(null);
  if (validations.etat !== "charge") return <MessageLecture etat={validations.etat} />;
  if (validations.donnees.etat === "non-evalue") return <p role="status">Non évalué : aucune source d’approbation qualifiée</p>;
  const elements = validations.donnees.elements;
  const selectionValidee = elements.filter((x) => selection.has(cle(x)));
  if (elements.length === 0) return <p>Aucun résultat validé disponible</p>;
  async function enregistrer() {
    if (occupe || !selectionValidee.length || selectionValidee.length > 60 || avis === "conflit") return;
    setOccupe(true);
    setAvis(null);
    const id = demande ?? crypto.randomUUID();
    if (!demande) setDemande(id);
    const proposition: PropositionPortfolio = { demande: id, parent, sources: selectionValidee.map((x) => x.ref) };
    try {
      const v = await request<VersionPortfolio>(`${chemin}/versions`, {
        method: "POST", cache: "no-store", body: JSON.stringify(proposition),
      });
      onCree(v.version);
    } catch (e) {
      setAvis(e instanceof ApiError && e.code === "version_concurrente" ? "conflit" :
        e instanceof ApiError && [401, 403, 404, 409, 423].includes(e.status) ? "refus" : "erreur");
    } finally {
      setOccupe(false);
    }
  }
  return <div>
    <fieldset disabled={occupe || avis === "conflit"} style={{ minInlineSize: 0, overflowWrap: "anywhere" }}>
      <legend>Validations disponibles</legend>
      {elements.map((x) => <div key={cle(x)}>
        <label><input type="checkbox" checked={selection.has(cle(x))} onChange={(e) => {
          const choisie = e.currentTarget.checked;
          setDemande(null);
          setSelection((precedent) => {
            const suivant = new Set(precedent);
            if (choisie) suivant.add(cle(x)); else suivant.delete(cle(x));
            return suivant;
          });
        }} />{" "}<span translate="no">{x.titre}</span>{" · "}<span>Révision</span>{" "}<code translate="no">{x.revision}</code></label>
      </div>)}
    </fieldset>
    <button type="button" className="button-secondary" disabled={occupe || !selectionValidee.length || selectionValidee.length > 60 || avis === "conflit"} onClick={() => void enregistrer()}>
      Enregistrer une version
    </button>
    {selectionValidee.length > 60 ? <p role="alert">Choisissez au plus 60 validations par version.</p> : null}
    {occupe ? <p role="status">Enregistrement du Portfolio…</p> : null}
    {avis === "conflit" ? <p role="alert">Le Portfolio a changé. Relisez la version courante.<button type="button" className="button-secondary" onClick={onConflit}>Relire la liste des versions</button></p> : null}
    {avis === "refus" ? <p role="alert">Enregistrement refusé : droit ou validation indisponible.</p> : null}
    {avis === "erreur" ? <p role="alert">Impossible d’enregistrer le Portfolio.</p> : null}
  </div>;
}

function PortfolioOuvert({ dossier }: { dossier: string }) {
  const chemin = adresse(dossier);
  const [generation, relire] = useState(0);
  const [numero, setNumero] = useState<number | null>(null);
  const [edition, setEdition] = useState(false);
  const id = useId();
  const vue = useRelecture<VuePortfolio>(chemin, generation);
  const version = useRelecture<LectureVersionPortfolio>(numero === null ? null : `${chemin}/versions/${numero}`, generation);
  useEffect(() => {
    const actualiser = () => { setEdition(false); relire((n) => n + 1); };
    const visibilite = () => { if (document.visibilityState === "visible") actualiser(); };
    document.addEventListener("visibilitychange", visibilite);
    window.addEventListener("online", actualiser);
    window.addEventListener("offline", actualiser);
    return () => {
      document.removeEventListener("visibilitychange", visibilite);
      window.removeEventListener("online", actualiser);
      window.removeEventListener("offline", actualiser);
    };
  }, []);
  if (vue.etat !== "charge") return <MessageLecture etat={vue.etat} />;
  const x = vue.donnees;
  const couranteLue = numero !== null && numero === x.tete && version.etat === "charge" && version.donnees.version.version === numero;
  const peutAjouter = x.peutEnregistrer && (x.tete === null || couranteLue);
  return <>
    {x.etat === "non-evalue" ? <p role="status" data-portfolio-non-evalue>Non évalué : aucune source d’approbation qualifiée</p> :
      x.versions.length === 0 ? <p>Aucun résultat validé disponible</p> : null}
    {x.versions.length > 0 ? <>
      <label htmlFor={id}>Version du Portfolio</label>{" "}
      <select id={id} value={numero ?? ""} onChange={(e) => { setEdition(false); setNumero(e.currentTarget.value ? Number(e.currentTarget.value) : null); }}>
        <option value="">Choisir une version</option>
        {x.versions.map((v) => <option key={v.version} value={v.version}>{v.version === x.tete ? `${v.version} · version courante` : v.version}</option>)}
      </select>
    </> : null}
    {numero !== null ? version.etat === "charge" ? <ContenuVersionPortfolio lecture={version.donnees} /> : <MessageLecture etat={version.etat} /> : null}
    {x.peutEnregistrer && !peutAjouter ? <p>Ouvrez la version courante pour préparer une nouvelle version.</p> : null}
    {peutAjouter && !edition ? <button type="button" className="button-secondary" onClick={() => setEdition(true)}>Ajouter depuis les validations</button> : null}
    {peutAjouter && edition ? <>
      <EditionPortfolio chemin={chemin} generation={generation} parent={x.tete} courant={couranteLue && version.etat === "charge" ? version.donnees.elements : []}
        onCree={(v) => { setEdition(false); setNumero(v); relire((n) => n + 1); }}
        onConflit={() => { setEdition(false); relire((n) => n + 1); }} />
      <button type="button" className="button-secondary" onClick={() => setEdition(false)}>Annuler</button>
    </> : null}
  </>;
}

export function PortfolioProjet({ dossier }: { dossier: string }) {
  const { user } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  if (!user) return null;
  return <details className="fold-card" data-portfolio-projet onToggle={(e) => setOuvert(e.currentTarget.open)}>
    <summary>Portfolio</summary>
    <div className="fold-card-body">{ouvert ? <PortfolioOuvert key={`${user.id}:${dossier}`} dossier={dossier} /> : null}</div>
  </details>;
}
