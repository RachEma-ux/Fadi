import {createContext} from "react";
import type {SujetBcfC5} from "@parcours/sandbox-planche-model";

export type AdresseBcf={projet:string;planche:string;revision:string};
export interface EchangeBcf {
  exporter:(adresse:AdresseBcf,sujet:SujetBcfC5)=>Blob;
  lire:(adresse:AdresseBcf,fichier:Blob)=>Promise<SujetBcfC5>;
}
export const BcfC5=createContext<(()=>Promise<EchangeBcf>)|null>(null);
