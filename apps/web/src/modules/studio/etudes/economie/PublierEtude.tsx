import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, apiRequest } from "../../../../lib/api";
import { LANGUE } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import { API_ETUDES_ECONOMIQUES, type EtudeOuverte } from "./CadrerEtude";
import { TableSources } from "./DonneesEtude";
import { motifSource } from "./donnees-etude";
import { MESSAGES_PUBLIER as M, TEXTES_CHIFFRES_STUDIO06, TEXTES_MESURES_STUDIO06 } from "./messages";
import {
  cleComparaison, comparaisonsPossibles, corpsPublication, dateDuJour, lireDetail, lirePublications, lireTransmissions, nomsScenarios, sourcesRefusees,
  redactionDe, SOURCE_STUDIO05, usageRefuseDepuisPublication, type PublicationDetail, type PublicationListee, type RedactionPublication, type ScenarioNomme, type Situation, type SourceRefusee,
} from "./publication";
import { gabarit } from "./gabarit";
import { messageErreur, type AvisPublication, type PublicationsEnCours } from "./publications-en-cours";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumePublications, resumePublier } from "./resumes-sections";
import { useSection } from "./sections-etude";

/**
 * L08c (Studio 06) : onglet Publier. La publication fige le rapport de la révision enregistrée (ECO-L08b-1) ; la
 * transmission au Parcours est proposée pour décision à l'administration de Fadi (ECO-L08b-2). Aucun montant n'est
 * lu ni transmis ici. Numéros, dates et textes de l'auteur sont rendus hors traduction.
 */
const T = TEXTES_CHIFFRES_STUDIO06[LANGUE];
const TM = TEXTES_MESURES_STUDIO06[LANGUE];

/** Pourquoi une source empêche la transmission, et quoi faire. */
function RaisonsRefus({ sources }: { sources: readonly SourceRefusee[] }) {
  return sources.map((s) => (s.id === SOURCE_STUDIO05
    ? <li key={s.id} translate="no"><strong>{s.archivee ? TM.refusArchivee : TM.refusTransmission}</strong><br />{s.archivee ? TM.resoudreArchivee : TM.resoudreTransmission}</li>
    : <li key={s.id}>{s.titre && <><strong translate="no">{s.titre}</strong>{" · "}</>}<span>{s.export ? M.refusExport : M.refusSource}</span></li>));
}

function Message({ avis }: { avis: AvisPublication }) {
  if (!avis) return null;
  if (avis.sources?.length) return (
    <ul className="studio-economie-message studio-economie-refus" role="alert" data-ton="erreur" data-studio-publier-avis>
      <RaisonsRefus sources={avis.sources} />
    </ul>
  );
  return <p className="studio-economie-message" role={avis.ton === "erreur" ? "alert" : "status"} data-ton={avis.ton} data-studio-publier-avis>{avis.texte}</p>;
}

/** Transmission dont les sources ne permettent plus la remise : l'auteur sait pourquoi elle n'est pas servie. */
function Suspension({ sources }: { sources: readonly SourceRefusee[] }) {
  const mesure = sources.find((x) => x.id === SOURCE_STUDIO05);
  const couches = sources.flatMap((x) => (x.export && x.titre ? [x.titre] : []));
  return (
    <p className="studio-economie-message studio-economie-suspension" data-ton="erreur" role="status" data-studio-transmission-suspendue>
      {mesure && <span translate="no">{mesure.archivee ? TM.suspendueArchivee : TM.suspendue}</span>}
      {mesure && sources.length > 1 && <br />}
      {mesure && sources.length === 1 ? null : couches.length > 0 ? <span translate="no">{gabarit(T.transmissionSuspendue, couches.join(", "))}</span> : M.transmissionSuspendue}
    </p>
  );
}

