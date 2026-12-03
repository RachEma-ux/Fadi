/**
 * Réduire le maillage hors du fil principal (cas 4, lot C1, suite point 4 : D3-F15b-001) : client du travailleur
 * `reduction-maillage.worker.ts`. Un calcul à la fois (le précédent est arrêté) ; au-delà de `DELAI_REDUCTION_MS` le
 * travailleur est arrêté et le calcul rendu « trop long » : la Planche ne reste jamais figée.
 */
import { apercuReductionContenu, type Contexte, type OptionsReduction, type ResultatApercuReduction } from "@parcours/sandbox-planche-model";
import type { DemandeReduction, ReponseReduction } from "./reduction-maillage.worker";

/** Durée de calcul au plus (maquette : « au plus 5 s »). */
export const DELAI_REDUCTION_MS = 5000;

export type IssueReduction = { readonly genre: "fini"; readonly resultat: ResultatApercuReduction; readonly ms: number } | { readonly genre: "trop-long" } | { readonly genre: "erreur"; readonly message: string };

export interface CalculReduction {
  readonly issue: Promise<IssueReduction | null>;
  /** Arrête le calcul : l'issue devient `null`. */
  annuler(): void;
}

export function calculerReduction(contenu: Contexte, nom: string, options: OptionsReduction, occurrences: number, echelle = 1): CalculReduction {
  if (typeof Worker === "undefined") {
    // Environnement sans travailleur (tests) : calcul direct.
    const t0 = performance.now();
    const resultat = apercuReductionContenu(contenu, nom, options, occurrences, echelle);
    return { issue: Promise.resolve({ genre: "fini", resultat, ms: Math.round(performance.now() - t0) }), annuler: () => {} };
  }
  const w = new Worker(new URL("./reduction-maillage.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-reduction" });
  let finir: (x: IssueReduction | null) => void = () => {};
  const issue = new Promise<IssueReduction | null>((r) => (finir = r));
  let fini = false;
  const clore = (x: IssueReduction | null) => {
    if (fini) return;
    fini = true;
    clearTimeout(minuterie);
    w.terminate();
    finir(x);
  };
  const minuterie = setTimeout(() => clore({ genre: "trop-long" }), DELAI_REDUCTION_MS);
  w.onmessage = (e: MessageEvent<ReponseReduction>) => clore({ genre: "fini", resultat: e.data.resultat, ms: e.data.ms });
  w.onerror = (e) => clore({ genre: "erreur", message: e instanceof ErrorEvent ? e.message : String(e) });
  w.postMessage({ contenu, nom, options, occurrences, echelle } satisfies DemandeReduction);
  return { issue, annuler: () => clore(null) };
}

/** Révision d'un contenu par son identité (le modèle est immuable) : un numéro par objet contenu rencontré. */
const revisions = new WeakMap<object, number>();
let prochaineRevision = 1;
export function revisionContenu(c: object): number {
  let r = revisions.get(c);
  if (r === undefined) revisions.set(c, (r = prochaineRevision++));
  return r;
}
