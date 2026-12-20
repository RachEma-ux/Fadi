import { brancher, type PorteeWorker } from "../calcul/protocole-worker";
import { TRAITEMENTS_TUILAGE_K1 } from "./tuilage-k1-traitements";

brancher(self as unknown as PorteeWorker, TRAITEMENTS_TUILAGE_K1);
