import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  canonique, controlerDiagnostic, controlerSensibilites, diagnosticVide, lireEtudeEconomique, type DiagnosticTerritorial, type EtudeEconomique, type ScenarioEconomique,
  type Sensibilite,
} from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../../lib/api";
import { LANGUE } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import { gabarit as gabaritValeurs } from "./gabarit";
import { resumeConventions, resumeEtude, resumeEtudes, resumeRevisions } from "./resumes-sections";
import { useRefus, useSection } from "./sections-etude";
import { CHAMPS_ERREUR, champDuCadre, champMetre, champPlage, indexRefus, type ChampErreur } from "./champ-erreur";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import {
  conventionsNonDeclarees, documentDeSaisie, nouvelleSaisieCadre, projetAffiche, projetsRattachables, revisionDuRattachement, saisieDeDocument,
  type ProjetRattachable, type SaisieCadre,
} from "./cadre-etude";
import { appliquerRefus, lireSourcesVues, sourcesDuDocument, type SourceVue } from "./donnees-etude";
import { postesLiesMetre, sourcesOrphelines } from "./estimation";
import { MESSAGES_CADRE as M, MESSAGES_COMPARER as MK, MESSAGES_DIAGNOSTIC as MG, MESSAGES_DONNEES as MD, MESSAGES_ESTIMATION as ME, MESSAGES_POSTES as MP,
  MESSAGES_RATTACHEMENT as MR, MESSAGES_REVISION as MV, TEXTES_RATTACHEMENT_STUDIO06, TEXTES_REVISION_STUDIO06,
} from "./messages";
import { lireProjet, type ProjetRattache } from "./publication";
import type { Consultation } from "./RevisionConsultee";

export const API_ETUDES_ECONOMIQUES = "/studio06/api/etudes";
const gabarit = (motif: string, valeur: string | number) => motif.replace("{0}", () => String(valeur));

/** Date et heure en heure suisse, au format de la langue de l'interface. */
export function dateEnregistrement(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parties = Object.fromEntries(new Intl.DateTimeFormat("fr-CH", {
    timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((p) => [p.type, p.value]));
  const jour = `${parties.day}.${parties.month}.${parties.year}`;
  return LANGUE === "en" ? `${jour} ${parties.hour}:${parties.minute}` : `${jour} à ${parties.hour} h ${parties.minute}`;
}

interface EntreeListe { id: string; revision: number; question: string | null; enregistre_le: string }
/** `reprise_de` : révision dont celle-ci reprend le contenu (« Repartir de cette révision »), sinon null. */
export interface RevisionListe { revision: number; enregistre_le: string; reprise_de?: number | null }

/**
 * Empreinte de ce que l'éditeur tient (cadre, sources, scénarios, sensibilités, diagnostic) : la même qu'au chargement,
 * l'éditeur n'a pas de modification non enregistrée. Pur.
 */
export function empreinteEditeur(saisie: SaisieCadre, sources: readonly SourceVue[], scenarios: readonly ScenarioEconomique[],
  sensibilites: readonly Sensibilite[], diagnostic: DiagnosticTerritorial): string {
  return canonique({ saisie, sources: sourcesDuDocument([...sources]), scenarios, sensibilites, diagnostic });
}

/** Issue de « Repartir de cette révision » : créée, ou refusée avec son texte (la révision reste consultable). */
export type IssueReprise = { ok: true } | { ok: false; texte: string };

/**
 * Texte d'un refus du serveur pour « Repartir » (aucune révision n'a été créée), ou `null` si l'issue est inconnue :
 * pas de réponse, ou une panne du serveur. L'écran relit alors l'état du serveur avant de dire quoi que ce soit.
 */
export function texteRefusReprise(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) return null;
  if (e.status === 409) return M.conflit;
  if (e.status === 422) {
    if (e.code === "source_reference_unavailable") return MV.refusSource;
    if (e.code === "project_not_accessible") return MV.refusProjet;
    return MV.refusRegles;
  }
  return MV.refusRegles;
}

/**
 * Issue d'une reprise sans réponse, d'après l'étude relue : tête inchangée, rien n'a été créé ; une révision de plus
 * qui reprend `reprise`, elle a été créée ; sinon une autre révision est arrivée entre-temps. Pur.
 */
export function issueRelue(avant: number, reprise: number, relue: { revision: number; revisions: readonly RevisionListe[] }):
  "non-creee" | "creee" | "autre" {
  if (relue.revision === avant) return "non-creee";
  const tete = relue.revisions.find((r) => r.revision === relue.revision);
  return relue.revision === avant + 1 && tete?.reprise_de === reprise ? "creee" : "autre";
}
/** `projet` : projet de rattachement relu à l'ouverture (L08c) ; `null` pour une étude autonome. */
export interface EtudeOuverte { id: string; revision: number; revisions: RevisionListe[]; projet: ProjetRattache | null }

type Liste = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; etudes: EntreeListe[] };
/** `champ` : champ ou section en cause d'un enregistrement refusé, que la page ouvre et pointe. */
type Avis = { ton: "info" | "erreur"; texte: string; champ?: ChampErreur } | null;

