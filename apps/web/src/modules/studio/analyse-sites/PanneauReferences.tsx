import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROLES_REFERENCE_STUDIO05, type RevisionEtude, type RoleReferenceStudio05 } from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";
import {
  apresRecherche,
  avecRole,
  couplesSite,
  declarationQualifiee,
  filtrerRegistre,
  qualifierReference,
  retenirReference,
  retirerReference,
  type CoucheSource,
  type ReferencesEtude,
  type ReferenceSiteEtude,
} from "./references-etude";
import { ROLES } from "./roles-donnees";
import { MESSAGES_PERSISTANCE as M } from "./messages";
import { QualificationFiche, QualificationReference, QualificationVersion, type FicheDocumentaire } from "./TableauQualification";

interface PageVersions {
  couches: CoucheSource[];
  suivant: number | null;
}

type Lecture<T> = { etat: "chargement" | "erreur" } | { etat: "prete"; valeur: T };

export function PanneauReferences({ etat, referenceSite, modifier, role }: {
  etat: ReferencesEtude;
  referenceSite: ReferenceSiteEtude | undefined;
  modifier: (etat: ReferencesEtude) => void;
  /** Rôle choisi au-dessus : la prochaine référence retenue le prend. */
  role: RoleReferenceStudio05 | null;
}) {
  const [registre, setRegistre] = useState<Lecture<FicheDocumentaire[]>>({ etat: "chargement" });
  const [versions, setVersions] = useState<Lecture<PageVersions>>({ etat: "chargement" });
  const [relireRegistre, setRelireRegistre] = useState(0);
  const [relireVersions, setRelireVersions] = useState(0);
  const [recherche, setRecherche] = useState("");
  const [departs, setDeparts] = useState([0]);
  const [selection, setSelection] = useState("");
  const [ancienne, setAncienne] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState("");
  const [info, setInfo] = useState("");
  const requete = useRef<AbortController | null>(null);
  const debut = departs.at(-1) ?? 0;

  useLayoutEffect(() => () => requete.current?.abort(), []);

  useEffect(() => {
    const controleur = new AbortController();
    setRegistre({ etat: "chargement" });
    void apiRequest<{ registre: { sources: FicheDocumentaire[] } | null }>("/geodata/api/registre-sources", {
      signal: controleur.signal, cache: "no-store",
    }).then(resultat => {
      if (!controleur.signal.aborted) setRegistre({ etat: "prete", valeur: resultat.registre?.sources ?? [] });
    }).catch(() => {
      if (!controleur.signal.aborted) setRegistre({ etat: "erreur" });
    });
    return () => controleur.abort();
  }, [relireRegistre]);

  useEffect(() => {
    const controleur = new AbortController();
    setVersions({ etat: "chargement" });
    const params = new URLSearchParams();
    if (recherche.trim()) params.set("q", recherche.trim());
    if (debut) params.set("debut", String(debut));
    const chemin = "/geodata/api/catalogue" + (params.size ? "?" + params.toString() : "");
    void apiRequest<PageVersions>(chemin, { signal: controleur.signal, cache: "no-store" }).then(page => {
      if (!Array.isArray(page.couches)) throw new Error(M.referenceIndisponible);
      if (!controleur.signal.aborted) setVersions({ etat: "prete", valeur: page });
    }).catch(() => {
      if (!controleur.signal.aborted) setVersions({ etat: "erreur" });
    });
    return () => controleur.abort();
  }, [recherche, debut, relireVersions]);

  const page = versions.etat === "prete" ? versions.valeur : null;
  const choix = page?.couches.find(couche => couche.id === selection);
  const fiches = registre.etat === "prete" ? filtrerRegistre(registre.valeur, recherche) : [];
  const aQualifier = etat.references.filter(ref => !declarationQualifiee(ref, etat.sources));

  const pairesSite = [...new Map(couplesSite(referenceSite).map(source =>
    [JSON.stringify([source.id, source.revision]), source] as const,
  )).values()].filter(source => !etat.sources.some(liaison =>
    liaison.id === source.id && liaison.revision === source.revision,
  ));

  async function qualifier(
    lire: (signal: AbortSignal) => Promise<ReturnType<typeof qualifierReference>>,
    remplacement?: string,
  ) {
    if (requete.current) return;
    const controleur = new AbortController();
    requete.current = controleur;
    setOccupe(true);
    setMessage("");
    setInfo("");
    try {
      const qualifiee = await lire(controleur.signal);
      if (controleur.signal.aborted) return;
      if (!qualifiee) {
        setMessage(M.referenceIndisponible);
        return;
      }
      const suivant = retenirReference(etat, qualifiee, remplacement);
      if (suivant === etat) {
        setMessage(M.referenceIndisponible);
        return;
      }
      if (etat.references.some(ref => (ref.id === remplacement || ref.id === qualifiee.declaration.id)
          && ref.titre !== qualifiee.declaration.titre)) {
        setInfo(M.titreActualise);
      }
      modifier(suivant);
      setAncienne("");
      setSelection("");
    } catch {
      if (!controleur.signal.aborted) setMessage(M.referenceIndisponible);
    } finally {
      if (requete.current === controleur) {
        requete.current = null;
        if (!controleur.signal.aborted) setOccupe(false);
      }
    }
  }

  function retenir() {
    if (!choix) return;
    void qualifier(async signal => {
      const couche = await apiRequest<CoucheSource>("/geodata/api/couches/" + encodeURIComponent(choix.id), {
        signal, cache: "no-store",
      });
      const qualifiee = qualifierReference({
        coucheId: choix.id, source: { id: choix.version.id, revision: choix.version.empreinte },
      }, couche);
      return qualifiee && role ? { ...qualifiee, declaration: avecRole(qualifiee.declaration, role) } : qualifiee;
    }, ancienne || undefined);
  }

  function verifier(source: RevisionEtude, remplacement?: string) {
    void qualifier(async signal => {
      const page = await apiRequest<PageVersions>("/geodata/api/catalogue?version=" + encodeURIComponent(source.id), {
        signal, cache: "no-store",
      });
      const couche = page.couches.find(item => item.version.id === source.id && item.version.empreinte === source.revision);
      return couche ? qualifierReference({ coucheId: couche.id, source }, couche) : null;
    }, remplacement);
  }

  return (
    <>
      <fieldset className="as-references" disabled={occupe}>
        <label>
          {M.rechercherSource}
          <input type="search" value={recherche} onChange={event => {
            const suite = apresRecherche(event.target.value);
            setRecherche(suite.recherche);
            setDeparts(suite.departs);
            setSelection(suite.selection);
            setAncienne(suite.ancienne);
          }} />
        </label>
        <label>
          {M.choisirVersion}
          <select aria-label={M.choisirVersion} value={selection} onChange={event => setSelection(event.target.value)}>
            <option value="">{M.choisirVersion}</option>
            {page?.couches.map(couche => (
              <option key={couche.id} value={couche.id} translate="no">
                {couche.version.source.titre} / {couche.titre} / {couche.version.libelle}
              </option>
            ))}
          </select>
        </label>
        {choix?.version.qualification?.etat === "provisoire" && <p>{M.sourceProvisoire}</p>}
        {choix && <QualificationVersion key={choix.version.id} couche={choix} />}
        {versions.etat === "chargement" && <p role="status">{M.operation}</p>}
        {versions.etat === "erreur" && (
          <button type="button" onClick={() => setRelireVersions(n => n + 1)}>{M.reessayer}</button>
        )}
        {page && page.couches.length === 0 && <p>{M.aucuneVersion}</p>}
        {departs.length > 1 && (
          <button type="button" onClick={() => {
            setDeparts(liste => liste.slice(0, -1));
            setSelection("");
          }}>{M.precedent}</button>
        )}
        {page && typeof page.suivant === "number" && (
          <button type="button" onClick={() => {
            const suivant = page.suivant;
            if (suivant !== null) setDeparts(liste => [...liste, suivant]);
            setSelection("");
          }}>{M.suivant}</button>
        )}
        {aQualifier.length > 0 && (
          <label>
            {M.referenceAQualifier}
            <select aria-label={M.referenceAQualifier} value={ancienne} onChange={event => setAncienne(event.target.value)}>
              <option value="">{M.ajouterReference}</option>
              {aQualifier.map(ref => <option key={ref.id} value={ref.id} translate="no">{ref.titre}</option>)}
            </select>
          </label>
        )}
        <button type="button" className="as-primary" disabled={!choix} onClick={retenir}>
          {M.retenirReference}
        </button>
        {message && <p role="alert">{message}</p>}
        {info && <p role="status">{info}</p>}

        {etat.references.length > 0 && (
          <>
            <h2>{M.references}</h2>
            <ul>
              {etat.references.map(ref => (
                <li key={ref.id}>
                  <span translate="no">{ref.titre}</span>{" "}
                  {declarationQualifiee(ref, etat.sources)
                    ? <>
                        <code>{ref.id} / {ref.empreinte}</code>{" "}
                        {ref.qualification?.etat === "provisoire" && <span>{M.sourceProvisoire}</span>}
                      </>
                    : <span>{M.aQualifier}</span>}{" "}
                  <label className="as-role-reference">Rôle
                    <select value={ref.role ?? ""} onChange={event => modifier({
                      ...etat, references: etat.references.map(item => item === ref ? avecRole(item, (event.target.value || undefined) as RoleReferenceStudio05 | undefined) : item),
                    })}>
                      <option value="">À préciser</option>
                      {ROLES_REFERENCE_STUDIO05.map(cle => <option key={cle} value={cle}>{ROLES[cle].nom}</option>)}
                    </select>
                  </label>{" "}
                  {ref.empreinte && (
                    <button type="button" onClick={() => verifier(
                      { id: ref.id, revision: ref.empreinte },
                      declarationQualifiee(ref, etat.sources) ? undefined : ref.id,
                    )}>
                      {M.verifierVersion}
                    </button>
                  )}{" "}
                  <button type="button" onClick={() => {
                    if (ancienne === ref.id) setAncienne("");
                    modifier(retirerReference(etat, ref));
                  }}>{M.retirer}</button>
                  {declarationQualifiee(ref, etat.sources) && <QualificationReference source={{ id: ref.id, revision: ref.empreinte }} />}
                </li>
              ))}
            </ul>
          </>
        )}
        {pairesSite.length > 0 && (
          <>
            <h2>{M.referenceSite}</h2>
            <ul>
              {pairesSite.map(source => (
                <li key={JSON.stringify([source.id, source.revision])}>
                  <code>{source.id} / {source.revision}</code>{" "}
                  <button type="button" onClick={() => verifier(source)}>{M.verifierVersion}</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>
      {registre.etat === "erreur" ? (
        <button type="button" onClick={() => setRelireRegistre(n => n + 1)}>{M.reessayer}</button>
      ) : registre.etat === "chargement" ? (
        <p>{M.chargementRegistre}</p>
      ) : fiches.length === 0 ? (
        <p>{M.registreVide}</p>
      ) : (
        <div className="as-cards">
          {fiches.map(fiche => (
            <article key={fiche.id}>
              <small translate="no">{fiche.producteur}</small>
              <h3 translate="no">{fiche.jeu_ou_service}</h3>
              <p translate="no">{fiche.niveau_preuve} / {fiche.licence_indicative}</p>
              <QualificationFiche fiche={fiche} />
            </article>
          ))}
        </div>
      )}
    </>
  );
}
