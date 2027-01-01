import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { adresseDiagrammeGeoData, etatNavigationDiagramme } from "@parcours/domain-model";
import type {
  ElementPortfolio, EtatFamillesPortfolio, FamillePortfolio, LectureVersionPortfolio, PropositionPortfolio,
  ValidationsPortfolio, VersionPortfolio, VuePortfolio,
} from "@parcours/domain-model";
import { FormeZoneEtude } from "../../components/FormeZoneEtude";
import { Icon } from "../../components/Icon";
import { ApiError, apiRequest } from "../../lib/api";
import { useAuth } from "../../lib/auth-context";
import { translateNomSaisi } from "../../lib/i18n/nom-saisi";
import { MESSAGES_PORTFOLIO as M } from "./messages";
import "./portfolio-projet.css";

const FAMILLES = [
  { id: "k5", titre: M.etudes, motif: M.motifK5 },
  { id: "k4", titre: M.modeles, motif: M.motifK4 },
] as const satisfies readonly { id: FamillePortfolio; titre: string; motif: string }[];
const MAX_VALIDATIONS = 60;

type EtatLecture = "attente" | "refus" | "erreur";
type Lecture<T> = { etat: "charge"; donnees: T } | { etat: EtatLecture };
type AvisEcriture = "conflit" | "refus" | "refus-source" | "erreur";

/**
 * Motif d'un refus `source_indisponible` (relecture serveur L08c, P2-2) : le serveur ne distingue pas une famille sans
 * autorité d'une source retirée ou altérée ; l'état des familles relu le dit. Une famille refusée qui n'est plus
 * qualifiée donne « famille », sinon la validation a été retirée ou a changé (« source »).
 */
export function motifRefusPortfolio(refusees: readonly FamillePortfolio[], familles: EtatFamillesPortfolio): "famille" | "source" {
  return refusees.some(f => !familles[f].qualifiee) ? "famille" : "source";
}

/**
 * Motif figé après la relecture qui suit un refus `source_indisponible` (relecture P3) : null tant que le catalogue
 * n'est pas relu ; si la relecture échoue, un texte de repli (« relecture ») annonce le refus sans en déduire la cause.
 */
export function motifApresRelecture(refusees: readonly FamillePortfolio[], lecture: Lecture<{ familles: EtatFamillesPortfolio }>):
  "famille" | "source" | "relecture" | null {
  if (lecture.etat === "charge") return motifRefusPortfolio(refusees, lecture.donnees.familles);
  return lecture.etat === "attente" ? null : "relecture";
}

function useRelecture<T>(chemin: string | null, generation: string | number): Lecture<T> {
  const [reponse, setReponse] = useState<{
    chemin: string; generation: string | number; lecture: Lecture<T>;
  } | null>(null);

  useEffect(() => {
    if (chemin === null) return;
    const controle = new AbortController();
    void apiRequest<T>(chemin, { cache: "no-store", signal: controle.signal }).then(
      donnees => {
        if (!controle.signal.aborted) setReponse({ chemin, generation, lecture: { etat: "charge", donnees } });
      },
      (erreur: unknown) => {
        if (controle.signal.aborted) return;
        const etat = erreur instanceof ApiError && [401, 403, 404].includes(erreur.status) ? "refus" : "erreur";
        setReponse({ chemin, generation, lecture: { etat } });
      },
    );
    return () => controle.abort();
  }, [chemin, generation]);

  return reponse?.chemin === chemin && reponse.generation === generation ? reponse.lecture : { etat: "attente" };
}

const cle = ({ ref }: ElementPortfolio) => JSON.stringify([ref.famille, ref.decision, ref.sha256]);

function MessageLecture({ etat, relire, version = false }: {
  etat: EtatLecture; relire: () => void; version?: boolean;
}) {
  if (etat === "attente") return <p role="status">{M.chargement}</p>;
  const message = etat === "refus" ? (version ? M.versionIndisponible : M.accesRefuse) : M.lectureImpossible;
  return (
    <div className="portfolio-actions">
      <p role="alert">{message}</p>
      <button className="button-secondary" type="button" onClick={relire}>{M.relire}</button>
    </div>
  );
}

