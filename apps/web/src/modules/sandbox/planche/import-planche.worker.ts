/// <reference lib="webworker" />
/**
 * Travailleur d'import de la Planche (cas 4, étape 7a, D10-F14-027) : lecture du fichier (OBJ, STL, IFC ; à l'étape 7,
 * glTF, GLB, 3MF, COLLADA, 3DS, PLY, FBX) et construction des maillages hors du fil principal, avec progression ; la
 * Planche reste utilisable pendant l'import. Rien n'est posé ici : le fil principal pose les contenus rendus.
 *
 * Compute Engine, lot B8.3 : le travailleur est branché sur le protocole commun (`lib/calcul/protocole-worker.ts`) ;
 * les traitements sont dans `import-traitements.ts`, partagés avec l'exécution directe.
 */
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { TRAITEMENTS_IMPORT } from "./import-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_IMPORT);
