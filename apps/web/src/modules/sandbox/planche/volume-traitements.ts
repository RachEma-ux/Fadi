/**
 * Traitement « recalcul d'un volume composé » (F04.4), branché sur le protocole commun des Workers
 * (`lib/calcul/protocole-worker.ts`, ADR-COMPUTE-01) dans le travailleur `reduction-maillage.worker.ts`. Le moteur
 * booléen manifold est chargé dans le travailleur ; rien n'est posé ici : le fil principal pose le résultat en un pas.
 * Pas d'exécution directe : un volume lourd ne se recalcule jamais en bloquant le fil principal.
 */
import { calculerRecalculVolume, type IssueRecalculVolume, type TravailRecalculVolume } from "@parcours/sandbox-planche-model";
import type { Traitements } from "../../../lib/calcul/protocole-worker";

export const NATURE_VOLUME = "planche.volume";

export interface ReponseVolume {
  readonly resultat: IssueRecalculVolume;
  /** Durée du calcul seul (ms), moteur chargé, mesurée dans le travailleur. */
  readonly ms: number;
}

export const TRAITEMENTS_VOLUME: Traitements = {
  [NATURE_VOLUME]: {
    executer: async (travail: TravailRecalculVolume): Promise<ReponseVolume> => {
      const { chargerBooleens } = await import("./booleens-manifold");
      const moteur = await chargerBooleens();
      const t0 = performance.now();
      const resultat = calculerRecalculVolume(travail, moteur);
      return { resultat, ms: performance.now() - t0 };
    },
  },
};
