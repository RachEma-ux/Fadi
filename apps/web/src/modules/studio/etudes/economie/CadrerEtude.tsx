import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  canonique, controlerDiagnostic, controlerSensibilites, diagnosticVide, lireEtudeEconomique, type DiagnosticTerritorial, type EtudeEconomique, type ScenarioEconomique,
  type Sensibilite,
} from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../../lib/api";
import { brouillonGarde, demandePour, EcartServeur, memeContenu, saisiePour } from "../../../../lib/saisie-gardee";
import { useSaisieGardee } from "../../../../lib/use-saisie-gardee";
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
import type { EtatSaisieQuittee } from "./QuitterSaisie";
import { etudeQuittee, formulaireCommence, noterEtudeQuittee, oublierFormulaires } from "./etude-quittee";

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
/** `inconnue` : le serveur n'a pas répondu ; la même demande peut se rejouer, ou les révisions se relire. */
export type IssueReprise = { ok: true } | { ok: false; texte: string; inconnue?: true };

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
    // STU-369 : comme dans l'éditeur, la raison du serveur dit quel indicateur retirer.
    if (e.code === "indicator_differs_from_source" && e.serverMessage) return e.serverMessage;
    return MV.refusRegles;
  }
  return MV.refusRegles;
}

/**
 * Issue d'une reprise sans réponse, d'après l'étude relue : tête inchangée, rien n'est visible pour l'instant (la demande
 * peut encore aboutir) ; une révision de plus
 * qui reprend `reprise`, elle a été créée ; sinon une autre révision est arrivée entre-temps. Pur.
 */
export function issueRelue(avant: number, reprise: number, relue: { revision: number; revisions: readonly RevisionListe[] }):
  "non-visible" | "creee" | "autre" {
  if (relue.revision === avant) return "non-visible";
  const tete = relue.revisions.find((r) => r.revision === relue.revision);
  return relue.revision === avant + 1 && tete?.reprise_de === reprise ? "creee" : "autre";
}
/** `projet` : projet de rattachement relu à l'ouverture (L08c) ; `null` pour une étude autonome. */
export interface EtudeOuverte { id: string; revision: number; revisions: RevisionListe[]; projet: ProjetRattache | null }

type Liste = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; etudes: EntreeListe[] };
/** `champ` : champ ou section en cause d'un enregistrement refusé, que la page ouvre et pointe. */
/** `relire` : l'écriture a réussi mais sa relecture a été coupée ; l'avis propose de relire l'étude. */
type Avis = { ton: "info" | "avertissement" | "erreur"; texte: string; champ?: ChampErreur; relire?: boolean } | null;

/** Parties de l'éditeur, dans l'ordre où un conflit les nomme. */
const PARTIES_EDITEUR = ["saisie", "sources", "scenarios", "sensibilites", "diagnostic"] as const;
export type PartieEditeur = (typeof PARTIES_EDITEUR)[number];
/**
 * Conflit d'enregistrement : le serveur porte une révision que l'écran n'avait pas lue. Rien n'est enregistré tant que
 * la personne n'a pas choisi : reprendre cette version, ou la remplacer par sa saisie.
 */
export interface ConflitEtude {
  revision: number; enregistreLe: string | null; parties: PartieEditeur[];
  /** Projet auquel l'étude a été rattachée entre-temps (code et nom), si l'écran la lisait autonome. */
  rattacheA?: string;
}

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
/** Contenu de l'éditeur : ce que la personne modifie, gardé pendant un enregistrement (`lib/saisie-gardee`). */
export interface Editeur {
  saisie: SaisieCadre; sources: SourceVue[]; scenarios: ScenarioEconomique[]; sensibilites: Sensibilite[]; diagnostic: DiagnosticTerritorial;
  /**
   * Seulement dans la valeur envoyée : identifiant du clic. Chaque clic sur « Enregistrer » crée une révision, même
   * identique à la précédente (comme avant) ; sans lui, la saisie gardée ne renverrait pas un contenu déjà enregistré.
   */
  demande?: string;
}
const editeurVide = (): Editeur => ({ saisie: nouvelleSaisieCadre(), sources: [], scenarios: [], sensibilites: [], diagnostic: diagnosticVide() });
const editeurDe = (etude: EtudeEconomique, lues: SourceVue[]): Editeur => ({
  saisie: saisieDeDocument(etude, LANGUE), sources: lues, scenarios: etude.scenarios, sensibilites: etude.sensibilites ?? [], diagnostic: etude.diagnostic ?? diagnosticVide(),
});
const empreinteDe = (e: Editeur) => empreinteEditeur(e.saisie, e.sources, e.scenarios, e.sensibilites, e.diagnostic);
/** Clé de la saisie gardée : l'étude ouverte, ou une session neuve tant qu'elle n'a pas été rouverte. */
const cleEtude = (id: string | null) => `studio06:etude:${id ?? `session-${crypto.randomUUID()}`}:contenu`;
/**
 * Clé de l'étude pas encore créée : la même tant qu'elle ne l'est pas, pour que sa saisie revienne quand on quitte la page
 * puis qu'on y retourne. Elle change dès que l'étude est créée, abandonnée ou remplacée par une autre : le retour suivant
 * trouve alors une étude vide, jamais le contenu d'une étude déjà créée.
 */
