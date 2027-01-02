import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { DiagnosticTerritorial } from "@parcours/domain-model";
import { LANGUE } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import { MESSAGES_ANALYSES } from "../messages";
import { ColonneEtudes, ConflitEnregistrement, FormulaireCadre, useEtudeEconomique } from "./CadrerEtude";
import { conventionsDeSaisie, dateAffichee } from "./cadre-etude";
import { DonneesEtude, ListeRubriques, rubriquesEtude } from "./DonneesEtude";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumeRubriques } from "./resumes-sections";
import { DemandeEtude } from "./DemandeEtude";
import { sansDemandesOrphelines } from "./diagnostic";
import { sourcesDuDocument } from "./donnees-etude";
import { sansPlagesOrphelines } from "./comparaison";
import { ComparaisonEtude } from "./ComparaisonEtude";
import { BarreScenarios, EstimationEtude } from "./EstimationEtude";
import { useMesuresRecues } from "./MesuresRecues";
import { nouveauScenario } from "./estimation";
import { indisponiblesDe, SourcesIndisponibles } from "./requalification";
import { apresPublication, champRedaction, redactionEnAttente, type RedactionPublication } from "./publication";
import { usePublicationsEnCours } from "./publications-en-cours";
import { PublierEtude } from "./PublierEtude";
import { FournisseurBrouillons, useBrouillons, type LieuFormulaire } from "./brouillons";
import { cleFormulaire, EtudeDesFormulaires, formulaireCommence, noterVueQuittee, vueQuittee } from "./etude-quittee";
import { useBrouillonGarde } from "../../../../lib/use-saisie-gardee";
import { QuitterSaisie } from "./QuitterSaisie";
import { RepartirDeRevision, RevisionConsultee } from "./RevisionConsultee";
import { FournisseurSections, useSection, useSectionsEtude } from "./sections-etude";
import { ID_AVIS_ETUDE, pointerChamp, type ChampErreur } from "./champ-erreur";
import { MESSAGES_CADRE as MC, MESSAGES_COMPARER as MK, MESSAGES_DONNEES as MD, MESSAGES_ECONOMIE as M, MESSAGES_PUBLIER as MP, ONGLET_CADRER_STUDIO06 } from "./messages";
import "./analyse-economique.css";

/**
 * Rubriques « Territoire et sources » de l'onglet Analyser : mêmes états que l'onglet Données, la Démographie et
 * la Demande suivant le diagnostic déclaré (ECO-L05).
 */
function SourcesEconomiques({ diagnostic }: { diagnostic: DiagnosticTerritorial }) {
  const declare = diagnostic.territoires.length > 0 || diagnostic.indicateurs.length > 0;
  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-analyse-economique-rubriques data-etat={declare ? "declare" : "non-qualifie"}>
      <SectionPliee titre={M.sources} resume={resumeRubriques(rubriquesEtude(diagnostic), LANGUE).texte} resumeHorsTraduction {...useSection("analyser-sources")}>
        {diagnostic.territoires.length === 0 ? <p>{M.territoire}</p>
          : <p translate="no">{diagnostic.territoires.map((t) => t.nom).join(", ")}</p>}
        <h2>{M.statutSources}</h2>
        <ListeRubriques diagnostic={diagnostic} />
      </SectionPliee>
    </section>
  );
}

const ONGLETS = ["cadrer", "donnees", "analyser", "comparer", "publier"] as const;
/** Devise déclarée dans Cadrer, seulement si c'est un code à trois lettres ; sinon aucune. */
const deviseDeclaree = (d: string | null) => (d !== null && /^[A-Z]{3}$/.test(d) ? d : null);
type Onglet = (typeof ONGLETS)[number];
/** Horizon de Cadrer retenu seulement s'il est un entier de 1 à 1 200 périodes (sinon Cadrer le signale). */
const validHorizon = (h: number | null) => (h !== null && Number.isSafeInteger(h) && h >= 1 && h <= 1200 ? h : null);

