import { parentPort } from "node:worker_threads";
import { lireModelePlanche, prouverC5, type PreuveC5 } from "@parcours/sandbox-planche-model";
import type { DemandePreuve } from "./preuve-isolee.js";

parentPort?.on("message", ({ aProuver, delai }: DemandePreuve) => {
  let r: PreuveC5;
  try {
    const m = lireModelePlanche(JSON.parse(aProuver.modele));
    r = m ? prouverC5(m, aProuver.demande, delai) : { etat: "indivisible" };
  } catch {
    r = { etat: "trop-longue" };
  }
  parentPort!.postMessage(r);
});
