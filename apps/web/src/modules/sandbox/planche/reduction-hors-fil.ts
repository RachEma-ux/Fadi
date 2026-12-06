/**
 * Réduire le maillage hors du fil principal (cas 4, lot C1, suite point 4 : D3-F15b-001) : client du travailleur
 * `reduction-maillage.worker.ts`. Un calcul à la fois (le précédent est arrêté) ; au-delà de `DELAI_REDUCTION_MS` le
 * travailleur est arrêté et le calcul rendu « trop long » : la Planche ne reste jamais figée.
 *
 * Pilote du Compute Engine (ADR-COMPUTE-01, lot B3) : le cycle du travailleur (création, délai, annulation, erreur,
 * exécution directe sans Worker) est celui de l'hôte commun `lib/calcul/hote-worker.ts`. Un hôte par calcul, arrêté à
 * l'issue : comme avant, chaque calcul a son propre travailleur, rendu à la fin. Contrat inchangé pour la Planche.
 */
import type { Contexte, OptionsReduction, ResultatApercuReduction } from "@parcours/sandbox-planche-model";
import { ErreurHote, HoteWorker } from "../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../lib/calcul/protocole-worker";
import { NATURE_REDUCTION, TRAITEMENTS_REDUCTION, type DemandeReduction, type ReponseReduction } from "./reduction-traitements";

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
  return { genre: "erreur", message: e instanceof Error ? e.message : String(e) };
}

export function calculerReduction(contenu: Contexte, nom: string, options: OptionsReduction, occurrences: number, echelle = 1): CalculReduction {
  const hote = new HoteWorker({
    creer: () => new Worker(new URL("./reduction-maillage.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-reduction" }),
    delaiMs: DELAI_REDUCTION_MS,
    // Environnement sans travailleur (tests) : calcul direct, même traitement.
    direct: executerDirectement(TRAITEMENTS_REDUCTION),
  });
  const arret = new AbortController();
  const demande: DemandeReduction = { contenu, nom, options, occurrences, echelle };
  const issue = hote.demander<ReponseReduction>(NATURE_REDUCTION, demande, { signal: arret.signal })
    .then((r): IssueReduction => ({ genre: "fini", resultat: r.resultat, ms: r.ms }), issueDepuisErreur)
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
