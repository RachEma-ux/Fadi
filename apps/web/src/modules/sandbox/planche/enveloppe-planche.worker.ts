/// <reference lib="webworker" />
/**
 * Travailleur du contrôle de l'enveloppe (cas 4, étape 7c, D6-F20b-004) : `controlerEnveloppe` tourne hors du fil
 * principal ; la Planche le relance à la fin de chaque opération (avec un court délai) et ne garde que le dernier
 * résultat. Protocole commun des Workers (`lib/calcul`, ADR-COMPUTE-01, lot B3-b). Rien n'est modifié dans le modèle.
 */
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { TRAITEMENTS_ENVELOPPE } from "./enveloppe-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_ENVELOPPE);
