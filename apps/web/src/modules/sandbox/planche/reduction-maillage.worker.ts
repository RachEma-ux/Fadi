/// <reference lib="webworker" />
/**
 * Travailleur « Réduire le maillage » (cas 4, lot C1, suite point 4 : D3-F15b-001) : calcule l'aperçu de la réduction
 * d'un contenu hors du fil principal. Protocole commun des Workers (`lib/calcul`, ADR-COMPUTE-01, pilote B3) : demande
 * `{ id, nature, charge }`, une réponse valeur ou erreur. Rien n'est posé ici.
 */
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { TRAITEMENTS_REDUCTION } from "./reduction-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_REDUCTION);