let cleNonCreee = cleEtude(null);
const oublierNonCreee = () => { demandePour(cleNonCreee).demande = null; cleNonCreee = cleEtude(null); };
type Demande = { cle: string; id: string; creation: boolean };
/** Création restée sans réponse avant de quitter la page : le même identifiant repart au retour (jamais une seconde étude). */
const demandeGardee = (): Demande | null => { const d = demandePour(cleNonCreee).demande; return d && { cle: d.contenu, id: d.cle, creation: true }; };
/** Étude déjà créée, quittée avec une saisie non enregistrée : ce qui la rouvre telle qu'elle était. `o` : révision dont la saisie part. */
interface Quittee { cle: string; o: EtudeOuverte; projet: ProjetEnregistre; base: Editeur }
type Maj<T> = T | ((courant: T) => T);
/** Issue d'un envoi, lue une fois la saisie gardée à jour (l'envoi part dans sa file, après le précédent). */
type Issue =
  | { type: "enregistree"; o: EtudeOuverte; projet: ProjetEnregistre; editeur: Editeur }
  | { type: "conflit"; o: EtudeOuverte | null; projet: ProjetEnregistre; editeur: Editeur | null }
  /** Écriture réussie, relecture coupée : la révision créée est la sienne (aucun conflit avec elle au prochain envoi). */
  | { type: "nonRelue"; o: EtudeOuverte; editeur: Editeur }
  | { type: "refus"; erreur: unknown }
  | { type: "abandon" };
/**
 * Fin d'un enregistrement : fait ; refusé, et la page montre ce qu'il faut corriger ou choisir (champ, conflit, projet) ;
 * ou sans réponse utile du serveur, à réessayer.
 */
export type IssueEnregistrement = "enregistree" | "page" | "echec";
/** Levée dans un envoi pour une issue qui n'écrit rien : la saisie est gardée, l'écran dit pourquoi. */
class EnvoiRefuse extends Error {}
/** Identifiant de l'étude rendu par le conflit d'une création déjà faite (serveur), ou `null`. */
export function etudeDuConflit(corps: unknown): string | null {
  const id = (corps as { id?: unknown } | null)?.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}
/**
 * Écriture réussie, mais la tête relue n'est déjà plus la révision écrite : un autre onglet a écrit entre les deux.
 * Rien de l'autre version ne devient la base sans être montré : l'écran ouvre le conflit, comme pour un 409.
 */
class TeteDepassee extends Error {
  constructor(readonly relu: { o: EtudeOuverte; projet: ProjetEnregistre; editeur: Editeur }) { super("tete_depassee"); }
}
/** Parties où la tête relue diffère de ce que l'écran avait lu. */
const partiesChangees = (lue: Editeur, tete: Editeur): PartieEditeur[] => PARTIES_EDITEUR.filter((k) => !memeContenu(lue[k], tete[k]));

/**
 * Onglet Cadrer et enregistrement. La liste est lue à l'ouverture de la page, sans autre requête :
 * aucun projet n'est lu ni créé. Chaque enregistrement crée une révision immuable côté serveur.
 *
 * Saisie gardée : la réponse d'un enregistrement (ou d'une reprise) ne remplace que ce qui n'a pas bougé depuis
 * l'envoi ; ce qui a été saisi pendant l'envoi reste, et l'écran dit que l'étude a des changements non enregistrés.
 * Ouvrir une étude, ou en commencer une nouvelle, repart de ce que porte le serveur.
 * Quitter la page garde aussi la saisie d'une étude déjà créée : au retour elle est rouverte, puis relue sur le serveur.
 */