export default function PageAnalyseEconomique({ etudeInitiale = null }: { etudeInitiale?: string | null }) {
  const etude = useEtudeEconomique();
  // Retour sur une saisie non enregistrée : l'onglet et le scénario quittés, pour que le formulaire commencé soit là où il était.
  const [vue] = useState(() => vueQuittee(etude.cle));
  const [onglet, setOnglet] = useState<Onglet>(() => ONGLETS.find((o) => o === vue?.onglet) ?? "cadrer");
  // Scénario affiché dans Analyser : la barre au-dessus des sections le choisit pour la demande, les postes et les flux.
  const [scenarioActif, setScenarioActif] = useState<string | null>(vue?.scenario ?? null);
  // L'avis, objet neuf à chaque refus, même identique au précédent : la section se rouvre et le champ est repointé.
  const avisRefus = etude.avis?.ton === "erreur" && etude.avis.champ ? etude.avis : null;
  const champRefuse = avisRefus?.champ ?? null;
  // Sections pliées par défaut ; sur une première étude vide, « Étude » (question et périmètre) est ouverte.
  // Section en cause du dernier enregistrement refusé : son résumé dit « Bloquant » jusqu'au prochain avis.
  const refus = useMemo<ReadonlySet<string>>(() => new Set(champRefuse ? [champRefuse.section] : []), [champRefuse]);
  const sections = useSectionsEtude(["cadrer-etude"], refus, champRefuse);
  const { reinitialiser, basculer } = sections;
  const pointer = useRef<ChampErreur | null>(null);
  // Enregistrement refusé : l'onglet et la section du champ en cause s'ouvrent, puis le champ reçoit la vue et le focus.
  useEffect(() => {
    const c = avisRefus?.champ;
    if (!c) { pointer.current = null; return; }
    setOnglet(c.onglet);
    if (c.scenario) setScenarioActif(c.scenario);
    basculer(c.section, true);
    pointer.current = c;
  }, [avisRefus, basculer]);
  useEffect(() => {
    const c = pointer.current;
    if (!c || onglet !== c.onglet) return;
    const panneau = document.getElementById(`studio-economie-panneau-${c.onglet}`);
    if (panneau && pointerChamp(panneau, c)) pointer.current = null;
  });
  const mesures = useMesuresRecues(etude.ouverte?.id ?? null, etude.ouverte?.revision ?? null, onglet === "analyser");
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titre.current?.focus(); }, []);
  // Étude demandée par l'adresse (page du projet) : ouverte à l'arrivée, comme depuis la liste.
  // Une étude commencée et pas encore créée est gardée quand on quitte la page : là aussi, l'écran demande avant de l'effacer.
  const { ouvrir, aPerdre, cle, ouverte } = etude;
  const demandee = useRef<string | null>(null);
  useEffect(() => {
    // Une seule fois par adresse : « Nouvelle étude » ensuite ne la rouvre pas.
    if (!etudeInitiale || demandee.current === etudeInitiale) return;
    demandee.current = etudeInitiale;
    // Déjà rouverte avec sa saisie.
    if (ouverte?.id === etudeInitiale) return;
    if (aPerdre() || formulaireCommence(cle)) setDepart({ vers: "ouvrir", id: etudeInitiale }); else void ouvrir(etudeInitiale);
  }, [etudeInitiale, ouvrir, aPerdre, cle, ouverte]);
  // « Nouvelle étude » et « Ouvrir » : rien de saisi ne disparaît sans un choix (relecture du 22.12.2026, P2).
  const brouillons = useBrouillons();
  const [redaction, setRedaction] = useBrouillonGarde<RedactionPublication | null>(cleFormulaire(cle, "publication"), null, redactionEnAttente);
  /** « Revenir au formulaire » depuis une publication ouverte : l'onglet repart de son formulaire. */
  const [retours, setRetours] = useState(0);
  const envois = usePublicationsEnCours();
  const publicationEnAttente = redactionEnAttente(redaction);
  const champPublier = champRedaction(redaction);
  useEffect(() => (publicationEnAttente
    ? brouillons.ajouter({ onglet: "publier", section: "publier-formulaire", bloc: champPublier }) : undefined), [publicationEnAttente, champPublier, brouillons]);
  const [depart, setDepart] = useState<{ vers: "nouvelle" } | { vers: "ouvrir"; id: string } | null>(null);
  const [rappel, setRappel] = useState<object | null>(null);
  // Au retour, la section d'un formulaire commencé est ouverte : il ne se cache pas dans une section pliée.
  useEffect(() => { for (const s of brouillons.sections()) basculer(s, true); }, []);
  const quittee = useRef({ cle, onglet, scenario: scenarioActif });
  useEffect(() => { quittee.current = { cle, onglet, scenario: scenarioActif }; });
  useEffect(() => () => { const { cle: c, ...v } = quittee.current; noterVueQuittee(c, v); }, []);
  /** « Revenir au formulaire » : le formulaire commencé reçoit la vue et le focus, onglet et section ouverts. */
  const formulaire = useRef<LieuFormulaire | null>(null);
  const revenir = () => {
    const l = brouillons.premier();
    if (!l) return;
    formulaire.current = l;
    if (l.onglet === "publier") setRetours((n) => n + 1);
    setOnglet(l.onglet);
    basculer(l.section, true);
  };
  useEffect(() => {
    const l = formulaire.current;
    if (!l || onglet !== l.onglet) return;
    const bloc = document.querySelector<HTMLElement>(`#studio-economie-panneau-${l.onglet} ${l.bloc}`);
    const champ = bloc?.matches("input, select, textarea") ? bloc : bloc?.querySelector<HTMLElement>("input, select, textarea");
    if (!champ || champ.closest("details:not([open])")) return;
    formulaire.current = null;
    champ.scrollIntoView({ block: "center" });
    champ.focus({ preventScroll: true });
  });
  const partir = (d: NonNullable<typeof depart>) => {
    setDepart(null);
    setRappel(null);
    if (d.vers === "nouvelle") { setRedaction(null); etude.nouvelle(); reinitialiser(["cadrer-etude"]); return; }
    reinitialiser();
    // La conclusion n'est effacée qu'une fois l'autre étude ouverte : une ouverture qui échoue ne perd rien.
    void ouvrir(d.id).then((faite) => { if (faite) setRedaction((r) => (r === redaction ? null : r)); });
  };
  const demander = (d: NonNullable<typeof depart>) => { if (etude.aPerdre() || !brouillons.aucun()) setDepart(d); else partir(d); };
  // Fenêtre refermée sur un refus : elle rendait la page inerte, le champ ou l'avis reçoit la vue maintenant.
  useEffect(() => {
    if (!rappel) return;
    const c = avisRefus?.champ;
    const panneau = c ? document.getElementById(`studio-economie-panneau-${c.onglet}`) : null;
    if (c && panneau && pointerChamp(panneau, c)) return;
    document.getElementById(ID_AVIS_ETUDE)?.scrollIntoView({ block: "center" });
  }, [rappel, avisRefus]);
  // Un poste, un scénario ou un mode de valorisation retiré emporte la plage qui portait sur sa valeur.
  const { scenarios, setSensibilites, setDiagnostic } = etude;
  useEffect(() => {
    setSensibilites((c) => { const r = sansPlagesOrphelines(scenarios, c); return r.length === c.length ? c : r; });
    // ECO-L05 : la demande d'un scénario retiré disparaît avec lui.
    setDiagnostic((d) => sansDemandesOrphelines(d, scenarios));
  }, [scenarios, setSensibilites, setDiagnostic]);
  const conventions = conventionsDeSaisie(etude.saisie, LANGUE);
  const devise = deviseDeclaree(conventions.devise);
  // Change seulement quand l'éditeur repart du serveur : un enregistrement ne vide pas un formulaire en cours.
  const { version } = etude;
  const indisponibles = useMemo(() => indisponiblesDe(etude.sources), [etude.sources]);
  const clavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = ONGLETS.indexOf(onglet) + (e.key === "ArrowRight" ? 1 : ONGLETS.length - 1);
    const suivant = ONGLETS[i % ONGLETS.length]!;
    setOnglet(suivant);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-studio-economie-onglet="${suivant}"]`)?.focus();
  };
  return (
    <section className="studio-welcome studio-page studio-economie" data-studio-analyse-economique>
      <header className="studio-page-entete">
        <h1 ref={titre} id="studio-analyse-economique-titre" tabIndex={-1}>{MESSAGES_ANALYSES.titreEconomique}</h1>
        <span className="studio-badge" data-studio-economie-mode={etude.ouverte ? "enregistree" : "session"}>
          {etude.ouverte ? MC.enregistree.replace("{0}", String(etude.ouverte.revision)) : MC.sessionVide}
        </span>
      </header>
      <div className="studio-economie-actions">
        <button type="button" className="studio-bouton-principal" disabled={etude.occupe || etude.reprise || etude.aRelire || etude.conflit !== null} onClick={() => { setRappel(null); void etude.enregistrer(); }} data-studio-etude-enregistrer>
          <IconeAnalyse nom="device-floppy" taille={18} />{etude.ouverte ? MC.enregistrerRevision : MC.enregistrer}
        </button>
        <button type="button" onClick={() => demander({ vers: "nouvelle" })} data-studio-etude-nouvelle>
          <IconeAnalyse nom="file-plus" taille={18} />{MC.nouvelle}
        </button>
      </div>
      {depart && (
        <QuitterSaisie vers={depart.vers} etat={etude.etatSaisie} brouillons={brouillons.enCours()} enregistrer={etude.enregistrerDabord}
          continuer={() => partir(depart)} annuler={() => setDepart(null)} corriger={(raison) => { setDepart(null); if (raison === "brouillon") revenir(); else setRappel({}); }} />
      )}
      {etude.avis && (
        <p className="studio-economie-message" id={ID_AVIS_ETUDE} role={etude.avis.ton === "erreur" ? "alert" : "status"} data-ton={etude.avis.ton} data-studio-etude-avis>
          {etude.avis.texte}
        </p>
      )}
      {etude.avis?.relire && (
        <div className="studio-economie-actions">
          <button type="button" disabled={etude.occupe} onClick={etude.relire} data-studio-etude-relire>{MC.relireEtude}</button>
        </div>
      )}
      {etude.conflit && <ConflitEnregistrement conflit={etude.conflit} reprendre={etude.reprendreAutre} remplacer={etude.remplacer} />}
      <RevisionConsultee consultation={etude.consultation} fermer={etude.fermerConsultation}
        actions={etude.consultation.etat === "ouverte" && etude.ouverte && (
          <RepartirDeRevision key={etude.consultation.lue.revision} revision={etude.consultation.lue.revision} actuelle={etude.ouverte.revision}
            modifiee={etude.modifiee} occupe={etude.occupe || etude.aRelire} repartir={etude.repartir} />
        )} />
      <div className="studio-economie-onglets" role="tablist" aria-label={MC.onglets} onKeyDown={clavier}>
        {ONGLETS.map((id) => (
          <button key={id} type="button" role="tab" id={`studio-economie-onglet-${id}`} aria-controls={`studio-economie-panneau-${id}`}
            aria-selected={onglet === id} tabIndex={onglet === id ? 0 : -1} onClick={() => setOnglet(id)} data-studio-economie-onglet={id}>
            {id === "cadrer" ? <span translate="no">{ONGLET_CADRER_STUDIO06[LANGUE]}</span> : id === "donnees" ? MD.onglet : id === "analyser" ? MC.analyser : id === "comparer" ? MK.onglet : MP.onglet}
          </button>
        ))}
      </div>
      <FournisseurSections valeur={sections.valeur}>
      <EtudeDesFormulaires.Provider value={cle}>
      <FournisseurBrouillons valeur={brouillons}>
      <SourcesIndisponibles.Provider value={indisponibles}>
      {/* Reprise d'une révision en cours : tous les champs de l'étude sont bloqués jusqu'à la fin (relecture, P1). */}
      <fieldset className="studio-economie-verrou" disabled={etude.reprise || etude.aRelire} data-studio-etude-reprise={etude.reprise ? "en-cours" : etude.aRelire ? "a-relire" : undefined}>
      <div role="tabpanel" id="studio-economie-panneau-cadrer" aria-labelledby="studio-economie-onglet-cadrer" hidden={onglet !== "cadrer"}>
        <div className="studio-economie-grille">
          <div><FormulaireCadre saisie={etude.saisie} modifier={etude.setSaisie} rattachement={etude.rattachement} /></div>
          <ColonneEtudes liste={etude.liste} ouverte={etude.ouverte} occupe={etude.occupe} ouvrir={(id) => demander({ vers: "ouvrir", id })}
            consulter={etude.consulter} consultee={etude.consultation.etat === "fermee" ? null : etude.consultation.etat === "ouverte" ? etude.consultation.lue.revision : etude.consultation.revision} />
        </div>
      </div>
      <div role="tabpanel" id="studio-economie-panneau-donnees" aria-labelledby="studio-economie-onglet-donnees" hidden={onglet !== "donnees"}>
        <DonneesEtude version={version} sources={etude.sources} modifier={etude.setSources} actif={onglet === "donnees"}
          diagnostic={etude.diagnostic} modifierDiagnostic={etude.setDiagnostic} />
      </div>
      <div role="tabpanel" id="studio-economie-panneau-analyser" aria-labelledby="studio-economie-onglet-analyser" hidden={onglet !== "analyser"}>
        <BarreScenarios scenarios={etude.scenarios} actif={etude.scenarios.find((s) => s.id === scenarioActif)?.id ?? etude.scenarios[0]?.id ?? null}
          choisir={setScenarioActif} ajouter={() => { const s = nouveauScenario(etude.scenarios); etude.setScenarios((c) => [...c, s]); setScenarioActif(s.id); }} />
        <DemandeEtude key={`demande-${version}`} diagnostic={etude.diagnostic} modifier={etude.setDiagnostic} scenarios={etude.scenarios}
          sources={sourcesDuDocument(etude.sources)} actif={scenarioActif} />
        <EstimationEtude key={version} actif={scenarioActif} choisir={setScenarioActif} pas={conventions.pas} horizon={validHorizon(conventions.horizon)}
          date={conventions.dateReference === null ? null : dateAffichee(conventions.dateReference, LANGUE)} scenarios={etude.scenarios} modifier={etude.setScenarios} sources={sourcesDuDocument(etude.sources)}
          devise={devise} enregistres={etude.enregistres} mesures={mesures} />
        <SourcesEconomiques diagnostic={etude.diagnostic} />
      </div>
      <div role="tabpanel" id="studio-economie-panneau-comparer" aria-labelledby="studio-economie-onglet-comparer" hidden={onglet !== "comparer"}>
        <ComparaisonEtude key={version} scenarios={etude.scenarios}
          sensibilites={etude.sensibilites} modifier={etude.setSensibilites} sources={sourcesDuDocument(etude.sources)} devise={devise} />
      </div>
      <div role="tabpanel" id="studio-economie-panneau-publier" aria-labelledby="studio-economie-onglet-publier" hidden={onglet !== "publier"}>
        {onglet === "publier" && <PublierEtude key={retours} ouverte={etude.ouverte} scenarios={etude.scenarios} enregistres={etude.enregistres} occupe={etude.occupe} redaction={redaction} rediger={setRedaction}
          envois={envois} publiee={(envoyee) => setRedaction((r) => apresPublication(r, envoyee))} />}
      </div>
      </fieldset>
      </SourcesIndisponibles.Provider>
      </FournisseurBrouillons>
      </EtudeDesFormulaires.Provider>
      </FournisseurSections>
    </section>
  );
}
