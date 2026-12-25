/**
 * Traitement « Murs depuis un plan scanné » (cas 4, lot C1, suite point 5b : D4-F23-036), branché sur le protocole
 * commun des Workers (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01, lot B3-b). La même table sert au travailleur
 * (`murs-scan.worker.ts`) et à l'exécution directe sans Worker : même code, mêmes résultats. Rien n'est posé ici :
 * chaque proposition est acceptée une à une par la Planche.
 */
import { detecterMursScan, type ImageGrise, type ReglagesScan } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../../../lib/calcul/protocole-worker";

export const NATURE_SCAN = "planche.murs-scan";

export interface DemandeScan {
  readonly image: ImageGrise;
  readonly echelle: number;
  readonly reglages: ReglagesScan;
}

export interface ReponseScan {
  readonly resultat: ReturnType<typeof detecterMursScan>;
  /** Durée du calcul seul (ms), mesurée là où il tourne. */
  readonly ms: number;
}

export const TRAITEMENTS_SCAN: Traitements = {
  [NATURE_SCAN]: {
    executer: (d: DemandeScan): ReponseScan => {
      const t0 = performance.now();
      const resultat = detecterMursScan(d.image, d.echelle, d.reglages);
      return { resultat, ms: Math.round(performance.now() - t0) };
    },
  },
};