function SourcePortfolio({ element }: { element: ElementPortfolio }) {
  return (
    <li className="portfolio-source">
      <p><strong translate="no">{element.titre}</strong><br />
        <small><span>{M.revision}</span>{" "}<code translate="no">{element.revision}</code></small>
      </p>
      {element.conclusions?.length ? (
        <ul translate="no">{element.conclusions.map((texte, i) => <li key={i}>{texte}</li>)}</ul>
      ) : null}
      {element.zoneEtude ? <p className="portfolio-zone-etude" data-portfolio-zone-etude><Icon name="map" />
        <span><span>{M.zoneEtudeLibelle}</span> <span translate={translateNomSaisi(element.zoneEtude.nom)}>{element.zoneEtude.nom}</span>, <span>{surfaceZoneEtude(element.zoneEtude)}</span></span></p> : null}
      {element.zoneNonMontree ? <p className="portfolio-zone-etude" data-portfolio-zone-non-montree><Icon name="map" /><span>{M.zoneNonMontree}</span></p> : null}
      {element.zoneEtude?.contourMontre ? <FormeZoneEtude contour={element.zoneEtude.contourMontre} /> : null}
      {element.diagrammes?.length ? <DiagrammesCites diagrammes={element.diagrammes} /> : null}
      {element.chemin && (
        <Link className="portfolio-lien-source" to={element.chemin}>
          <span>{M.voirSource}</span><Icon name="arrow-right" />
        </Link>
      )}
    </li>
  );
}

const remplir = (gabarit: string, ...valeurs: (string | number)[]) =>
  gabarit.replace(/\{(\d+)\}/g, (_m, i: string) => String(valeurs[Number(i)] ?? ""));

/**
 * Zone d'étude publiée : nom figé (saisi, jamais traduit) et surface arrondie au m², jamais sa position ; sa forme si l'auteur la montre (E90).
 * Règle des nombres d'interface (coordinateur, 22.12.2026) : écrits à la française, le traducteur les convertit.
 */
export const surfaceZoneEtude = (z: NonNullable<ElementPortfolio["zoneEtude"]>) => z.surfaceM2 === null
  ? M.surfaceNonEvaluee : remplir(M.surfaceM2, z.surfaceM2.toLocaleString("fr-FR"));

/**
 * GDE-L12c : diagrammes cités par une publication Studio 05, section pliée par défaut, sans image. GDE-L12d : chaque
 * ligne ouvre le diagramme dans GeoData par son adresse directe (identifiants seulement), relu avec les droits du lecteur.
 */
function DiagrammesCites({ diagrammes }: { diagrammes: NonNullable<ElementPortfolio["diagrammes"]> }) {
  const n = diagrammes.length;
  return (
    <details className="portfolio-diagrammes" data-portfolio-diagrammes={n}>
      <summary>
        <Icon name="map" /><strong>{M.diagrammes}</strong>
        <span>{remplir(n > 1 ? M.diagrammesPlusieurs : M.diagrammesUn, n)}</span>
      </summary>
      <ul>{diagrammes.map((d, i) => "reserve" in d ? <li key={i} data-portfolio-diagramme-reserve><span>{M.diagrammeReserve}</span></li> : <li key={i}>
        {n > 1 && <><strong>{remplir(M.diagrammeRang, i + 1)}</strong>{" "}</>}
        <span>{remplir(M.diagramme, d.revision, d.zoneRevision)}</span>
        {d.id && d.zoneId ? <Link className="portfolio-lien-diagramme" state={etatNavigationDiagramme("portfolio")}
          to={adresseDiagrammeGeoData({ id: d.id, revision: d.revision, zone: { id: d.zoneId, revision: d.zoneRevision } }, "portfolio")}>
          <Icon name="external-link" /><span>{M.ouvrirDiagramme}</span>
        </Link> : null}
      </li>)}</ul>
      <p><small>{n > 1 && <>{M.diagrammesOrdre}{" "}</>}{M.diagrammesLecture}</small></p>
    </details>
  );
}

