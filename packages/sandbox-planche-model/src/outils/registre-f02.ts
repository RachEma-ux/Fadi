/** Machines de la famille F02 « Modification et déformation » (lots 0 et 1) : Lire la pente, Rendre coplanaire. */
import { machineLirePente } from "./lire-pente.js";
import type { MachineOutil } from "./machine.js";
import { machineRendreCoplanaire } from "./rendre-coplanaire.js";

export const MACHINES_F02: readonly MachineOutil<any>[] = [machineLirePente, machineRendreCoplanaire];
