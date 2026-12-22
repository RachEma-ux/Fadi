import { machineConduit } from "./conduit-fluide.js";
/** Machines des outils de sélection et de tracé linéaire (lot 2) : Sélection, Lasso, Gomme, Ligne, Main levée ; Courbe de Bézier et Courbe par points (F03) ; Mur (cas 4, étape 4) ; Réserve (étape 7b). */
import type { MachineOutil } from "./machine.js";
import { machineGomme } from "./gomme.js";
import { machineLasso } from "./lasso.js";
import { machineLigne } from "./ligne.js";
import { machineMainLevee } from "./main-levee.js";
import { machineCourbeBezier, machineCourbePoints } from "./courbe-libre.js";
import { machineModifierCourbe } from "./modifier-courbe.js";
import { machineMur } from "./mur.js";
import { machineBaie } from "./baie.js";
import { machineAppareilElectrique } from "./appareil-electrique.js";
import { machineTracerCables } from "./tracer-cables.js";
import { machinePanneauxSolaires } from "./panneaux-solaires.js";
import { machineDalle } from "./dalle.js";
import { machineToiture } from "./toiture.js";
import { machineEscalier } from "./escalier.js";
import { machineGardeCorps } from "./garde-corps.js";
import { machineRampe } from "./rampe.js";
import { machineMenuiserie } from "./menuiserie.js";
import { machineSolPlinthes } from "./sol-plinthes.js";
import { machineProfilChemin } from "./profil-chemin.js";
import { machineReserve } from "./reserve.js";
import { machineCalage } from "./calage.js";
import { machineSelection } from "./selection.js";

export const MACHINES_TRACE: readonly MachineOutil<any>[] = [machineSelection, machineLasso, machineGomme, machineLigne, machineMainLevee, machineCourbeBezier, machineCourbePoints, machineModifierCourbe, machineMur, machineBaie, machineDalle, machineToiture, machineEscalier, machineGardeCorps, machineRampe, machineMenuiserie, machineSolPlinthes, machineProfilChemin, machineAppareilElectrique, machineTracerCables, machineConduit, machinePanneauxSolaires, machineReserve, machineCalage];
