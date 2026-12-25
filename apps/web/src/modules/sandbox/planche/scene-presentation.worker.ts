/// <reference lib="webworker" />
/** Travailleur de la scène de présentation (CPT-027) : prépare et compresse, ne pose rien. */
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { TRAITEMENTS_SCENE } from "./scene-presentation-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_SCENE);
