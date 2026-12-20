import { createContext } from "react";
import type { CibleRevueC5 } from "@parcours/sandbox-planche-model";

export interface ConstatC5 extends CibleRevueC5 {
  responsable:string|null;
  statut:string|null;
}
export interface HoteRevueC5 {
  projet:string;
  paquets:string[];
  lire:(paquet:string)=>Promise<ConstatC5[]>;
  ouvrir:(c:ConstatC5)=>void;
}
export const RevueC5=createContext<HoteRevueC5|null>(null);