function FamillesPortfolio({ familles, elements, inventaireLu = true }: {
  familles: EtatFamillesPortfolio; elements: readonly ElementPortfolio[]; inventaireLu?: boolean;
}) {
  return (
    <div className="portfolio-familles">
      {FAMILLES.map(({ id, titre, motif }) => {
        const famille = familles[id];
        const sources = famille.qualifiee ? elements.filter(x => x.ref.famille === id) : [];
        if (famille.qualifiee && !famille.sourceIndisponible && !inventaireLu) return null;
        return (
          <section key={id} className="portfolio-famille" data-portfolio-famille={id}>
            <h3>{titre}</h3>
            {!famille.qualifiee && (
              <div data-portfolio-non-evalue>
                <p role="status"><strong>{M.nonEvalue}</strong></p>
                <p className="portfolio-motif">{motif}</p>
              </div>
            )}
            {famille.sourceIndisponible && (
              <div data-portfolio-source-indisponible>
                <p role="status"><strong>{M.sourceIndisponible}</strong></p>
                <p className="portfolio-motif">{famille.qualifiee ? M.motifExpurge : M.motifHistorique}</p>
              </div>
            )}
            {famille.qualifiee && !famille.sourceIndisponible && sources.length === 0 && <p>{M.vide}</p>}
            {sources.length > 0 && <ul className="portfolio-sources">{sources.map(x => <SourcePortfolio key={cle(x)} element={x} />)}</ul>}
          </section>
        );
      })}
    </div>
  );
}

export function ContenuVersionPortfolio({ lecture }: { lecture: LectureVersionPortfolio }) {
  return (
    <div data-portfolio-version-lue={lecture.version.version}>
      <FamillesPortfolio familles={lecture.familles} elements={lecture.elements} />
    </div>
  );
}

interface Edition {
  readonly session: number;
  readonly selection: ReadonlySet<string>;
}

