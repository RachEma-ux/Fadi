/// <reference lib="webworker" />
/**
 * Travailleur « Murs depuis un plan scanné » (cas 4, lot C1, suite point 5b : D4-F23-036) : détecte les murs d'une image
 * en niveaux de gris hors du fil principal. Protocole commun des Workers (`lib/calcul`, ADR-COMPUTE-01, lot B3-b) :
 * demande `{ id, nature, charge }`, une réponse valeur ou erreur. Rien n'est posé ici : chaque proposition est acceptée
 * une à une.
 */
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { TRAITEMENTS_SCAN } from "./murs-scan-traitements";

export type { DemandeScan, ReponseScan } from "./murs-scan-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_SCAN);