/** `motifDeLEtude` : faux dans la liste, où l'étude actuelle illisible est dite une seule fois, au-dessus. */
function PastilleSituation({ situation, scenarios, motifDeLEtude = true }: { situation: Situation; scenarios: readonly ScenarioNomme[]; motifDeLEtude?: boolean }) {
  if (situation.etat === "non-evaluee") return (
    <>
      <p><span className="studio-economie-pastille" data-etat="neutre" data-studio-publication-situation="non-evaluee">{M.nonEvaluee}</span></p>
      {situation.motif === "publication-illisible" && <small className="studio-economie-motif">{M.publicationIllisible}</small>}
      {situation.motif === "etude-illisible" && motifDeLEtude && <small className="studio-economie-motif">{M.etudeIllisible}</small>}
    </>
  );
  if (situation.etat === "a-jour") return <p><span className="studio-economie-pastille" data-etat="autorise" data-studio-publication-situation="a-jour">{M.aJour}</span></p>;
  return (
    <>
      <p><span className="studio-economie-pastille" data-etat="a-verifier" data-studio-publication-situation="revision-posterieure">{M.posterieure}</span></p>
      {situation.scenariosModifies.length > 0 && (
        <small className="studio-economie-motif"><span>{M.modifies}</span>{" "}<span translate="no">{nomsScenarios(situation.scenariosModifies, scenarios)}</span></small>
      )}
      {situation.scenariosRetires.length > 0 && (
        <small className="studio-economie-motif"><span>{M.retires}</span>{" "}<span translate="no">{nomsScenarios(situation.scenariosRetires, scenarios)}</span></small>
      )}
    </>
  );
}

