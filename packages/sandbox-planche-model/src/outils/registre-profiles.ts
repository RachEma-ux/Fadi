/** Registre des outils de la chaîne des profilés (lot L12) : Profilé, Profilés depuis arêtes (L12) ; Onglet, Coupe par profil, Allonger une pièce (L13). */
import type { MachineOutil } from "./machine.js";
import { machineProfile } from "./profile.js";
import { machineProfilesAretes } from "./profiles-aretes.js";
import { MACHINE_PANNEAU } from "./panneau.js";
import { MACHINE_CAISSON, MACHINE_BOITE_EN_CAISSON } from "./caisson.js";
import { MACHINE_FACADES_TIROIRS, MACHINE_LINEAIRE_NICHE } from "./agencement-bois.js";
import { MACHINE_CHARPENTE_BOIS } from "./charpente-bois.js";
import { MACHINE_ASSEMBLAGE_BOIS } from "./assemblage-bois.js";
import { MACHINE_PERCAGES_BOIS } from "./percages-bois.js";
import { machineAlignerFace, machineAllongerPiece, machineCoupeProfil, machineOnglet } from "./assemblages-pieces.js";

export const MACHINES_PROFILES: readonly MachineOutil<any>[] = [machineProfile, machineProfilesAretes, machineOnglet, machineCoupeProfil, machineAllongerPiece, machineAlignerFace, MACHINE_PANNEAU, MACHINE_CAISSON, MACHINE_BOITE_EN_CAISSON, MACHINE_FACADES_TIROIRS, MACHINE_LINEAIRE_NICHE, MACHINE_PERCAGES_BOIS, MACHINE_CHARPENTE_BOIS, MACHINE_ASSEMBLAGE_BOIS];
