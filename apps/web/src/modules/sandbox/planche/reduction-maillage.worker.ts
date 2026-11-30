/// <reference lib="webworker" />
/**
 * Travailleur « Réduire le maillage » (cas 4, lot C1, suite point 4 : D3-F15b-001) : calcule l'aperçu de la réduction
 * d'un contenu hors du fil principal. Rien n'est posé ici : le fil principal pose l'aperçu rendu, en un seul pas.
 */
import { apercuReductionContenu, type Contexte, type OptionsReduction, type ResultatApercuReduction } from "@parcours/sandbox-planche-model";

export interface DemandeReduction {
  readonly contenu: Contexte;
  readonly nom: string;
  readonly options: OptionsReduction;
  readonly occurrences: number;
  /** Plus grand agrandissement de la définition dans le dessin (écart comparé dans le dessin). */
  readonly echelle: number;
}

export interface ReponseReduction {
  readonly resultat: ResultatApercuReduction;
  readonly ms: number;
}

self.onmessage = (e: MessageEvent<DemandeReduction>) => {
  const t0 = performance.now();
  const d = e.data;
  const resultat = apercuReductionContenu(d.contenu, d.nom, d.options, d.occurrences, d.echelle);
  (self as unknown as Worker).postMessage({ resultat, ms: Math.round(performance.now() - t0) } satisfies ReponseReduction);
};