function FormulairePublication({ ouverte, scenarios, modifies, transition, redaction, rediger, envois, publiee }: {
  ouverte: EtudeOuverte; scenarios: readonly ScenarioNomme[]; modifies: boolean;
  /** Ouverture ou enregistrement d'une étude en cours : la soumission attend que l'identité et ses scénarios soient lus. */
  transition: boolean; redaction: RedactionPublication; rediger: (r: RedactionPublication) => void;
  envois: PublicationsEnCours; publiee: (envoyee: RedactionPublication) => void;
}) {
  const [retenus, setRetenus] = useState<ReadonlySet<string>>(() => new Set(scenarios.map((s) => s.id)));
  const [comparaison, setComparaison] = useState("");
  const { conclusion, limites } = redaction;
  const setConclusion = (texte: string) => rediger({ ...redaction, conclusion: texte });
  const setLimites = (textes: string[]) => rediger({ ...redaction, limites: textes });
  const occupe = envois.enCours(ouverte.id);
  const section = useSection("publier-formulaire");
  const possibles = useMemo(() => comparaisonsPossibles(scenarios, retenus), [scenarios, retenus]);
  const nom = (id: string) => scenarios.find((s) => s.id === id)?.nom ?? id;

  const publier = async () => {
    const choisie = possibles.find((c) => cleComparaison(c) === comparaison) ?? null;
    const corps = corpsPublication({ scenarios: scenarios.filter((s) => retenus.has(s.id)).map((s) => s.id), comparaison: choisie, conclusion, limites },
      ouverte.revision, crypto.randomUUID());
    if (!corps) { envois.dire(ouverte, { ton: "erreur", texte: M.choisirScenario }); return; }
    await envois.publier(ouverte, corps, () => publiee(redaction));
  };

  const rPublier = resumePublier(ouverte.revision, scenarios.filter((s) => retenus.has(s.id)).length, limites.filter((l) => l.trim()).length, modifies, LANGUE);
  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-publier-formulaire>
      <SectionPliee titre={M.titre} resume={rPublier.texte} resumeHorsTraduction {...section}>
      <p className="studio-economie-avis studio-economie-info" data-etat="completes"><IconeAnalyse nom="info-circle" taille={18} /><span>{M.info}</span></p>
      {modifies && (
        <p className="studio-economie-avis" data-etat="a-verifier" role="status" data-studio-publier-non-enregistre>
          <IconeAnalyse nom="device-floppy" taille={18} /><span>{M.nonEnregistre}</span>
        </p>
      )}
      <div className="studio-economie-champs studio-economie-publier-champs">
        <div className="studio-economie-champ studio-economie-large"><span>{M.revision}</span>
          <span className="studio-economie-fixe" translate="no" data-studio-publier-revision>{gabarit(T.revisionN, ouverte.revision)}</span>
        </div>
        {scenarios.length === 0 ? <p className="studio-economie-large" role="status">{M.aucunScenario}</p> : (
          <fieldset className="studio-economie-large studio-economie-cases" data-studio-publier-scenarios>
            <legend>{M.scenarios}</legend>
            {scenarios.map((s) => (
              <label key={s.id}>
                <input type="checkbox" checked={retenus.has(s.id)} disabled={occupe} onChange={(e) => {
                  const suivants = new Set(retenus);
                  if (e.currentTarget.checked) suivants.add(s.id); else suivants.delete(s.id);
                  setRetenus(suivants);
                }} />
                <span translate="no">{s.nom}</span>
              </label>
            ))}
          </fieldset>
        )}
        <label className="studio-economie-large"><span>{M.comparaison}</span>
          <select value={possibles.some((c) => cleComparaison(c) === comparaison) ? comparaison : ""} disabled={occupe || possibles.length === 0}
            onChange={(e) => setComparaison(e.target.value)} data-studio-publier-comparaison>
            <option value="">{M.sansComparaison}</option>
            {possibles.map((c) => <option key={cleComparaison(c)} value={cleComparaison(c)} translate="no">{gabarit(T.comparaison, nom(c.reference), nom(c.compare))}</option>)}
          </select>
        </label>
        <label className="studio-economie-large" data-studio-publier-redaction><span>{M.conclusion}</span>
          <textarea value={conclusion} maxLength={2000} disabled={occupe} onChange={(e) => setConclusion(e.target.value)} data-studio-publier-conclusion />
        </label>
        <fieldset className="studio-economie-large studio-economie-limites" data-studio-publier-limites>
          <legend>{M.limites}</legend>
          {limites.map((l, i) => (
            <input key={i} data-studio-publier-limite={i} aria-label={M.limite} value={l} maxLength={2000} disabled={occupe}
              onChange={(e) => setLimites(limites.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
          <button type="button" disabled={occupe || limites.length >= 50} onClick={() => setLimites([...limites, ""])} data-studio-publier-ajouter-limite>
            <IconeAnalyse nom="plus" taille={18} />{M.ajouterLimite}
          </button>
        </fieldset>
      </div>
      <div className="studio-economie-actions">
        <button type="button" className="studio-bouton-principal" disabled={occupe || transition || scenarios.length === 0} onClick={() => void publier()} data-studio-publier-envoyer>
          <IconeAnalyse nom="file-check" taille={18} />{M.publier}
        </button>
      </div>
      </SectionPliee>
      {/* Hors de la section : l'issue d'une publication reste visible même section pliée. */}
      <Message avis={envois.avis(ouverte)} />
    </section>
  );
}

function ListePublications({ publications, scenarios, ouvrir }: {
  publications: PublicationListee[] | "erreur" | null; scenarios: readonly ScenarioNomme[]; ouvrir: (id: string) => void;
}) {
  const etudeIllisible = Array.isArray(publications) && publications.some((p) => p.situation.etat === "non-evaluee" && p.situation.motif === "etude-illisible");
  const section = useSection("publier-publications");
  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-publications aria-busy={publications === null}>
      <SectionPliee titre={M.publications} resume={resumePublications(publications, LANGUE).texte} resumeHorsTraduction {...section}>
        {etudeIllisible && <p className="studio-economie-message" data-ton="erreur" role="status" data-studio-publications-etude-illisible>{M.etudeIllisible}</p>}
      {publications === "erreur" ? <p role="alert">{M.listeIndisponible}</p>
        : publications === null ? null
        : publications.length === 0 ? <p>{M.aucunePublication}</p>
        : (
          <ul className="studio-economie-liste">
            {publications.map((p) => (
              <li key={p.id} data-studio-publication={p.id}>
                <strong translate="no">{gabarit(T.publicationN, p.id)}</strong>
                <small className="studio-economie-motif" translate="no">{gabarit(T.revisionN, p.revision)}{" · "}{gabarit(T.publieeLe, dateDuJour(p.publieLe, LANGUE))}</small>
                <PastilleSituation situation={p.situation} scenarios={scenarios} motifDeLEtude={false} />
                {p.refus && <small className="studio-economie-motif" id={`studio-publication-refus-${p.id}`} data-studio-publication-refus={p.refus}>{M.refus[p.refus]}</small>}
                <button type="button" disabled={p.refus !== null} aria-describedby={p.refus ? `studio-publication-refus-${p.id}` : undefined} onClick={() => ouvrir(p.id)} data-studio-publication-ouvrir={p.id}>
                  <IconeAnalyse nom="file-certificate" taille={18} />{M.ouvrir}
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionPliee>
    </section>
  );
}

const ETAT_TRANSMISSION = { "non-validee": [M.enAttente, "a-verifier"], approuvee: [M.approuvee, "autorise"], retiree: [M.retiree, "neutre"] } as const;

function DetailPublication({ ouverte, id, scenarios, retour }: { ouverte: EtudeOuverte; id: string; scenarios: readonly ScenarioNomme[]; retour: () => void }) {
  const base = `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(ouverte.id)}/publications/${encodeURIComponent(id)}`;
  const [detail, setDetail] = useState<PublicationDetail | "erreur" | null>(null);
  const [transmissions, setTransmissions] = useState<ReturnType<typeof lireTransmissions> | null>(null);
  const [joindre, setJoindre] = useState(true);
  const [occupe, setOccupe] = useState(false);
  const [avis, setAvis] = useState<AvisPublication>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const c = new AbortController();
    void Promise.all([
      apiRequest(base, { cache: "no-store", signal: c.signal }),
      apiRequest(`${base}/transmissions`, { cache: "no-store", signal: c.signal }),
    ]).then(([d, t]) => {
      if (c.signal.aborted) return;
      setDetail(lireDetail(d) ?? "erreur");
      setTransmissions(lireTransmissions(t));
    }, () => { if (!c.signal.aborted) setDetail("erreur"); });
    return () => c.abort();
  }, [base, generation]);

  const proposer = async (conclusion: boolean) => {
    setOccupe(true);
    try {
      await apiRequest(`${base}/transmissions`, {
        method: "POST", body: JSON.stringify({ requestId: crypto.randomUUID(), conclusion }), headers: { "Content-Type": "application/json" },
      });
      setAvis({ ton: "info", texte: M.proposee });
      setGeneration((g) => g + 1);
    } catch (e) {
      // Un droit retiré depuis l'ouverture : l'état est relu, et le motif reste sous le bouton.
      if (e instanceof ApiError && e.code === "source_reference_unavailable") setGeneration((g) => g + 1);
      setAvis({ ton: "erreur", texte: messageErreur(e, M.echec),
        sources: e instanceof ApiError && e.code === "source_reference_unavailable" ? sourcesRefusees(e.body) : [] });
    } finally {
      setOccupe(false);
    }
  };

  const autonome = ouverte.projet === null;
  const projet = transmissions?.projet ?? ouverte.projet;
  // Une autre source peut suspendre le rapport même si la source signalée reste disponible.
  const textesSources = detail && detail !== "erreur" && detail.suspendue
    ? { info: M.publicationSuspendueInfoSources, calcul: M.publicationSuspendueCalculRefuse, stockage: M.publicationSuspendueStockageRefuse }
    : { info: M.sourcesPublicationInfo, calcul: M.sourcePublicationCalculRefuse, stockage: M.sourcePublicationStockageRefuse };
  // Motif connu avant le geste : le bouton reste inactif tant qu'une source ne permet pas la transmission.
  const empechements = autonome || !detail || detail === "erreur" || detail.suspendue ? [] : transmissions?.suspendues ?? [];
  return (
    <div className="studio-economie-publication" data-studio-publication-detail={id}>
      <div className="studio-economie-actions">
        <button type="button" onClick={retour} data-studio-publication-retour><IconeAnalyse nom="arrow-back-up" taille={18} />{M.retour}</button>
      </div>
      {detail === "erreur" ? <p role="alert">{M.detailIndisponible}</p> : detail && (
        <>
          <section className="studio-economie-bloc">
            <h2 translate="no">{gabarit(T.publicationN, detail.id)}</h2>
            <p className="studio-economie-motif" translate="no">{gabarit(T.revisionN, detail.revision)}{" · "}{gabarit(T.publieeLe, dateDuJour(detail.publieLe, LANGUE))}</p>
            <PastilleSituation situation={detail.situation} scenarios={scenarios} />
            {detail.suspendue && (
              <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-publication-suspendue>{M.suspendue}</p>
            )}
          </section>
          <section className="studio-economie-bloc studio-economie-sources-publication" data-studio-publication-sources>
            <h2>{M.sourcesPublication}</h2>
            <p className="studio-economie-motif">{textesSources.info}</p>
            {detail.sources.filter((s) => !s.disponible).map((s) => (
              <p key={s.id} className="studio-economie-message" data-ton="erreur" role="alert" data-studio-publication-source-indisponible={s.id}>
                <IconeAnalyse nom="alert-triangle" taille={18} /><span>{M.sourcePublicationIndisponible.replace("{0}", motifSource(s))}</span>
              </p>
            ))}
            {detail.sources.map((s) => ({ s, usage: usageRefuseDepuisPublication(s) })).filter((x) => x.usage !== null).map(({ s, usage }) => (
              <p key={`usage-${s.id}`} className="studio-economie-message" data-ton="erreur" role="alert" data-studio-publication-source-usage-refuse={s.id}
                data-usage={usage}>
                <IconeAnalyse nom="alert-triangle" taille={18} />
                <span>{usage === "calcul" ? textesSources.calcul : textesSources.stockage}</span>
              </p>
            ))}
            {detail.sources.length === 0 ? <p>{M.sourcesPublicationAucune}</p>
              : <TableSources sources={detail.sources} titre={M.sourcesPublication} colDroits={M.colDroitsRelus} />}
          </section>
          <div className="studio-economie-grille-publier">
            <section className="studio-economie-bloc" data-studio-transmettre data-etat={autonome ? "autonome" : "projet"}>
              <h2>{M.transmettre}</h2>
              {autonome ? (
                <p className="studio-economie-avis studio-economie-info" data-studio-transmettre-autonome>
                  <IconeAnalyse nom="lock" taille={18} /><span><strong>{M.autonomeTitre}</strong>{" "}<span>{M.autonome}</span></span>
                </p>
              ) : (
                <>
                  {projet && <p><strong translate="no">{gabarit(T.projet, projet.code, projet.nom)}</strong></p>}
                  <p className="studio-economie-avis studio-economie-info" data-etat="completes"><IconeAnalyse nom="info-circle" taille={18} /><span>{M.infoTransmission}</span></p>
                  {detail.conclusion !== null && (
                    <>
                      <label className="studio-economie-case">
                        <input type="checkbox" checked={joindre} disabled={occupe} onChange={(e) => setJoindre(e.currentTarget.checked)} data-studio-transmettre-conclusion />
                        <span>{M.joindre}</span>
                      </label>
                      <p className="studio-economie-motif studio-economie-citation" translate="no">{detail.conclusion}</p>
                    </>
                  )}
                </>
              )}
              <div className="studio-economie-actions">
                <button type="button" className="studio-bouton-principal" disabled={autonome || occupe || detail.suspendue || empechements.length > 0}
                  aria-describedby={empechements.length > 0 ? "studio-economie-empechements" : undefined}
                  onClick={() => void proposer(detail.conclusion !== null && joindre)} data-studio-transmettre-proposer>
                  <IconeAnalyse nom="send" taille={18} />{M.proposer}
                </button>
              </div>
              {empechements.length > 0 ? (
                <ul className="studio-economie-message studio-economie-refus" id="studio-economie-empechements" data-ton="erreur" data-studio-transmettre-empechement>
                  <RaisonsRefus sources={empechements} />
                </ul>
              ) : <Message avis={avis} />}
            </section>
            <section className="studio-economie-bloc" data-studio-transmissions>
              <h2>{M.transmissions}</h2>
              {transmissions && transmissions.transmissions.length === 0 && <p>{M.aucuneTransmission}</p>}
              {transmissions && transmissions.transmissions.length > 0 && (
                <ul className="studio-economie-liste">
                  {transmissions.transmissions.map((t) => (
                    <li key={t.id} data-studio-transmission={t.id} data-etat={t.etat}>
                      <strong translate="no">{gabarit(T.demandeN, t.id)}</strong>
                      <span className="studio-economie-ligne">
                        <span className="studio-economie-pastille" data-etat={ETAT_TRANSMISSION[t.etat][1]}>{ETAT_TRANSMISSION[t.etat][0]}</span>
                        <small className="studio-economie-motif" translate="no">{gabarit(T.proposeeLe, dateDuJour(t.creeLe, LANGUE))}</small>
                        {t.decideLe && <small className="studio-economie-motif" translate="no">{gabarit(T.decideeLe, dateDuJour(t.decideLe, LANGUE))}</small>}
                      </span>
                      {t.etat !== "retiree" && transmissions.suspendues.length > 0 && <Suspension sources={transmissions.suspendues} />}
                      {t.motif && <small className="studio-economie-motif"><span>{M.motif}</span>{" "}<span translate="no">{t.motif}</span></small>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * `enregistres` : scénarios de la révision enregistrée, seuls proposés au formulaire, car la publication fige cette
 * révision (revue D #881) ; `scenarios` : état courant, pour nommer ce qui a changé depuis une publication.
 */
export function PublierEtude({ ouverte, scenarios, enregistres, occupe = false, redaction, rediger, envois, publiee }: {
  ouverte: EtudeOuverte | null; scenarios: readonly ScenarioNomme[]; enregistres: readonly ScenarioNomme[]; occupe?: boolean;
  redaction: RedactionPublication | null; rediger: (r: RedactionPublication) => void;
  envois: PublicationsEnCours; publiee: (envoyee: RedactionPublication) => void;
}) {
  // Revues B et D #881 : la liste porte l'étude et la révision qui l'ont produite ; une autre étude ou révision ne
  // l'affiche pas (ni ancien badge, ni publication d'une autre étude ouvrable) tant que sa relecture n'est pas revenue.
  const [lue, setLue] = useState<{ cle: string; publications: PublicationListee[] | "erreur" } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const id = ouverte?.id ?? null;
  // Revue C #881 : une nouvelle révision de la même étude relit la liste (situation « à jour » ou « postérieure »).
  const revision = ouverte?.revision ?? null;
  const relire = useCallback(() => setGeneration((g) => g + 1), []);

  const cle = id === null ? null : `${id}@${revision ?? ""}`;
  useEffect(() => {
    setDetail(null);
    if (id === null || cle === null) { setLue(null); return; }
    const c = new AbortController();
    void apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(id)}/publications`, { cache: "no-store", signal: c.signal })
      .then((r) => { if (!c.signal.aborted) setLue({ cle, publications: lirePublications(r) }); },
        () => { if (!c.signal.aborted) setLue({ cle, publications: "erreur" }); });
    return () => c.abort();
  }, [id, cle, generation, envois.recues]);
  const publications = lue !== null && lue.cle === cle ? lue.publications : null;

  if (!ouverte) return <section className="studio-economie-bloc" data-studio-publier-sans-etude><p role="status">{M.sansEtude}</p></section>;
  if (detail !== null) return <DetailPublication ouverte={ouverte} id={detail} scenarios={scenarios} retour={() => { setDetail(null); relire(); }} />;
  return (
    <div className="studio-economie-grille-publier">
      <FormulairePublication key={`${ouverte.id}-${ouverte.revision}`} ouverte={ouverte} scenarios={enregistres}
        modifies={scenarios !== enregistres && JSON.stringify(scenarios) !== JSON.stringify(enregistres)} transition={occupe}
        redaction={redactionDe(redaction, ouverte.id, ouverte.revision)} rediger={rediger} envois={envois} publiee={publiee} />
      <ListePublications publications={publications} scenarios={scenarios} ouvrir={setDetail} />
    </div>
  );
}
