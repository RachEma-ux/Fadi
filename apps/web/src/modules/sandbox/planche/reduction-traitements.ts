/**
 * Traitement « Réduire le maillage » (cas 4, lot C1, suite point 4 : D3-F15b-001), branché sur le protocole commun des
 * Workers (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01, pilote B3). La même table sert au travailleur
 * (`reduction-maillage.worker.ts`) et à l'exécution directe sans Worker : même code, mêmes résultats. Rien n'est posé
 * ici : le fil principal pose l'aperçu rendu, en un seul pas.
 */
import { apercuReductionContenu, type Contexte, type OptionsReduction, type ResultatApercuReduction } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../../../lib/calcul/protocole-worker";

export const NATURE_REDUCTION = "planche.reduction";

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
  /** Durée du calcul seul (ms), mesurée là où il tourne. */
  readonly ms: number;
}

export const TRAITEMENTS_REDUCTION: Traitements = {
  [NATURE_REDUCTION]: {
    executer: (d: DemandeReduction): ReponseReduction => {
      const t0 = performance.now();
      const resultat = apercuReductionContenu(d.contenu, d.nom, d.options, d.occurrences, d.echelle);
      return { resultat, ms: Math.round(performance.now() - t0) };
    },
  },
};
