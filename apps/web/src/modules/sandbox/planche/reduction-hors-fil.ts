/**
 * Réduire le maillage hors du fil principal (cas 4, lot C1, suite point 4 : D3-F15b-001) : client du travailleur
 * `reduction-maillage.worker.ts`. Un calcul à la fois (le précédent est arrêté) ; au-delà de `DELAI_REDUCTION_MS` le
 * travailleur est arrêté et le calcul rendu « trop long » : la Planche ne reste jamais figée.
 *
 * Pilote du Compute Engine (ADR-COMPUTE-01, lot B3) : le cycle du travailleur (création, délai, annulation, erreur,
 * exécution directe sans Worker) est celui de l'hôte commun `lib/calcul/hote-worker.ts`. Un hôte par calcul, arrêté à
 * l'issue : comme avant, chaque calcul a son propre travailleur, rendu à la fin. Contrat inchangé pour la Planche : sans
 * Worker (essais) le calcul est direct ; un Worker qui ne se construit pas rend une erreur, comme avant B3.
 */
import { facesRecalculVolume, type Contexte, type IssueRecalculVolume, type OptionsReduction, type ResultatApercuReduction, type TravailRecalculVolume } from "@parcours/sandbox-planche-model";
import { messageCalcul } from "./message-calcul";
import { ErreurHote, HoteWorker } from "../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../lib/calcul/protocole-worker";
import { NATURE_REDUCTION, TRAITEMENTS_REDUCTION, type DemandeReduction, type ReponseReduction } from "./reduction-traitements";
import { validerValeurReduction } from "./validation-reduction";
import { NATURE_VOLUME, type ReponseVolume } from "./volume-traitements";

/** Durée de calcul au plus (maquette : « au plus 5 s »). */
export const DELAI_REDUCTION_MS = 5000;

export type IssueReduction = { readonly genre: "fini"; readonly resultat: ResultatApercuReduction; readonly ms: number } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };

export interface CalculReduction {
  readonly issue: Promise<IssueReduction | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}

/** Issue d'un calcul à partir de l'erreur de l'hôte : annulé → `null`, délai → « trop long », sinon erreur. */
export function issueDepuisErreur(e: unknown): IssueReduction | null {
  if (e instanceof ErreurHote && (e.code === "annulee" || e.code === "remplacee")) return null;
  if (e instanceof ErreurHote && e.code === "delai") return { genre: "trop-long" };
  return { genre: "erreur", message: messageCalcul(e) };
}

/** Environnement du calcul (injecté par les essais) : Worker disponible, et sa fabrique. */
export interface EnvironnementReduction {
  readonly workerDisponible: boolean;
  readonly creer: () => Worker;
}

const environnementNavigateur = (): EnvironnementReduction => ({
  workerDisponible: typeof Worker !== "undefined",
  creer: () => new Worker(new URL("./reduction-maillage.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-reduction" }),
});

/**
 * Lance un calcul. Calcul direct **seulement** sans Worker (essais) ; dans l'application, un Worker qui ne se construit
 * pas rend une erreur (avec le motif du navigateur), jamais un calcul silencieux sur le fil principal présenté comme
 * hors fil (revue de Dot sur #756 : l'hôte commun se replie sur le direct quand la construction échoue, sans que son
 * indicateur `repli` le dise au premier échec).
 */
export function calculerReduction(contenu: Contexte, nom: string, options: OptionsReduction, occurrences: number, echelle = 1, env: EnvironnementReduction = environnementNavigateur()): CalculReduction {
  let travailleur: Worker | undefined;
  if (env.workerDisponible) {
    try {
      travailleur = env.creer();
    } catch (e) {
      return { issue: Promise.resolve({ genre: "erreur", message: e instanceof Error ? e.message : String(e) }), annuler: () => undefined };
    }
  }
  const t = travailleur;
  const hote = new HoteWorker({
    // Un hôte par calcul, une seule demande : le Worker déjà construit sert une fois.
    creer: () => { if (!t) throw new Error("Worker absent"); return t; },
    delaiMs: DELAI_REDUCTION_MS,
    workerDisponible: () => t !== undefined,
    valider: validerValeurReduction,
    ...(t ? {} : { direct: executerDirectement(TRAITEMENTS_REDUCTION) }),
  });
  const arret = new AbortController();
  const demande: DemandeReduction = { contenu, nom, options, occurrences, echelle };
  const issue = hote.demander<ReponseReduction>(NATURE_REDUCTION, demande, { signal: arret.signal, chargeImmuable: true })
    .then((r): IssueReduction => ({ genre: "fini", resultat: r.resultat, ms: r.ms }), issueDepuisErreur)
    .finally(() => hote.arreter());
  return { issue, annuler: () => arret.abort() };
}

/** Première taille mesurée à p95 >= 50 ms en synchrone (voir docs/sandbox/volume-compose-f04.md). */
export const SEUIL_VOLUME_HORS_FIL = 1024;
export const recalculVolumeHorsFilRequis = (t: TravailRecalculVolume): boolean => facesRecalculVolume(t, SEUIL_VOLUME_HORS_FIL) >= SEUIL_VOLUME_HORS_FIL;

export type IssueVolumeHorsFil = { readonly genre: "fini"; readonly resultat: IssueRecalculVolume; readonly ms: number } | Exclude<IssueReduction, { readonly genre: "fini" }>;

/**
 * Recalcul d'un volume composé lourd (F04.4) dans le travailleur, sur l'hôte commun (même délai, même annulation que la
 * réduction). Sans `direct` : l'absence de Worker n'autorise pas de repli bloquant sur le fil principal (erreur).
 */
export function recalculerVolumeHorsFil(travail: TravailRecalculVolume): { readonly issue: Promise<IssueVolumeHorsFil | null>; annuler(): void } {
  const hote = new HoteWorker({
    creer: () => new Worker(new URL("./reduction-maillage.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-volume" }),
    delaiMs: DELAI_REDUCTION_MS,
    valider: validerValeurReduction,
  });
  const arret = new AbortController();
  const issue = hote.demander<ReponseVolume>(NATURE_VOLUME, travail, { signal: arret.signal, chargeImmuable: true })
    .then((r): IssueVolumeHorsFil => ({ genre: "fini", resultat: r.resultat, ms: r.ms }), (e): IssueVolumeHorsFil | null => issueDepuisErreur(e) as IssueVolumeHorsFil | null)
    .finally(() => hote.arreter());
  return { issue, annuler: () => arret.abort() };
}

/** Révision d'un contenu par son identité (le modèle est immuable) : un numéro par objet contenu rencontré. */
const revisions = new WeakMap<object, number>();
let prochaineRevision = 1;
export function revisionContenu(c: object): number {
  let r = revisions.get(c);
  if (r === undefined) revisions.set(c, (r = prochaineRevision++));
  return r;
}
