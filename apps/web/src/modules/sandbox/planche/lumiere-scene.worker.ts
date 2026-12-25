/// <reference lib="webworker" />
/** Travailleur « Lumière des pièces » (X-357) : protocole commun des Workers (`lib/calcul`, ADR-COMPUTE-01). */
import { brancher, type PorteeWorker } from "../../../lib/calcul/protocole-worker";
import { traitementsLumiere } from "./lumiere-traitements";

brancher(self as unknown as PorteeWorker, traitementsLumiere());