export function useEtudeEconomique() {
  const [retour] = useState(() => etudeQuittee<Quittee>());
  const [relue, setRelue] = useState<{ cle: string; editeur: Editeur }>(() => (retour ? { cle: retour.cle, editeur: retour.base } : { cle: cleNonCreee, editeur: editeurVide() }));
  const { etat, controle } = useSaisieGardee(relue.editeur, { cle: relue.cle, egal: memeContenu });
  const { saisie, sources, scenarios, sensibilites, diagnostic } = etat.saisie;
  /**
   * Change quand l'éditeur repart du serveur (étude ouverte, nouvelle étude) : les formulaires en cours (poste,
   * étape, plage) repartent avec lui. Un enregistrement ou une reprise ne le change pas : ce qui s'y saisit reste.
   */
  const [generation, setGeneration] = useState(0);
  /** ECO-L04c : scénarios tels qu'enregistrés, pour dire ce qui a changé depuis la révision lue. */
  const enregistres = etat.base.scenarios;
  /**
   * Reprise d'une révision en cours : l'édition est bloquée (relecture, P1). La reprise remplace tout l'éditeur ; une frappe
   * gardée par-dessus renverrait ensuite l'ancien contenu au prochain enregistrement.
   */
  const [reprise, setReprise] = useState(false);
  const enReprise = useRef(false);
  /**
   * Reprise créée mais non relue : l'éditeur porte encore le contenu d'avant la reprise. Rien ne s'enregistre ni ne se
   * saisit avant « Relire l'étude », qui remplace tout l'éditeur ; sinon un enregistrement déferait la reprise.
   */
  const [aRelire, setARelireEtat] = useState(false);
  const repriseARelire = useRef(false);
  const setARelire = useCallback((v: boolean) => { repriseARelire.current = v; setARelireEtat(v); }, []);
  const changer = useCallback(<K extends keyof Editeur>(cle: K) => (maj: Maj<Editeur[K]>) => {
    if (enReprise.current || repriseARelire.current) return;
    const e = controle.etat().saisie;
    const v = typeof maj === "function" ? (maj as (c: Editeur[K]) => Editeur[K])(e[cle]) : maj;
    if (v !== e[cle]) controle.taper({ ...e, [cle]: v });
  }, [controle]);
  const setSaisie = useMemo(() => changer("saisie"), [changer]);
  const setSources = useMemo(() => changer("sources"), [changer]);
  const setScenarios = useMemo(() => changer("scenarios"), [changer]);
  const setSensibilites = useMemo(() => changer("sensibilites"), [changer]);
  const setDiagnostic = useMemo(() => changer("diagnostic"), [changer]);
  const [ouverte, setOuverte] = useState<EtudeOuverte | null>(retour?.o ?? null);
  /** Révision sur laquelle le prochain envoi se fonde, lue au départ de cet envoi. */
  const teteLue = useRef<EtudeOuverte | null>(retour?.o ?? null);
  const [liste, setListe] = useState<Liste>({ etat: "chargement" });
  const [avis, setAvis] = useState<Avis>(null);
  const [occupe, setOccupe] = useState(retour !== null);
  const [choix, setChoix] = useState<ChoixProjets>({ etat: "ferme" });
  const [projetEnregistre, setProjetEnregistre] = useState<ProjetEnregistre>(retour?.projet ?? null);
  const [refusProjet, setRefusProjet] = useState(false);
  const controleur = useRef<AbortController | null>(null);
  /** Conflit en attente du choix de la personne ; tête relue gardée à part, sans devenir la base de l'envoi suivant. */
  const [conflit, setConflitEtat] = useState<(ConflitEtude & { o: EtudeOuverte; projet: ProjetEnregistre; editeur: Editeur }) | null>(null);
  const conflitEnAttente = useRef(false);
  const setConflit = useCallback((c: typeof conflit) => { conflitEnAttente.current = c !== null; setConflitEtat(c); }, []);
  /** Identifiant de l'écriture en cours, gardé pour un nouvel essai du même contenu sur la même révision (réponse perdue). */
  const [demandeAuRetour] = useState(demandeGardee);
  const demandeEcriture = useRef<Demande | null>(demandeAuRetour);
  const poserDemande = useCallback((d: Demande | null) => {
    if (d?.creation) demandePour(cleNonCreee).demande = { contenu: d.cle, cle: d.id };
    else if (demandeEcriture.current?.creation) demandePour(cleNonCreee).demande = null;
    demandeEcriture.current = d;
  }, []);
  /** Un envoi part encore, ou le dernier est resté sans réponse : quitter l'étude ne dit pas s'il a abouti. */
  const envoiNonConfirme = () => controle.etat().envois.length > 0 || demandeEcriture.current !== null;
  /** Studio 06 · révisions : révision passée en lecture seule ; ne touche jamais l'éditeur. */
  const [consultation, setConsultation] = useState<Consultation>({ etat: "fermee" });
  const lecteur = useRef<AbortController | null>(null);
  const fermerConsultation = useCallback(() => {
    lecteur.current?.abort();
    setConsultation({ etat: "fermee" });
  }, []);

  /** Identité de l'étude relue (ouverture, enregistrement, reprise). */
  const identifier = useCallback((o: EtudeOuverte, projet: ProjetEnregistre) => {
    teteLue.current = o;
    setOuverte(o);
    setProjetEnregistre(projet);
    // Le choix de projet en cours n'est pas refermé ici : un enregistrement fini pendant le choix laisse la saisie
    // porter le projet choisi, qui partira au prochain envoi ; l'écran doit continuer à le montrer.
    setRefusProjet(false);
  }, []);
  /** Repart de ce que porte le serveur, sans rien garder (ouvrir une étude). */
  const repartirDe = useCallback((cle: string, editeur: Editeur) => {
    oublierFormulaires(cle);
    saisiePour(cle, editeur, memeContenu).reprendre(editeur);
    setRelue({ cle, editeur });
    setGeneration((g) => g + 1);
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
  // Page quittée : l'étude ouverte est notée tant qu'il y reste quelque chose à enregistrer, saisie ou formulaire commencé.
  const affichee = useRef({ controle, cle: relue.cle, projet: projetEnregistre });
  useEffect(() => { affichee.current = { controle, cle: relue.cle, projet: projetEnregistre }; });
  useEffect(() => () => {
    const { controle: c, cle, projet } = affichee.current;
    const { saisie: s, base, envois } = c.etat();
    const o = teteLue.current;
    // Étude pas encore créée : sa clé suffit à la retrouver.
    if (o === null && cle === cleNonCreee) return noterEtudeQuittee(null);
    // Lu aussi dans le registre des saisies : vidé à la déconnexion, il n'y a plus rien à noter.
    if (o !== null && ((brouillonGarde(cle) && (envois.length > 0 || empreinteDe(s) !== empreinteDe(base))) || formulaireCommence(cle))) return noterEtudeQuittee<Quittee>({ cle, o, projet, base });
    c.abandonnerTexte();
    noterEtudeQuittee(null);
  }, []);

  /** Vrai si l'étude demandée est bien celle qui est ouverte à la fin. */
  const ouvrir = useCallback(async (id: string): Promise<boolean> => {
    const nonConfirme = envoiNonConfirme();
    fermerConsultation();
    setConflit(null);
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    try {
      const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(id)}`, { cache: "no-store", signal: c.signal }));
      // Revue D #881 (2e lecture) : tout est lu avant d'appliquer, puis l'identité de l'étude et ses scénarios
      // changent ensemble ; aucun rendu ne mêle l'étude précédente et les scénarios de la suivante.
      const projet = await lireProjetEnregistre(o, c.signal);
      if (c.signal.aborted) return false;
      identifier(o, projet);
      poserDemande(null);
      controle.reprendre(controle.etat().base);
      oublierFormulaires(affichee.current.cle);
      oublierNonCreee();
      setChoix({ etat: "ferme" });
      setARelire(false);
      repartirDe(cleEtude(o.id), editeurDe(etude, lues));
      setAvis(nonConfirme ? { ton: "avertissement", texte: M.envoiNonConfirme } : null);
      if (nonConfirme) void charger();
      return true;
    } catch {
      if (!c.signal.aborted) setAvis({ ton: "erreur", texte: M.ouvertureImpossible });
      return false;
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [controle, charger, fermerConsultation, identifier, repartirDe, setConflit, setARelire]);

  const nouvelle = useCallback(() => {
    const nonConfirme = envoiNonConfirme();
    fermerConsultation();
    controleur.current?.abort();
    setConflit(null);
    // La saisie abandonnée n'est plus gardée.
    controle.reprendre(controle.etat().base);
    oublierFormulaires(affichee.current.cle);
    oublierNonCreee();
    setRelue({ cle: cleNonCreee, editeur: editeurVide() });
    setGeneration((g) => g + 1);
    setChoix({ etat: "ferme" });
    setProjetEnregistre(null);
    setRefusProjet(false);
    setOuverte(null);
    teteLue.current = null;
    // Une création restée sans réponse appartient à l'étude quittée : la suivante est une autre étude, jamais sa révision.
    poserDemande(null);
    setARelire(false);
    // L'étude quittée a pu être écrite sans que l'écran l'ait su : la liste est relue, et l'écran le dit.
    setAvis(nonConfirme ? { ton: "avertissement", texte: M.envoiNonConfirme } : null);
    if (nonConfirme) void charger();
    setOccupe(false);
  }, [controle, charger, fermerConsultation, setConflit, setARelire]);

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

  /** Relit la tête de l'étude `id` : identité, projet et contenu. */
  const lireTete = useCallback(async (id: string, signal: AbortSignal) => {
    const { ouverte: o, etude, sources: lues } = lireOuverte(await apiRequest(`${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(id)}`, { cache: "no-store", signal }));
    return { o, projet: await lireProjetEnregistre(o, signal), editeur: editeurDe(etude, lues) };
  }, []);

  /** Montre la tête relue en conflit (choix de la personne) ; elle ne devient pas la base de l'envoi suivant. */
  const ouvrirConflit = useCallback((relu: { o: EtudeOuverte; projet: ProjetEnregistre; editeur: Editeur }) => {
    const lue = relu.o.revisions.find((r) => r.revision === relu.o.revision);
    const avant = teteLue.current?.projet ?? null;
    const rattacheA = !avant && relu.projet ? projetAffiche(relu.projet) : undefined;
    setConflit({ revision: relu.o.revision, enregistreLe: lue?.enregistre_le ?? null, parties: partiesChangees(controle.etat().base, relu.editeur),
      ...(rattacheA ? { rattacheA } : {}), o: relu.o, projet: relu.projet, editeur: relu.editeur });
  }, [controle, setConflit]);

  /**
   * Envoie `attendu` par la saisie gardée : `ecrire` fait l'écriture (révision lue au départ) et rend la tête relue.
   * Un conflit (409) relit la tête : la saisie reste, la valeur de l'autre membre est montrée. Rend l'issue.
   */
  const envoyer = useCallback(async (attendu: Editeur, ecrire: (tete: EtudeOuverte | null, signal: AbortSignal) => Promise<Issue>): Promise<Issue> => {
    const c = new AbortController();
    controleur.current = c;
    let issue: Issue = { type: "abandon" };
    await controle.soumettre(attendu, async () => {
      // Révision lue au départ de l'envoi : un envoi en file se fonde sur ce que le précédent a écrit.
      const tete = teteLue.current;
      try {
        issue = await ecrire(tete, c.signal);
      } catch (e) {
        if (c.signal.aborted) { issue = { type: "abandon" }; throw e; }
        if (e instanceof TeteDepassee) {
          issue = { type: "conflit", ...e.relu };
          throw new EcartServeur(e.relu.editeur);
        }
        // 422 « attachment_immutable » : l'étude a été rattachée à un projet entre-temps (autre onglet, autre appareil).
        // Même choix qu'un conflit de révision : la tête est relue, la saisie reste.
        const rattacheeAilleurs = e instanceof ApiError && e.status === 422 && e.code === "attachment_immutable";
        // Création déjà faite (réponse perdue, saisie changée depuis) : le conflit du serveur rend l'étude créée.
        const creee = !tete && e instanceof ApiError && e.status === 409 ? etudeDuConflit(e.body) : null;
        const relire = tete?.id ?? creee;
        if (e instanceof ApiError && (e.status === 409 || rattacheeAilleurs) && relire) {
          let relu: Awaited<ReturnType<typeof lireTete>> | null = null;
          try { relu = await lireTete(relire, c.signal); } catch { /* tête illisible : le conflit est dit sans elle */ }
          // « Nouvelle » ou « Ouvrir » pendant la relecture : l'écran est passé à autre chose, rien n'est dit.
          if (c.signal.aborted) { issue = { type: "abandon" }; throw e; }
          issue = { type: "conflit", o: relu?.o ?? null, projet: relu?.projet ?? null, editeur: relu?.editeur ?? null };
          if (relu) throw new EcartServeur(relu.editeur);
          throw e;
        }
        // Refus dit par l'écriture elle-même (EnvoiRefuse) ou erreur du serveur : l'appelant en donne le texte.
        issue = { type: "refus", erreur: e };
        throw e;
      }
      if (issue.type === "enregistree" || issue.type === "nonRelue") {
        teteLue.current = issue.o;
        return issue.editeur;
      }
      throw new EnvoiRefuse();
    });
    if (!c.signal.aborted) {
      const fin = issue as Issue;
      if (fin.type === "enregistree") {
        identifier(fin.o, fin.projet);
        setRelue((r) => ({ cle: r.cle, editeur: fin.editeur }));
      } else if (fin.type === "nonRelue") {
        // Révision connue par la réponse de l'écriture seule : le projet relu et la liste des révisions restent ceux d'avant.
        setOuverte(fin.o);
        setRelue((r) => ({ cle: r.cle, editeur: fin.editeur }));
      } else if (fin.type === "conflit" && fin.o && fin.editeur) {
        // La tête relue ne devient pas la base : aucun enregistrement avant le choix de la personne (relecture, P1).
        ouvrirConflit({ o: fin.o, projet: fin.projet, editeur: fin.editeur });
      }
    }
    return issue as Issue;
  }, [controle, identifier, lireTete, ouvrirConflit]);

  /** Rien de saisi depuis la dernière réponse : sinon l'écran dit que des changements ne sont pas enregistrés. */
  const intacte = () => controle.etat().envois.length === 0 && empreinteDe(controle.etat().saisie) === empreinteDe(controle.etat().base);

  const ecrireEtude = useCallback(async (): Promise<IssueEnregistrement> => {
    // Conflit en attente : la personne choisit d'abord (« Reprendre l’autre version » ou « Garder ma saisie »).
    if (conflitEnAttente.current || enReprise.current || repriseARelire.current) return "page";
    const e0 = controle.etat().saisie;
    // Rattachement de la tête lue (à jour dès « Garder ma saisie », avant le rendu suivant) : une étude rattachée le reste.
    const lu = teteLue.current ?? ouverte;
    const doc = documentDeSaisie(e0.saisie, LANGUE, sourcesDuDocument(e0.sources), e0.scenarios, e0.sensibilites, e0.diagnostic,
      lu?.projet ? { type: "projet", projectId: lu.projet.id } : { type: "autonome" });
    if (!doc.ok) { setAvis({ ton: "erreur", texte: doc.motif, champ: champDuCadre(e0.saisie, LANGUE) }); return "page"; }
    if (sourcesOrphelines(doc.etude).length > 0) { setAvis({ ton: "erreur", texte: ME.sourceRetiree, champ: CHAMPS_ERREUR.sources }); return "page"; }
    const plages = controlerSensibilites(doc.etude);
    if (plages.length > 0) { setAvis({ ton: "erreur", texte: MK.plageRefusee, champ: champPlage(doc.etude, plages[0]!.index) }); return "page"; }
    if (postesLiesMetre(doc.etude.scenarios).length > 0) { setAvis({ ton: "erreur", texte: MP.refusMetre, champ: champMetre(doc.etude) }); return "page"; }
    if (doc.etude.diagnostic && controlerDiagnostic(doc.etude.diagnostic, doc.etude.scenarios.map((x) => x.id), doc.etude.sources.map((x) => x.id)).length > 0) {
      setAvis({ ton: "erreur", texte: MG.diagnosticIncoherent, champ: CHAMPS_ERREUR.diagnostic });
      return "page";
    }
    setOccupe(true);
    setAvis({ ton: "info", texte: M.enregistrement });
    const issue = await envoyer({ ...e0, demande: crypto.randomUUID() }, async (tete, signal) => {
      // Même contenu sur la même révision qu'un essai resté sans réponse : même identifiant, que le serveur reconnaît
      // (aucune seconde étude, aucun conflit avec sa propre écriture). Tout autre contenu en reçoit un neuf ; une écriture
      // perdue n'est jamais rejouée en silence sous une autre saisie : si elle a eu lieu, le conflit la montre.
      const cle = JSON.stringify({ tete: tete ? [tete.id, tete.revision] : null, etude: doc.etude });
      if (demandeEcriture.current?.cle !== cle) {
        // Création restée sans réponse : le même identifiant repart, même saisie changée. Si l'étude a été créée, le
        // serveur la rend dans son conflit (montré ici) ; jamais une seconde étude en silence.
        const creationEnAttente = !tete && demandeEcriture.current?.creation ? demandeEcriture.current.id : null;
        poserDemande({ cle, id: creationEnAttente ?? crypto.randomUUID(), creation: !tete });
      }
      const { id } = demandeEcriture.current!;
      const corps = tete ? { requestId: id, expectedRevision: tete.revision, etude: doc.etude } : { creationId: id, etude: doc.etude };
      let r: { id: string; revision?: number };
      try {
        r = await apiRequest<{ id: string; revision?: number }>(tete ? `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(tete.id)}` : API_ETUDES_ECONOMIQUES, {
          method: tete ? "PUT" : "POST", body: JSON.stringify(corps), headers: { "Content-Type": "application/json" }, signal,
        });
      } catch (e) {
        // Toute réponse du serveur (refus, conflit, erreur 5xx) clôt la demande : la révision attendue protège le cas où
        // l'écriture aurait eu lieu. Sans réponse (réseau coupé), elle reste à rejouer telle quelle.
        // Création déjà faite : l'identifiant reste jusqu'à ce que l'étude créée soit montrée ; si sa relecture échoue, l'essai
        // suivant la retrouve au lieu d'en créer une seconde.
        if (e instanceof ApiError && (tete || etudeDuConflit(e.body) === null)) poserDemande(null);
        throw e;
      }
      poserDemande(null);
      if (!tete) oublierNonCreee();
      // La révision rendue est la sienne ; seule la relecture peut manquer.
      const ecrite = typeof r.revision === "number" ? r.revision : (tete?.revision ?? 0) + 1;
      // Page quittée pendant la relecture : au retour, cette révision est la sienne.
      if (!signal.aborted) teteLue.current = tete ? { ...tete, revision: ecrite } : { id: r.id, revision: ecrite, revisions: [], projet: null };
      let relu: Awaited<ReturnType<typeof lireTete>>;
      try {
        relu = await lireTete(r.id, signal);
      } catch (e) {
        if (signal.aborted) throw e;
        const { demande: _demande, ...envoye } = e0;
        const o: EtudeOuverte = tete ? { ...tete, revision: ecrite } : { id: r.id, revision: ecrite, revisions: [], projet: null };
        return { type: "nonRelue", o, editeur: envoye };
      }
      // Un autre onglet a écrit entre l'écriture et sa relecture : sa version est montrée, jamais prise en silence.
      if (relu.o.revision !== ecrite) {
        teteLue.current = tete ? { ...tete, revision: ecrite } : { ...relu.o, revision: ecrite };
        throw new TeteDepassee(relu);
      }
      return { type: "enregistree", ...relu };
    });
    if (issue.type === "abandon") return "echec";
    setOccupe(false);
    if (issue.type === "enregistree") {
      setAvis(intacte() ? { ton: "info", texte: M.enregistre } : { ton: "avertissement", texte: M.enregistreChangements });
      // La révision actuelle a changé : une comparaison ouverte ne vaudrait plus.
      fermerConsultation();
      void charger();
      return "enregistree";
    }
    if (issue.type === "nonRelue") {
      setAvis({ ton: "avertissement", texte: M.enregistreNonRelu, relire: true });
      fermerConsultation();
      void charger();
      return "enregistree";
    }
    if (issue.type === "conflit") { setAvis({ ton: "erreur", texte: issue.editeur ? M.conflitChoix : M.conflit }); return "page"; }
    const e = issue.erreur;
    if (e instanceof ApiError && e.status === 422 && e.code === "source_reference_unavailable") {
      setSources((courantes) => appliquerRefus(courantes, e.body));
      setAvis({ ton: "erreur", texte: MD.refusEnregistrement, champ: CHAMPS_ERREUR.sources });
      return "page";
    }
    if (e instanceof ApiError && e.status === 422 && e.code === "sensitivity_refused") {
      setAvis({ ton: "erreur", texte: MK.plageRefusee, champ: champPlage(doc.etude, indexRefus(e.body)) });
      return "page";
    }
    if (e instanceof ApiError && e.status === 422 && e.code === "project_not_accessible") { setRefusProjet(true); setAvis(null); return "page"; }
    if (e instanceof ApiError && e.status === 422 && e.code === "metre_origin_not_connected") { setAvis({ ton: "erreur", texte: MP.refusMetre, champ: champMetre(doc.etude) }); return "page"; }
    // Création rejouée dont l'étude a été archivée entre-temps (ailleurs) : la demande est close, un nouvel appui en crée une autre.
    if (e instanceof ApiError && e.status === 409 && teteLue.current === null && etudeDuConflit(e.body) === null) { setAvis({ ton: "erreur", texte: M.creationArchivee }); return "page"; }
    setAvis({ ton: "erreur", texte: e instanceof ApiError && e.serverMessage ? e.serverMessage : M.echecGarde });
    return e instanceof ApiError && e.status > 0 && e.status < 500 ? "page" : "echec";
  }, [controle, ouverte, envoyer, charger, fermerConsultation, setSources]);
  /** Enregistrement ou reprise en cours, jusqu'à ce que l'écran en ait tenu compte. */
  const enVol = useRef<Promise<unknown> | null>(null);
  const suivre = useCallback(<T,>(p: Promise<T>): Promise<T> => {
    enVol.current = p;
    const finir = () => { if (enVol.current === p) enVol.current = null; };
    p.then(finir, finir);
    return p;
  }, []);
  const enregistrer = useCallback(() => suivre(ecrireEtude()), [suivre, ecrireEtude]);

  /** Quelque chose de saisi disparaîtrait en quittant l'étude : non enregistré, encore en route, ou en conflit. */
  const aPerdre = useCallback(() => {
    const e = controle.etat();
    return e.envois.length > 0 || conflitEnAttente.current || empreinteDe(e.saisie) !== empreinteDe(e.base);
  }, [controle]);
  /** « Enregistrer d'abord » : attend l'envoi en cours, puis enregistre ce qui ne l'est pas encore. */
  const enregistrerDabord = useCallback(async (): Promise<IssueEnregistrement> => {
    if (enVol.current) await enVol.current.catch(() => undefined);
    if (!aPerdre()) return "enregistree";
    const issue = await enregistrer();
    return issue === "enregistree" && aPerdre() ? "echec" : issue;
  }, [aPerdre, enregistrer]);

  /** Modifications non enregistrées : l'éditeur diffère de ce qui a été lu ou enregistré en dernier, ou part encore. */
  const modifiee = ouverte !== null && (etat.envois.length > 0 || empreinteDe(etat.saisie) !== empreinteDe(etat.base));

  /**
   * Studio 06 · révisions : « Repartir de cette révision ». Crée une révision qui reprend le contenu de `revision` ; la
   * révision actuelle est gardée. Refusé sans requête si l'éditeur a des modifications non enregistrées. Après succès,
   * l'étude est relue (nouvelle révision actuelle) et la consultation se ferme ; ce qui a été saisi pendant la reprise reste.
   */
  /**
   * Identifiant de la demande de reprise en cours, gardé jusqu'à une réponse du serveur : un nouvel essai après une
   * réponse perdue rejoue la même demande (même réponse, aucune seconde révision) au lieu de finir en conflit.
   * `relireSeulement` : après un résultat inconnu, relit les révisions sans rien envoyer.
   */
  const demandeReprise = useRef<{ cle: string; requestId: string } | null>(null);
  const reprendreRevision = useCallback(async (revision: number, relireSeulement = false): Promise<IssueReprise> => {
    if (!ouverte) return { ok: false, texte: MV.echecReprise };
    if (modifiee) return { ok: false, texte: MV.modifications };
    if (conflitEnAttente.current) return { ok: false, texte: M.conflitChoix };
    // Reprise précédente créée mais non relue : l'éditeur ne porte pas encore la tête ; « Relire l'étude » d'abord.
    if (repriseARelire.current) return { ok: false, texte: M.repriseARelire };
    setOccupe(true);
    enReprise.current = true;
    setReprise(true);
    const enCours = relireSeulement ? MV.relectureEnCours : M.repriseEnCours;
    setAvis({ ton: "info", texte: enCours });
    const base = `${API_ETUDES_ECONOMIQUES}/${encodeURIComponent(ouverte.id)}`;
    const cle = `${ouverte.id}:${revision}:${ouverte.revision}`;
    if (demandeReprise.current?.cle !== cle) demandeReprise.current = { cle, requestId: crypto.randomUUID() };
    const { requestId } = demandeReprise.current;
    let resultat: IssueReprise = { ok: false, texte: MV.resultatInconnu, inconnue: true };
    let creee = revision;
    const refuser = (texte: string): never => { resultat = { ok: false, texte }; throw new EnvoiRefuse(); };
    const inconnu = (texte: string): never => { resultat = { ok: false, texte, inconnue: true }; throw new EnvoiRefuse(); };
    const issue = await envoyer({ ...controle.etat().saisie, demande: requestId }, async (tete, signal) => {
      const attendue = tete?.revision ?? ouverte.revision;
      const relire = () => lireTete(ouverte.id, signal);
      // Ce que le serveur a fait se relit ; la demande gardée se rejoue sans rien créer deux fois.
      const issueInconnue = async (): Promise<Issue> => {
        let l: Awaited<ReturnType<typeof relire>>;
        try { l = await relire(); } catch (e) {
          if (signal.aborted) throw e;
          return inconnu(MV.resultatInconnu);
        }
        const suite = issueRelue(attendue, revision, l.o);
        if (suite === "non-visible") return inconnu(MV.nonVisible);
        demandeReprise.current = null;
        // Une autre révision est arrivée : relue à la demande de la personne, elle s'affiche avec le choix du conflit.
        if (suite === "autre") { if (relireSeulement) throw new TeteDepassee(l); return refuser(M.conflit); }
        creee = l.o.revision;
        return { type: "enregistree", ...l };
      };
      if (relireSeulement) return issueInconnue();
      let r: { revision: number };
      try {
        r = await apiRequest<{ revision: number }>(`${base}/versions/${revision}/repartir`, {
          method: "POST", body: JSON.stringify({ requestId, expectedRevision: attendue }),
          headers: { "Content-Type": "application/json" }, signal,
        });
      } catch (e) {
        if (signal.aborted) throw e;
        const refus = texteRefusReprise(e);
        if (refus !== null) { demandeReprise.current = null; return refuser(refus); }
        return issueInconnue();
      }
      demandeReprise.current = null;
      creee = r.revision;
      // Révision créée : si sa relecture échoue, l'écran le dit, sans prétendre le contraire ; l'enregistrement suivant
      // part de cette révision (la sienne), pas de celle d'avant, et n'entre pas en conflit avec elle.
      let l: Awaited<ReturnType<typeof relire>>;
      try { l = await relire(); } catch (e) {
        if (signal.aborted) throw e;
        teteLue.current = { ...(tete ?? ouverte), revision: r.revision };
        setARelire(true);
        return refuser(gabaritValeurs(TEXTES_REVISION_STUDIO06[LANGUE].creeeNonRelue, r.revision));
      }
      if (l.o.revision !== r.revision) {
        teteLue.current = { ...(tete ?? ouverte), revision: r.revision };
        throw new TeteDepassee(l);
      }
      return { type: "enregistree", ...l };
    });
    enReprise.current = false;
    setReprise(false);
    setAvis((av) => (av?.texte === enCours ? null : av));
    if (issue.type === "abandon") return resultat;
    setOccupe(false);
    if (issue.type === "enregistree") {
      // Reprise créée et relue : l'éditeur porte la tête, rien ne reste à relire.
      setARelire(false);
      oublierFormulaires(affichee.current.cle);
      // L'édition était bloquée : l'éditeur et ses formulaires (taux, poste, plage) repartent du contenu repris.
      setGeneration((g) => g + 1);
      setAvis({ ton: "info", texte: gabaritValeurs(TEXTES_REVISION_STUDIO06[LANGUE].creee, creee, revision) });
      fermerConsultation();
      void charger();
      return { ok: true };
    }
    if (issue.type === "conflit") return { ok: false, texte: M.conflit };
    if (repriseARelire.current && !resultat.ok) setAvis({ ton: "avertissement", texte: resultat.texte, relire: true });
    if (issue.type === "refus") return issue.erreur instanceof EnvoiRefuse ? resultat : { ok: false, texte: MV.resultatInconnu, inconnue: true };
    return resultat;
  }, [ouverte, modifiee, controle, envoyer, lireTete, fermerConsultation, charger, setARelire]);
  const repartir = useCallback((revision: number, relireSeulement?: boolean) => suivre(reprendreRevision(revision, relireSeulement)), [suivre, reprendreRevision]);

  /** Conflit : la version enregistrée entre-temps remplace la saisie, rien n'est envoyé. */
  const reprendreAutre = useCallback(() => {
    if (!conflit) return;
    identifier(conflit.o, conflit.projet);
    oublierNonCreee();
    setChoix({ etat: "ferme" });
    repartirDe(relue.cle, conflit.editeur);
    setConflit(null);
    setAvis({ ton: "info", texte: M.versionReprise });
    void charger();
  }, [conflit, identifier, repartirDe, relue.cle, setConflit, charger]);
  /** Conflit : la saisie remplace la version enregistrée entre-temps, en une nouvelle révision fondée sur elle. */
  const remplacer = useCallback(() => {
    if (!conflit) return;
    identifier(conflit.o, conflit.projet);
    oublierNonCreee();
    setConflit(null);
    void enregistrer();
  }, [conflit, identifier, setConflit, enregistrer]);

  /** « Relire l'étude » après une relecture coupée : la révision enregistrée devient celle de l'écran, la saisie reste. */
  const relire = useCallback(async () => {
    const id = teteLue.current?.id;
    if (!id) return;
    controleur.current?.abort();
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    try {
      const l = await lireTete(id, c.signal);
      if (c.signal.aborted) return;
      // Reprise non relue : tout l'éditeur repart de la tête relue (cadre, sources, postes), comme à l'ouverture.
      if (repriseARelire.current) {
        identifier(l.o, l.projet);
        repartirDe(cleEtude(l.o.id), l.editeur);
        setARelire(false);
        setAvis({ ton: "info", texte: M.enregistre });
        void charger();
        return;
      }
      // La tête n'est plus la révision écrite : un autre onglet a écrit depuis. Sa version est montrée en conflit,
      // jamais prise pour la sienne : ni la base de l'envoi suivant, ni le contenu de l'éditeur.
      if (l.o.revision !== teteLue.current?.revision) {
        ouvrirConflit(l);
        setAvis({ ton: "erreur", texte: M.conflitChoix });
        void charger();
        return;
      }
      const sansFrappe = intacte();
      identifier(l.o, l.projet);
      setRelue((r) => ({ cle: r.cle, editeur: l.editeur }));
      setAvis(sansFrappe ? { ton: "info", texte: M.enregistre } : { ton: "avertissement", texte: M.enregistreSaisieEnCours });
      void charger();
    } catch {
      if (!c.signal.aborted) setAvis({ ton: "erreur", texte: M.relectureImpossible, relire: true });
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [identifier, lireTete, charger, ouvrirConflit, repartirDe, setARelire]);

  /**
   * Retour sur une étude quittée avec une saisie non enregistrée : elle est relue avant tout enregistrement. Écrite ailleurs
   * entre-temps, le conflit le montre ; jamais d'écrasement.
   */
  const retrouver = useCallback(async (q: Quittee) => {
    const c = new AbortController();
    controleur.current = c;
    setOccupe(true);
    try {
      const l = await lireTete(q.o.id, c.signal);
      if (c.signal.aborted) return;
      const { saisie: s, base } = controle.etat();
      const [saisi, lue, tete] = [empreinteDe(s), empreinteDe(base), empreinteDe(l.editeur)];
      const aEnregistrer = saisi !== lue && saisi !== tete;
      if (aEnregistrer && l.o.revision !== q.o.revision) {
        ouvrirConflit(l);
        setAvis({ ton: "erreur", texte: M.conflitChoix });
        return;
      }
      identifier(l.o, l.projet);
      // Rien de saisi dans l'étude elle-même, ou l'envoi coupé en quittant la page avait abouti : elle porte la tête.
      if (aEnregistrer) controle.enregistree(base, l.editeur); else controle.reprendre(l.editeur);
      setRelue({ cle: q.cle, editeur: l.editeur });
      setAvis(aEnregistrer || formulaireCommence(q.cle) ? { ton: "avertissement", texte: M.saisieRetrouvee } : { ton: "info", texte: M.enregistre });
    } catch (e) {
      if (c.signal.aborted) return;
      // L'étude n'est plus accessible à ce compte : sa saisie ne peut plus partir.
      if (e instanceof ApiError && [403, 404, 410].includes(e.status)) { nouvelle(); setAvis({ ton: "erreur", texte: M.ouvertureImpossible }); }
      else setAvis({ ton: "erreur", texte: M.relectureImpossible, relire: true });
    } finally {
      if (!c.signal.aborted) setOccupe(false);
    }
  }, [controle, identifier, lireTete, nouvelle, ouvrirConflit]);
  // Une seule fois, à l'arrivée sur la page.
  useEffect(() => { if (retour) void suivre(retrouver(retour)); }, []);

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
  }, [setSaisie]);
  const choisirSaisie = useCallback((s: SaisieCadre) => {
    // Un autre projet choisi efface le refus du précédent.
    if (s.projet !== saisie.projet) setRefusProjet(false);
    setSaisie(s);
  }, [saisie.projet, setSaisie]);
  // L'écran montre toujours ce qui sera envoyé : une saisie gardée qui porte un projet non enregistré
  // (retour sur l'étude, enregistrement fini pendant le choix) rouvre le choix sur ce projet.
  const projetAEnvoyer = !projetEnregistre && saisie.projet !== "";
  useEffect(() => {
    if (projetAEnvoyer && choix.etat === "ferme") void proposer();
  }, [projetAEnvoyer, choix.etat, proposer]);
  const rattachement: Rattachement = { choix, enregistre: projetEnregistre, refus: refusProjet, proposer: () => void proposer(), rester };

  return {
    saisie, setSaisie: choisirSaisie, rattachement, sources, setSources, scenarios, setScenarios, enregistres, sensibilites, setSensibilites, diagnostic, setDiagnostic,
    ouverte, liste, avis, occupe, ouvrir, nouvelle, enregistrer, consultation, consulter: (r: number) => void consulter(r), fermerConsultation,
    aPerdre, enregistrerDabord,
    etatSaisie: (etat.envois.length > 0 ? "envoi" : !aPerdre() ? (ouverte ? "enregistree" : "jamais-enregistree") : etat.echec ? "echec" : "non-enregistree") as EtatSaisieQuittee,
    modifiee, repartir, relire: () => void relire(), cle: relue.cle, version: `${relue.cle}#${generation}`, reprise, aRelire,
    conflit: conflit && { revision: conflit.revision, enregistreLe: conflit.enregistreLe, parties: conflit.parties, ...(conflit.rattacheA ? { rattacheA: conflit.rattacheA } : {}) }, reprendreAutre, remplacer,
  };
}

/**
 * Conflit d'enregistrement : ce que porte la révision enregistrée entre-temps (numéro, date, sections touchées), puis le
 * choix de la personne. Les études sont celles du compte connecté : l'autre écriture vient d'un autre onglet ou appareil.
 */
export function ConflitEnregistrement({ conflit, reprendre, remplacer }: { conflit: ConflitEtude; reprendre: () => void; remplacer: () => void }) {
  const T = TEXTES_REVISION_STUDIO06[LANGUE];
  const titre = useId();
  const parties = conflit.parties.map((p) => T.partiesEditeur[p]).join(", ");
  return (
    <section className="studio-economie-conflit" aria-labelledby={titre} data-studio-etude-conflit={conflit.revision}>
      <h2 id={titre}>{M.conflitTitre}</h2>
      <p translate="no" data-studio-conflit-detail>
        {conflit.enregistreLe ? gabaritValeurs(T.conflitDetail, conflit.revision, dateEnregistrement(conflit.enregistreLe)) : gabaritValeurs(T.conflitDetailSansDate, conflit.revision)}
      </p>
      {conflit.rattacheA && <p translate="no" data-studio-conflit-rattachement>{gabaritValeurs(T.conflitRattachement, conflit.rattacheA)}</p>}
      <p translate="no" data-studio-conflit-parties>{parties ? gabaritValeurs(T.conflitParties, parties) : T.conflitAucune}</p>
      <div className="studio-economie-actions">
        <button type="button" onClick={reprendre} data-studio-conflit-reprendre>{M.reprendreAutre}</button>
        <button type="button" className="studio-bouton-principal" onClick={remplacer} data-studio-conflit-remplacer>{M.garderMaSaisie}</button>
      </div>
      <p className="studio-economie-motif" data-studio-conflit-garde>{M.autreRevisionGardee}</p>
    </section>
  );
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
