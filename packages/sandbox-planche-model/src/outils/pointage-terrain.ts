/**
 * Cas 4, lot C3, étape 1 (D6-S-005) — Altitude au point : le survol du terrain affiche son altitude (lue par l'interface),
 * chaque clic donne un point à coter ; l'outil reste actif jusqu'à Échap. Il ne modifie rien lui-même : l'interface pose
 * la cote de niveau NGF au point cliqué, en un pas.
 */
import { machinePointage } from "./pointage-l8.js";

export const ID_ALTITUDE_TERRAIN = "pointage-altitude-terrain";
export const CONSIGNES_ALTITUDE_TERRAIN = ["Altitude au point : survolez le terrain pour lire son altitude, cliquez pour poser la cote ; Échap termine."] as const;

export const MACHINE_ALTITUDE_TERRAIN = machinePointage(ID_ALTITUDE_TERRAIN, {
  consignes: () => CONSIGNES_ALTITUDE_TERRAIN,
  fin: (pts) => ({ etat: { points: [], inference: null, erreur: null }, pointObserve: pts[0]! }),
});