function ChoixValidations({ donnees, selection, bloquee, modifier }: {
  donnees: ValidationsPortfolio; selection: ReadonlySet<string>; bloquee: boolean; modifier: (selection: ReadonlySet<string>) => void;
}) {
  const possibles = donnees.elements.filter(x => donnees.familles[x.ref.famille].qualifiee);
  return (
    <>
      <FamillesPortfolio familles={donnees.familles} elements={[]} inventaireLu={false} />
      {possibles.length === 0 ? (
        donnees.etat === "disponible" && <p>{M.vide}</p>
      ) : (
        <fieldset className="portfolio-validations" disabled={bloquee}>
          <legend>{M.validations}</legend>
          {possibles.map(x => {
            const reference = cle(x);
            return (
              <label key={reference}>
                <input
                  type="checkbox" checked={selection.has(reference)}
                  onChange={event => {
                    // Une modification explicite part de la liste aujourd'hui autorisée.
                    const choisies = new Set(possibles.map(cle).filter(id => selection.has(id)));
                    if (event.currentTarget.checked) choisies.add(reference); else choisies.delete(reference);
                    modifier(choisies);
                  }}
                />
                <span><strong translate="no">{x.titre}</strong><br />
                  <small><span>{M.revision}</span>{" "}<code translate="no">{x.revision}</code></small>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
    </>
  );
}

function PortfolioOuvert({ dossier }: { dossier: string }) {
  const chemin = "/projects/" + encodeURIComponent(dossier) + "/portfolio";
  const id = useId();
  const [generation, changerGeneration] = useState(0);
  const [choix, choisir] = useState<{ numero: number | null; essai: number }>({ numero: null, essai: 0 });
  const [edition, setEdition] = useState<Edition | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [avis, setAvis] = useState<AvisEcriture | null>(null);
  // Refus `source_indisponible` : le motif est figé une fois les familles relues après le refus (revue #881, P3-1),
  // pour une seule annonce, jamais calculée sur l'état d'avant le refus.
  const [refusSource, setRefusSource] = useState<{
    cible: number; familles: readonly FamillePortfolio[]; motif: "famille" | "source" | "relecture" | null;
  } | null>(null);
  const generationCourante = useRef(generation);
  generationCourante.current = generation;
  const sessionsEdition = useRef(0);
  const requete = useRef<AbortController | null>(null);
  const demande = useRef<{ contenu: string; id: string } | null>(null);
  const relire = () => changerGeneration(n => n + 1);

  const catalogue = useRelecture<VuePortfolio>(chemin, generation);
  useEffect(() => {
    if (!refusSource || refusSource.motif !== null || generation < refusSource.cible) return;
    const motif = motifApresRelecture(refusSource.familles, catalogue);
    if (motif !== null) setRefusSource({ ...refusSource, motif });
  }, [refusSource, catalogue, generation]);
  const vue = catalogue.etat === "charge" ? catalogue.donnees : null;
  const droitEcriture = !!vue?.peutEnregistrer && vue.etat === "disponible"
    && FAMILLES.some(({ id }) => vue.familles[id].qualifiee);
  const version = useRelecture<LectureVersionPortfolio>(
    vue && choix.numero !== null ? chemin + "/versions/" + choix.numero : null, generation + ":" + choix.essai,
  );
  const validations = useRelecture<ValidationsPortfolio>(
    droitEcriture && edition ? chemin + "/validations" : null, generation + ":" + (edition?.session ?? 0),
  );

  useEffect(() => {
    const actualiser = () => changerGeneration(n => n + 1);
    const visibilite = () => { if (document.visibilityState === "visible") actualiser(); };
    document.addEventListener("visibilitychange", visibilite);
    window.addEventListener("online", actualiser);
    window.addEventListener("offline", actualiser);
    return () => {
      requete.current?.abort();
      document.removeEventListener("visibilitychange", visibilite);
      window.removeEventListener("online", actualiser);
      window.removeEventListener("offline", actualiser);
    };
  }, []);

  if (catalogue.etat !== "charge") return <MessageLecture etat={catalogue.etat} relire={relire} />;
  const { tete, versions, familles } = catalogue.donnees;
  const versionLue = version.etat === "charge" && version.donnees.version.version === choix.numero ? version.donnees : null;
  const couranteLue = versionLue !== null && versionLue.version.version === tete;
  const baseLue = tete === null || couranteLue;
  const validationsLues = validations.etat === "charge" ? validations.donnees : null;
  const choixValides = validationsLues?.elements.filter(x =>
    validationsLues.familles[x.ref.famille].qualifiee && edition?.selection.has(cle(x))) ?? [];
  const selectionComplete = choixValides.length === edition?.selection.size;
  const peutEnregistrer = droitEcriture && baseLue && validationsLues?.etat === "disponible"
    && selectionComplete && choixValides.length > 0 && choixValides.length <= MAX_VALIDATIONS
    && avis !== "conflit" && !occupe;
  const manqueVersion = choix.numero !== null && versions.every(v => v.version !== choix.numero);

  function ouvrirEdition() {
    setAvis(null);
    demande.current = null;
    setEdition({ session: ++sessionsEdition.current, selection: new Set(versionLue?.elements.map(cle)) });
  }

  function annulerEdition() {
    setEdition(null);
    setAvis(null);
    demande.current = null;
  }

  async function enregistrer() {
    if (!peutEnregistrer || requete.current) return;
    const sources = choixValides.map(x => x.ref);
    const contenu = JSON.stringify([tete, ...sources.map(ref => JSON.stringify([ref.famille, ref.decision, ref.sha256])).sort()]);
    const idDemande = demande.current?.contenu === contenu ? demande.current.id : crypto.randomUUID();
    demande.current = { contenu, id: idDemande };
    const controle = new AbortController();
    requete.current = controle;
    setAvis(null);
    setOccupe(true);
    const proposition: PropositionPortfolio = { demande: idDemande, parent: tete, sources };

    try {
      const creee = await apiRequest<VersionPortfolio>(chemin + "/versions", {
        method: "POST", cache: "no-store", signal: controle.signal, body: JSON.stringify(proposition),
      });
      if (controle.signal.aborted) return;
      annulerEdition();
      choisir(actuel => ({ numero: creee.version, essai: actuel.essai + 1 }));
      relire();
    } catch (erreur) {
      if (controle.signal.aborted) return;
      if (erreur instanceof ApiError && erreur.code === "version_concurrente") {
        setAvis("conflit");
      } else if (erreur instanceof ApiError && erreur.code === "source_indisponible") {
        setRefusSource({ cible: generationCourante.current + 1, familles: [...new Set(sources.map(ref => ref.famille))], motif: null });
        setAvis("refus-source");
        relire();
      } else if (erreur instanceof ApiError && [401, 403, 404, 409, 423].includes(erreur.status)) {
        setAvis("refus");
        relire();
      } else {
        setAvis("erreur");
      }
    } finally {
      if (!controle.signal.aborted) {
        requete.current = null;
        setOccupe(false);
      }
    }
  }

  return (
    <>
      {!droitEcriture && catalogue.donnees.etat === "disponible" && <p>{M.lectureSeule}</p>}
      {(versions.length > 0 || choix.numero !== null) && (
        <div className="portfolio-versions">
          <label htmlFor={id}>{M.version}</label>
          <select id={id} value={choix.numero ?? ""} disabled={occupe} onChange={event => {
            const numero = event.currentTarget.value ? Number(event.currentTarget.value) : null;
            choisir(actuel => ({ numero, essai: actuel.essai + 1 }));
          }}>
            <option value="">{M.choisirVersion}</option>
            {versions.map(item => (
              <option key={item.version} value={item.version}>
                {item.version === tete ? M.versionCourante.replace("{0}", String(item.version)) : item.version}
              </option>
            ))}
            {manqueVersion && <option value={choix.numero!}>{choix.numero}</option>}
          </select>
        </div>
      )}
      {choix.numero === null ? (
        <>
          <FamillesPortfolio familles={familles} elements={[]} inventaireLu={false} />
          {versions.length === 0 && catalogue.donnees.etat === "disponible" && <p>{M.aucuneVersion}</p>}
        </>
      ) : versionLue ? <ContenuVersionPortfolio lecture={versionLue} /> : (
        <MessageLecture etat={version.etat === "charge" ? "refus" : version.etat} relire={relire} version />
      )}

      {droitEcriture && !baseLue && <p className="portfolio-motif">{M.ouvrirCourante}</p>}
      {droitEcriture && baseLue && !edition && (
        <button type="button" className="button-secondary" onClick={ouvrirEdition}>{M.ajouter}</button>
      )}
      {droitEcriture && edition && (
        <section className="portfolio-edition">
          {validationsLues ? (
            <ChoixValidations
              donnees={validationsLues} selection={edition.selection}
              bloquee={occupe || avis === "conflit" || !baseLue}
              modifier={selection => {
                setEdition({ ...edition, selection });
                demande.current = null;
              }}
            />
          ) : validations.etat !== "charge" && <MessageLecture etat={validations.etat} relire={relire} />}
          {validationsLues && !selectionComplete && <p role="status">{M.selectionIndisponible}</p>}
          {choixValides.length > MAX_VALIDATIONS && <p role="alert">{M.tropDeValidations}</p>}
          <div className="portfolio-actions">
            <button type="button" className="button-secondary" disabled={!peutEnregistrer} onClick={() => void enregistrer()}>
              {M.enregistrer}
            </button>
            <button type="button" className="button-secondary" disabled={occupe} onClick={annulerEdition}>{M.annuler}</button>
          </div>
          {occupe && <p role="status">{M.enregistrement}</p>}
          {avis === "conflit" && (
            <div className="portfolio-conflit">
              <p role="alert">{M.conflit}</p><p>{M.conflitVersion}</p>
              <button type="button" className="button-secondary" onClick={() => { setAvis(null); relire(); }}>{M.relireVersions}</button>
            </div>
          )}
          {avis === "erreur" && <p role="alert">{M.erreurEnregistrement}</p>}
        </section>
      )}
      {avis === "refus" && <p role="alert">{M.refusEnregistrement}</p>}
      {avis === "refus-source" && refusSource?.motif && (
        <p role="alert" data-portfolio-refus-source={refusSource.motif}>
          {refusSource.motif === "famille" ? M.refusFamille : refusSource.motif === "relecture" ? M.refusSourceNonRelu : M.refusSource}
        </p>
      )}
    </>
  );
}


function VoletPortfolio({ dossier }: { dossier: string }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <details className="fold-card portfolio-projet" data-portfolio-projet onToggle={e => setOuvert(e.currentTarget.open)}>
      <summary>{M.titre}<Icon name="chevron-down" /></summary>
      <div className="fold-card-body">{ouvert && <PortfolioOuvert dossier={dossier} />}</div>
    </details>
  );
}

export function PortfolioProjet({ dossier }: { dossier: string }) {
  const { user } = useAuth();
  return user ? <VoletPortfolio key={JSON.stringify([user.id, dossier])} dossier={dossier} /> : null;
}
