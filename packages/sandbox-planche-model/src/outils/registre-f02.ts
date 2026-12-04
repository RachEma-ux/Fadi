/** Machines de la famille F02 « Modification et déformation » (lots 0 à 6) : Lire la pente, Rendre coplanaire, Étirer, Copier le long
 * d'un chemin, Projeter sur une face, Déformer, Plier. */
import { machineCopierChemin } from "./copier-chemin.js";
import { machineDeformer } from "./deformer.js";
import { machineEtirer } from "./etirer.js";
import { machineLirePente } from "./lire-pente.js";
import type { MachineOutil } from "./machine.js";
import { machinePlier } from "./plier.js";
import { machineProjeterFace } from "./projeter-face.js";
import { machineRendreCoplanaire } from "./rendre-coplanaire.js";

export const MACHINES_F02: readonly MachineOutil<any>[] = [machineLirePente, machineRendreCoplanaire, machineEtirer, machineCopierChemin, machineProjeterFace, machineDeformer, machinePlier];
