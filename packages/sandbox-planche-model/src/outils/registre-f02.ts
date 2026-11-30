/** Machines de la famille F02 « Modification et déformation » (lots 0 à 2) : Lire la pente, Rendre coplanaire, Étirer. */
import { machineCopierChemin } from "./copier-chemin.js";
import { machineEtirer } from "./etirer.js";
import { machineLirePente } from "./lire-pente.js";
import type { MachineOutil } from "./machine.js";
import { machineRendreCoplanaire } from "./rendre-coplanaire.js";

export const MACHINES_F02: readonly MachineOutil<any>[] = [machineLirePente, machineRendreCoplanaire, machineEtirer, machineCopierChemin];
