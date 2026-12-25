/**
 * Traitement du contrôle de l'enveloppe (cas 4, étape 7c, D6-F20b-004), branché sur le protocole commun des Workers
 * (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01, lot B3-b). La même table sert au travailleur
 * (`enveloppe-planche.worker.ts`) et à l'exécution directe sans Worker. Rien n'est modifié dans le modèle.
 */
import { controlerEnveloppe, type Modele, type ResultatControleEnveloppe } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../../../lib/calcul/protocole-worker";

export const NATURE_ENVELOPPE = "planche.enveloppe";

export interface DemandeControleEnveloppe {
  readonly modele: Modele;
}
export interface ReponseControleEnveloppe {
  readonly resultat: ResultatControleEnveloppe;
  /** Durée du calcul seul (ms), mesurée là où il tourne. */
  readonly ms: number;
}

export const TRAITEMENTS_ENVELOPPE: Traitements = {
  [NATURE_ENVELOPPE]: {
    executer: (d: DemandeControleEnveloppe): ReponseControleEnveloppe => {
      const t0 = performance.now();
      const resultat = controlerEnveloppe(d.modele);
      return { resultat, ms: performance.now() - t0 };
    },
  },
};