/** ECO-L08d : liste des projets rattachables, lue seulement à la demande (aucun projet lu à l'ouverture de Studio 06). */
type ChoixProjets = { etat: "ferme" } | { etat: "chargement" } | { etat: "erreur" } | { etat: "liste"; projets: ProjetRattachable[] };
/** Projet enregistré de l'étude ouverte : code et nom relus, première révision rattachée. */
type ProjetEnregistre = (ProjetRattache & { revision: number | null }) | null;
export interface Rattachement {
  choix: ChoixProjets;
  enregistre: ProjetEnregistre;
  refus: boolean;
  proposer: () => void;
  rester: () => void;
}
const TR = TEXTES_RATTACHEMENT_STUDIO06[LANGUE];

/**
 * Projet d'une étude rattachée, relu par le serveur avec l'étude (code et nom, L08c), et révision où le rattachement a
 * été enregistré.
 */
async function lireProjetEnregistre(o: EtudeOuverte, signal: AbortSignal): Promise<ProjetEnregistre> {
  if (!o.projet) return null;
  const { id, revision: tete } = o;
  // Une révision illisible laisse la révision du rattachement inconnue : l'étude s'ouvre quand même, sans la ligne.
  const revision = await revisionDuRattachement(tete, async (r) => {
    if (r === tete) return true;
    const v = await apiRequest<{ etude?: { rattachement?: { type?: string } } }>(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(id)}/versions/${r}`, { cache: "no-store", signal });
    return v?.etude?.rattachement?.type === "projet";
  }).catch(() => null);
  if (signal.aborted) return null;
  return { ...o.projet, revision };
}

function ChampFixe({ libelle, valeur }: { libelle: string; valeur: string }) {
  return <div className="studio-economie-champ"><span>{libelle}</span><span className="studio-economie-fixe">{valeur}</span></div>;
}

/** Champ « Rattachement » du bloc Étude (ECO-L08d, maquette visée en quatre états). */
function ChampRattachement({ saisie, modifier, r }: { saisie: SaisieCadre; modifier: (s: SaisieCadre) => void; r: Rattachement }) {
  const libelle = <span translate="no">{TR.libelle}</span>;
  if (r.enregistre) {
    const p = r.enregistre;
    return (
      <>
        <div className="studio-economie-champ" data-studio-rattachement="rattachee">
          {libelle}
          <span className="studio-economie-fixe" translate="no">{TR.projet.replace("{0}", () => projetAffiche(p))}</span>
        </div>
        {p.revision !== null && (
          <p className="studio-economie-motif studio-economie-large" translate="no" data-studio-rattachement-definitif>{TR.definitif.replace("{0}", String(p.revision))}</p>
        )}
      </>
    );
  }
  if (r.choix.etat === "ferme") {
    return (
      <>
        <div className="studio-economie-champ" data-studio-rattachement="autonome">{libelle}<span className="studio-economie-fixe">{M.autonome}</span></div>
        <div className="studio-economie-champ">
          <span aria-hidden="true">&nbsp;</span>
          <button type="button" onClick={r.proposer} data-studio-rattachement-proposer><IconeAnalyse nom="link" taille={18} />{MR.rattacher}</button>
        </div>
        <p className="studio-economie-motif studio-economie-large">{MR.aide}</p>
      </>
    );
  }
  const projets = r.choix.etat === "liste" ? r.choix.projets : [];
  const choisi = projets.find((p) => p.id === saisie.projet);
  return (
    <>
      <label data-studio-rattachement="choix">
        <span>{MR.projet}</span>
        <select aria-label={MR.projet} value={saisie.projet} disabled={r.choix.etat !== "liste"}
          onChange={(e) => modifier({ ...saisie, projet: e.target.value })} data-studio-rattachement-projet>
          <option value="">{MR.choisir}</option>
          {projets.map((p) => <option key={p.id} value={p.id} translate="no">{projetAffiche(p)}</option>)}
        </select>
      </label>
      <div className="studio-economie-champ">
        <span aria-hidden="true">&nbsp;</span>
        <button type="button" onClick={r.rester} data-studio-rattachement-rester><IconeAnalyse nom="x" taille={18} />{MR.rester}</button>
      </div>
      {r.refus ? <p className="studio-economie-message studio-economie-large" data-ton="erreur" role="alert" data-studio-rattachement-refus>{MR.refus}</p>
        : r.choix.etat === "chargement" ? <p className="studio-economie-motif studio-economie-large" role="status">{MR.chargement}</p>
        : r.choix.etat === "erreur" ? <p className="studio-economie-message studio-economie-large" data-ton="erreur" role="alert">{MR.lectureImpossible}</p>
        : projets.length === 0 ? <p className="studio-economie-motif studio-economie-large">{MR.aucun}</p>
        : choisi ? <p className="studio-economie-message studio-economie-large" data-ton="info" role="status" translate="no" data-studio-rattachement-avis>{TR.avis.replace("{0}", () => projetAffiche(choisi))}</p>
        : null}
    </>
  );
}

export function FormulaireCadre({ saisie, modifier, rattachement }: {
  saisie: SaisieCadre; modifier: (s: SaisieCadre) => void; rattachement: Rattachement;
}) {
  const champ = <K extends keyof SaisieCadre>(cle: K) => (valeur: SaisieCadre[K]) => modifier({ ...saisie, [cle]: valeur });
  const manquantes = conventionsNonDeclarees(saisie, LANGUE);
  // Le nom accessible de la question vient du seul libellé : une zone de texte montée déjà remplie
  // porterait sinon son contenu dans le texte du label qui l'enveloppe.
  const idQuestion = useId();
  const sectionEtude = useSection("cadrer-etude");
  const sectionConventions = useSection("cadrer-conventions");
  // Après un enregistrement refusé pour la question ou le périmètre, leur manque devient « Bloquant ».
  const rEtude = resumeEtude(saisie, useRefus("cadrer-etude"), LANGUE);
  const rConventions = resumeConventions(saisie, LANGUE);
  return (
    <>
      <div className="studio-economie-bloc studio-economie-pliable">
      <SectionPliee titre={M.etude} resume={rEtude.texte} ton={rEtude.bloquant ? "erreur" : undefined} resumeHorsTraduction {...sectionEtude}>
      <fieldset data-studio-cadre-etude>
        <legend className="studio-economie-cachee">{M.etude}</legend>
        <div className="studio-economie-champs">
          <label className="studio-economie-large"><span id={idQuestion}>{M.question}</span>
            <textarea aria-labelledby={idQuestion} value={saisie.question} maxLength={2000} onChange={(e) => champ("question")(e.target.value)} data-studio-cadre-question />
          </label>
          <ChampFixe libelle={M.responsable} valeur={M.vous} />
          <ChampRattachement saisie={saisie} modifier={modifier} r={rattachement} />
          <label><span>{M.perimetre}</span>
            <input value={saisie.perimetre} maxLength={2000} onChange={(e) => champ("perimetre")(e.target.value)} data-studio-cadre-perimetre />
          </label>
          <label><span>{M.usage}</span>
            <input value={saisie.usage} maxLength={2000} onChange={(e) => champ("usage")(e.target.value)} data-studio-cadre-usage />
          </label>
        </div>
      </fieldset>
      </SectionPliee>
      </div>
      <div className="studio-economie-bloc studio-economie-pliable">
      <SectionPliee titre={M.conventions} resume={rConventions.texte} ton={rConventions.bloquant ? "erreur" : undefined} resumeHorsTraduction {...sectionConventions}>
      <fieldset data-studio-cadre-conventions>
        <legend className="studio-economie-cachee">{M.conventions}</legend>
        <div className="studio-economie-champs">
          <label><span>{M.devise}</span>
            <input value={saisie.devise} maxLength={3} autoCapitalize="characters" spellCheck={false}
              onChange={(e) => champ("devise")(e.target.value)} data-studio-cadre-devise />
          </label>
          <label><span>{M.date}</span>
            <input inputMode="numeric" placeholder={M.formatDate} value={saisie.dateReference} maxLength={10}
              onChange={(e) => champ("dateReference")(e.target.value)} data-studio-cadre-date />
          </label>
          <label><span>{M.taxes}</span>
            <select aria-label={M.taxes} value={saisie.taxes} onChange={(e) => champ("taxes")(e.target.value as SaisieCadre["taxes"])} data-studio-cadre-taxes>
              <option value="">{M.nonDeclare}</option>
              <option value="hors-taxes">{M.horsTaxes}</option>
              <option value="toutes-taxes-comprises">{M.ttc}</option>
            </select>
          </label>
          <label><span>{M.montants}</span>
            <select aria-label={M.montants} value={saisie.montants} onChange={(e) => champ("montants")(e.target.value as SaisieCadre["montants"])} data-studio-cadre-montants>
              <option value="">{M.nonDeclare}</option>
              <option value="courants">{M.courants}</option>
              <option value="date-reference">{M.aDate}</option>
            </select>
          </label>
          <label><span>{M.surfaces}</span>
            <input value={saisie.definitionSurface} maxLength={2000} onChange={(e) => champ("definitionSurface")(e.target.value)} data-studio-cadre-surfaces />
          </label>
          <label><span>{M.pas}</span>
            <select aria-label={M.pas} value={saisie.pas} onChange={(e) => champ("pas")(e.target.value as SaisieCadre["pas"])} data-studio-cadre-pas>
              <option value="">{M.nonDeclare}</option>
              <option value="mois">{M.mois}</option>
              <option value="annee">{M.annee}</option>
            </select>
          </label>
          <label><span>{M.horizon}</span>
            <input inputMode="numeric" value={saisie.horizon} onChange={(e) => champ("horizon")(e.target.value)} data-studio-cadre-horizon />
          </label>
        </div>
        <p className="studio-economie-avis" role="status" data-etat={manquantes.length ? "manquantes" : "completes"} data-studio-cadre-avis>
          {manquantes.length === 0 ? M.aucuneManquante : (
            <>
              <span>{M.avisManquantes}</span>{" "}
              {manquantes.map((m, i) => <span key={m}>{i > 0 ? ", " : ""}<span>{m}</span></span>)}
              <span>.</span>{" "}<span>{M.avisSuite}</span>
            </>
          )}
        </p>
      </fieldset>
      </SectionPliee>
      </div>
    </>
  );
}

function lireOuverte(brut: unknown): { ouverte: EtudeOuverte; etude: EtudeEconomique; sources: SourceVue[] } {
  const b = brut as { id?: unknown; tete?: unknown; etude?: unknown; revisions?: unknown; sources?: unknown; projet?: unknown };
  const lu = lireEtudeEconomique(b?.etude);
  if (!lu.ok || typeof b.id !== "string" || typeof b.tete !== "number" || !Array.isArray(b.revisions)) throw new Error(M.ouvertureImpossible);
  // Les sources lues sont celles du document, complétées par l'état relu par le serveur à l'ouverture.
  const lues = new Map(lireSourcesVues(b.sources).map((s) => [s.id, s]));
  const sources = lu.etude.sources.map((s): SourceVue => lues.get(s.id) ?? {
    id: s.id, revision: s.revision, titre: s.titre ?? null, fournisseur: null, version: null, periode: null, licence: null,
    attribution: null, droits: null, disponible: false, motif: "introuvable", usage: null,
  });
  // Une étude rattachée sans projet relu ne s'ouvre pas : l'enregistrer la détacherait (refusé par le serveur).
  const projet = lireProjet(b.projet);
  if (lu.etude.rattachement.type === "projet" && projet?.id !== lu.etude.rattachement.projectId) throw new Error(M.ouvertureImpossible);
  return { ouverte: { id: b.id, revision: b.tete, revisions: b.revisions as RevisionListe[], projet: lu.etude.rattachement.type === "projet" ? projet : null }, etude: lu.etude, sources };
}

/**
 * Onglet Cadrer et enregistrement. La liste est lue à l'ouverture de la page, sans autre requête :
 * aucun projet n'est lu ni créé. Chaque enregistrement crée une révision immuable côté serveur.
 */
export function useEtudeEconomique() {
  const [saisie, setSaisie] = useState<SaisieCadre>(nouvelleSaisieCadre);
  const [sources, setSources] = useState<SourceVue[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioEconomique[]>([]);
  /** ECO-L04c : scénarios tels qu'enregistrés, pour dire ce qui a changé depuis la révision lue. */
  const [enregistres, setEnregistres] = useState<ScenarioEconomique[]>([]);
  const [sensibilites, setSensibilites] = useState<Sensibilite[]>([]);
  const [diagnostic, setDiagnostic] = useState<DiagnosticTerritorial>(diagnosticVide);
  const [ouverte, setOuverte] = useState<EtudeOuverte | null>(null);
  const [liste, setListe] = useState<Liste>({ etat: "chargement" });
  const [avis, setAvis] = useState<Avis>(null);
  const [occupe, setOccupe] = useState(false);
  const [choix, setChoix] = useState<ChoixProjets>({ etat: "ferme" });
  const [projetEnregistre, setProjetEnregistre] = useState<ProjetEnregistre>(null);
  const [refusProjet, setRefusProjet] = useState(false);
  const controleur = useRef<AbortController | null>(null);
  /** Studio 06 · révisions : révision passée en lecture seule ; ne touche jamais l'éditeur. */
  const [consultation, setConsultation] = useState<Consultation>({ etat: "fermee" });
  const lecteur = useRef<AbortController | null>(null);
  /** Empreinte de l'éditeur à la dernière lecture ou au dernier enregistrement (null : étude nouvelle). */
  const [chargee, setChargee] = useState<string | null>(null);
  const fermerConsultation = useCallback(() => {
    lecteur.current?.abort();
    setConsultation({ etat: "fermee" });
  }, []);

  /** Applique une étude relue (ouverture, enregistrement, reprise) : identité, contenu et empreinte changent ensemble. */
  const appliquer = useCallback((o: EtudeOuverte, etude: EtudeEconomique, lues: SourceVue[], projet: ProjetEnregistre) => {
    const s = saisieDeDocument(etude, LANGUE);
    setOuverte(o);
    setSaisie(s);
    setSources(lues);
    setScenarios(etude.scenarios);
    setEnregistres(etude.scenarios);
    setSensibilites(etude.sensibilites ?? []);
    const d = etude.diagnostic ?? diagnosticVide();
    setDiagnostic(d);
    setProjetEnregistre(projet);
    setChoix({ etat: "ferme" });
    setRefusProjet(false);
    setChargee(empreinteEditeur(s, lues, etude.scenarios, etude.sensibilites ?? [], d));
  }, []);

  const charger = useCallback(async () => {
    try {
      const r = await apiRequest<{ etudes: EntreeListe[] }>(API_ETUDES_ECONOMIQUES, { cache: "no-store" });
      setListe({ etat: "prete", etudes: Array.isArray(r?.etudes) ? r.etudes : [] });
    } catch {
      setListe({ etat: "erreur" });
    }
  }, []);
  useEffect(() => { void charger(); return () => controleur.current?.abort(); }, [charger]);

  const ouvrir = useCallback(async (id: string) => {
    fermerConsultation();
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    try {
      const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(id)}`, { cache: "no-store", signal: c.signal }));
      // Revue D #881 (2e lecture) : tout est lu avant d'appliquer, puis l'identité de l'étude et ses scénarios
      // changent ensemble ; aucun rendu ne mêle l'étude précédente et les scénarios de la suivante.
      const projet = await lireProjetEnregistre(o, c.signal);
      if (c.signal.aborted) return;
      appliquer(o, etude, lues, projet);
      setAvis(null);
    } catch {
      if (!c.signal.aborted) setAvis({ ton: "erreur", texte: M.ouvertureImpossible });
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [fermerConsultation, appliquer]);

  const nouvelle = useCallback(() => {
    fermerConsultation();
    controleur.current?.abort();
    setSaisie(nouvelleSaisieCadre());
    setSources([]);
    setScenarios([]);
    setEnregistres([]);
    setSensibilites([]);
    setDiagnostic(diagnosticVide());
    setChoix({ etat: "ferme" });
    setProjetEnregistre(null);
    setRefusProjet(false);
    setOuverte(null);
    setChargee(null);
    setAvis(null);
    setOccupe(false);
  }, [fermerConsultation]);

  /**
   * Lit la révision `revision` et, au même moment, la révision actuelle enregistrée (pas la saisie en cours) :
   * la comparaison porte sur deux révisions enregistrées.
   */
  const consulter = useCallback(async (revision: number) => {
    if (!ouverte) return;
    lecteur.current?.abort();
    const c = new AbortController();
    lecteur.current = c;
    setConsultation({ etat: "lecture", revision });
    try {
      const base = `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(ouverte.id)}`;
      const [brute, tete] = await Promise.all([
        apiRequest<unknown>(`${base}/versions/${revision}`, { cache: "no-store", signal: c.signal }),
        apiRequest<unknown>(base, { cache: "no-store", signal: c.signal }),
      ]);
      const passee = lireOuverte(brute);
      const actuelle = lireOuverte(tete);
      const enregistreLe = (brute as { enregistreLe?: unknown }).enregistreLe;
      if (typeof enregistreLe !== "string") throw new Error(M.ouvertureImpossible);
      if (c.signal.aborted) return;
      setConsultation({ etat: "ouverte", lue: {
        revision, enregistreLe, etude: passee.etude, sources: passee.sources, projet: passee.ouverte.projet?.code ?? null,
        actuelle: { revision: actuelle.ouverte.revision, etude: actuelle.etude },
      } });
    } catch {
      if (!c.signal.aborted) setConsultation({ etat: "erreur", revision });
    }
  }, [ouverte]);

  const enregistrer = useCallback(async () => {
    const doc = documentDeSaisie(saisie, LANGUE, sourcesDuDocument(sources), scenarios, sensibilites, diagnostic,
      ouverte?.projet ? { type: "projet", projectId: ouverte.projet.id } : { type: "autonome" });
    if (!doc.ok) { setAvis({ ton: "erreur", texte: doc.motif, champ: champDuCadre(saisie, LANGUE) }); return; }
    if (sourcesOrphelines(doc.etude).length > 0) { setAvis({ ton: "erreur", texte: ME.sourceRetiree, champ: CHAMPS_ERREUR.sources }); return; }
    const plages = controlerSensibilites(doc.etude);
    if (plages.length > 0) { setAvis({ ton: "erreur", texte: MK.plageRefusee, champ: champPlage(doc.etude, plages[0]!.index) }); return; }
    if (postesLiesMetre(doc.etude.scenarios).length > 0) { setAvis({ ton: "erreur", texte: MP.refusMetre, champ: champMetre(doc.etude) }); return; }
    if (doc.etude.diagnostic && controlerDiagnostic(doc.etude.diagnostic, doc.etude.scenarios.map((x) => x.id), doc.etude.sources.map((x) => x.id)).length > 0) {
      setAvis({ ton: "erreur", texte: MG.diagnosticIncoherent, champ: CHAMPS_ERREUR.diagnostic });
      return;
    }
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    setAvis({ ton: "info", texte: M.enregistrement });
    try {
      const corps = ouverte
        ? { requestId: crypto.randomUUID(), expectedRevision: ouverte.revision, etude: doc.etude }
        : { creationId: crypto.randomUUID(), etude: doc.etude };
      const r = await apiRequest<{ id: string }>(ouverte ? `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(ouverte.id)}` : API_ETUDES_ECONOMIQUES, {
        method: ouverte ? "PUT" : "POST", body: JSON.stringify(corps), headers: { "Content-Type": "application/json" }, signal: c.signal,
      });
      const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(r.id)}`, { cache: "no-store", signal: c.signal }));
      const projet = await lireProjetEnregistre(o, c.signal);
      if (c.signal.aborted) return;
      appliquer(o, etude, lues, projet);
      setAvis({ ton: "info", texte: M.enregistre });
      // La révision actuelle a changé : une comparaison ouverte ne vaudrait plus.
      fermerConsultation();
      void charger();
    } catch (e) {
      if (c.signal.aborted) return;
      if (e instanceof ApiError && e.status === 422 && e.code === "source_reference_unavailable") {
        setSources((courantes) => appliquerRefus(courantes, e.body));
        setAvis({ ton: "erreur", texte: MD.refusEnregistrement, champ: CHAMPS_ERREUR.sources });
        return;
      }
      if (e instanceof ApiError && e.status === 422 && e.code === "sensitivity_refused") {
        setAvis({ ton: "erreur", texte: MK.plageRefusee, champ: champPlage(doc.etude, indexRefus(e.body)) });
        return;
      }
      if (e instanceof ApiError && e.status === 422 && e.code === "project_not_accessible") { setRefusProjet(true); setAvis(null); return; }
      if (e instanceof ApiError && e.status === 422 && e.code === "metre_origin_not_connected") { setAvis({ ton: "erreur", texte: MP.refusMetre, champ: champMetre(doc.etude) }); return; }
      setAvis({ ton: "erreur", texte: e instanceof ApiError && e.status === 409 ? M.conflit : e instanceof ApiError && e.serverMessage ? e.serverMessage : M.echec });
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [saisie, sources, scenarios, sensibilites, diagnostic, ouverte, charger, fermerConsultation, appliquer]);

  /** Modifications non enregistrées : l'éditeur diffère de ce qui a été lu ou enregistré en dernier. */
  const modifiee = ouverte !== null && chargee !== empreinteEditeur(saisie, sources, scenarios, sensibilites, diagnostic);

  /**
   * Studio 06 · révisions : « Repartir de cette révision ». Crée une révision qui reprend le contenu de `revision` ; la
   * révision actuelle est gardée. Refusé sans requête si l'éditeur a des modifications non enregistrées. Après succès,
   * l'étude est relue (nouvelle révision actuelle) et la consultation se ferme.
   */
  /**
   * Identifiant de la demande de reprise en cours, gardé jusqu'à une réponse du serveur : un nouvel essai après une
   * réponse perdue rejoue la même demande (même réponse, aucune seconde révision) au lieu de finir en conflit.
   */
  const demandeReprise = useRef<{ cle: string; requestId: string } | null>(null);
  const repartir = useCallback(async (revision: number): Promise<IssueReprise> => {
    if (!ouverte) return { ok: false, texte: MV.echecReprise };
    if (modifiee) return { ok: false, texte: MV.modifications };
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    const base = `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(ouverte.id)}`;
    const cle = `${ouverte.id}:${revision}:${ouverte.revision}`;
    if (demandeReprise.current?.cle !== cle) demandeReprise.current = { cle, requestId: crypto.randomUUID() };
    const { requestId } = demandeReprise.current;
    const relire = async (creee: number | null) => {
      const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(base, { cache: "no-store", signal: c.signal }));
      const projet = await lireProjetEnregistre(o, c.signal);
      return { o, etude, lues, projet, creee };
    };
    const montrer = (l: Awaited<ReturnType<typeof relire>>, creee: number) => {
      appliquer(l.o, l.etude, l.lues, l.projet);
      setAvis({ ton: "info", texte: gabaritValeurs(TEXTES_REVISION_STUDIO06[LANGUE].creee, creee, revision) });
      fermerConsultation();
      void charger();
    };
    try {
      let r: { revision: number };
      try {
        r = await apiRequest<{ revision: number }>(`${base}/versions/${revision}/repartir`, {
          method: "POST", body: JSON.stringify({ requestId, expectedRevision: ouverte.revision }),
          headers: { "Content-Type": "application/json" }, signal: c.signal,
        });
      } catch (e) {
        if (c.signal.aborted) return { ok: false, texte: MV.resultatInconnu };
        const refus = texteRefusReprise(e);
        if (refus !== null) { demandeReprise.current = null; return { ok: false, texte: refus }; }
        // Réponse perdue : ce que le serveur a fait se relit ; la demande gardée se rejoue sans rien créer deux fois.
        let l: Awaited<ReturnType<typeof relire>>;
        try { l = await relire(null); } catch { return { ok: false, texte: MV.resultatInconnu }; }
        if (c.signal.aborted) return { ok: false, texte: MV.resultatInconnu };
        const issue = issueRelue(ouverte.revision, revision, l.o);
        if (issue === "non-creee") return { ok: false, texte: MV.nonCreee };
        demandeReprise.current = null;
        if (issue === "autre") return { ok: false, texte: M.conflit };
        montrer(l, l.o.revision);
        return { ok: true };
      }
      demandeReprise.current = null;
      let l: Awaited<ReturnType<typeof relire>>;
      // Révision créée : si sa relecture échoue, l'écran le dit, sans prétendre le contraire.
      try { l = await relire(r.revision); } catch { return { ok: false, texte: gabaritValeurs(TEXTES_REVISION_STUDIO06[LANGUE].creeeNonRelue, r.revision) }; }
      if (c.signal.aborted) return { ok: false, texte: gabaritValeurs(TEXTES_REVISION_STUDIO06[LANGUE].creeeNonRelue, r.revision) };
      montrer(l, r.revision);
      return { ok: true };
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [ouverte, modifiee, appliquer, fermerConsultation, charger]);

  const proposer = useCallback(async () => {
    setChoix({ etat: "chargement" });
    try {
      setChoix({ etat: "liste", projets: projetsRattachables(await apiRequest<unknown>("/projects", { cache: "no-store" })) });
    } catch {
      setChoix({ etat: "erreur" });
    }
  }, []);
  const rester = useCallback(() => {
    setSaisie((s) => ({ ...s, projet: "" }));
    setChoix({ etat: "ferme" });
    setRefusProjet(false);
  }, []);
  const choisirSaisie = useCallback((s: SaisieCadre) => {
    // Un autre projet choisi efface le refus du précédent.
    if (s.projet !== saisie.projet) setRefusProjet(false);
    setSaisie(s);
  }, [saisie.projet]);
  const rattachement: Rattachement = { choix, enregistre: projetEnregistre, refus: refusProjet, proposer: () => void proposer(), rester };

  return {
    saisie, setSaisie: choisirSaisie, rattachement, sources, setSources, scenarios, setScenarios, enregistres, sensibilites, setSensibilites, diagnostic, setDiagnostic,
    ouverte, liste, avis, occupe, ouvrir, nouvelle, enregistrer, consultation, consulter: (r: number) => void consulter(r), fermerConsultation,
    modifiee, repartir,
  };
}

export function ColonneEtudes({ liste, ouverte, occupe, ouvrir, consulter, consultee }: {
  liste: Liste; ouverte: EtudeOuverte | null; occupe: boolean; ouvrir: (id: string) => void;
  /** Studio 06 · révisions : consulter une révision passée ; `consultee` : révision affichée en lecture seule. */
  consulter?: (revision: number) => void; consultee?: number | null;
}) {
  const sectionEtudes = useSection("cadrer-etudes");
  const sectionRevisions = useSection("cadrer-revisions");
  return (
    <aside className="studio-economie-colonne">
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-etudes-economiques>
        <SectionPliee titre={M.mesEtudes} resume={resumeEtudes(liste, ouverte?.revision ?? null, LANGUE).texte} resumeHorsTraduction {...sectionEtudes}>
        {liste.etat === "chargement" ? <p>{M.chargement}</p>
          : liste.etat === "erreur" ? <p role="alert">{M.listeIndisponible}</p>
          : liste.etudes.length === 0 ? <p>{M.aucune}</p>
          : (
            <ul className="studio-economie-liste">
              {liste.etudes.map((e) => (
                <li key={e.id} aria-current={ouverte?.id === e.id ? "true" : undefined} data-studio-etude-economique={e.id}>
                  <strong>{e.question}</strong>
                  <small>{gabarit(M.modifiee, dateEnregistrement(e.enregistre_le))}</small>
                  <button type="button" disabled={occupe} onClick={() => ouvrir(e.id)}>
                    <IconeAnalyse nom="folder-open" taille={18} />{M.ouvrir}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionPliee>
      </section>
      {ouverte && (
        <section className="studio-economie-bloc studio-economie-pliable" data-studio-etude-revisions>
          <SectionPliee titre={M.revisions} {...sectionRevisions} resumeHorsTraduction
            resume={resumeRevisions(ouverte.revisions.length, dateEnregistrement(ouverte.revisions[0]?.enregistre_le ?? "").slice(0, 10), LANGUE).texte}>
          <ul className="studio-economie-revisions">
            {ouverte.revisions.map((r) => (
              <li key={r.revision} data-studio-revision={r.revision} data-consultee={consultee === r.revision ? "oui" : undefined}>
                <IconeAnalyse nom="history" taille={18} />
                <span><span>{gabarit(M.revision, r.revision)}</span>{" "}<small>{gabarit(M.enregistreeLe, dateEnregistrement(r.enregistre_le))}</small>
                  {typeof r.reprise_de === "number" && <>{" "}<small translate="no" data-studio-revision-reprise-de={r.reprise_de}>{gabarit(TEXTES_REVISION_STUDIO06[LANGUE].repriseDe, r.reprise_de)}</small></>}</span>
                {consulter && r.revision !== ouverte.revision && (
                  <button type="button" disabled={occupe} aria-pressed={consultee === r.revision} onClick={() => consulter(r.revision)}
                    aria-label={gabarit(MV.consulterRevision, r.revision)} data-studio-revision-consulter={r.revision}>
                    <IconeAnalyse nom="folder-open" taille={18} />{MV.consulter}
                  </button>
                )}
              </li>
            ))}
          </ul>
          </SectionPliee>
        </section>
      )}
    </aside>
  );
}
