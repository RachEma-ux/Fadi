/// <reference lib="webworker" />
/**
 * Noyau exact hors du fil principal (P2-1, D-177) : OCCT en WebAssembly, chargé À LA DEMANDE dans ce Worker — jamais à
 * l'ouverture de l'Atelier. Le binaire `.wasm` est un fichier séparé servi par son URL (composant LGPL remplaçable :
 * l'URL peut être remplacée par `localStorage["fadi.occt.wasm"]`, transmise au premier message). Même code que le
 * serveur (`@parcours/geometry-exact`) : l'aperçu calculé ici porte l'empreinte que le serveur devra retrouver.
 */
import { creerNoyauOcctWorker, messageErreurOcct } from "../../../../lib/calcul/occt-worker";

export type DemandeExacte =
  | { id: number; nature: "operation"; op: unknown; wasm?: string }
  | { id: number; nature: "step"; brep: string; pose?: { x: number; y: number; angleDeg: number }; wasm?: string }
  | { id: number; nature: "charger"; wasm?: string };

const portee = self as unknown as DedicatedWorkerGlobalScope;
const noyau = creerNoyauOcctWorker();

portee.onmessage = async (e: MessageEvent<DemandeExacte>) => {
  const d = e.data;
  try {
    const exact = await noyau.charger(d.wasm);
    const valeur = noyau.executer(exact, d);
    portee.postMessage({ id: d.id, valeur });
  } catch (err) {
    portee.postMessage({ id: d.id, erreur: messageErreurOcct(err) });
  }
};
