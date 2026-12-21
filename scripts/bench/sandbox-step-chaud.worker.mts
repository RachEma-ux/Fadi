// Travailleur du banc B8.3c : OCCT chargé une seule fois, puis une lecture de scène STEP par message (lecture du
// produit : `lireSceneStep`, comme `apps/api/src/lib/sandbox-step.worker.ts`). Banc seulement : rien n'est branché.
import { parentPort } from "node:worker_threads";
import { MoteurExact } from "../../packages/geometry-exact/src/index.ts";

const t0 = performance.now();
const moteur = await MoteurExact.charger();
parentPort!.postMessage({ genre: "pret", chargementMs: performance.now() - t0 });
parentPort!.on("message", (donnees: Uint8Array) => {
  const t = performance.now();
  try {
    const scene = moteur.lireSceneStep(new TextDecoder("utf-8", { fatal: true }).decode(donnees));
    const contenu = JSON.stringify({ objets: scene.objets.map((o) => ({ nom: o.nom, positions: o.positions, triangles: o.triangles })) });
    parentPort!.postMessage({ genre: "lu", ms: performance.now() - t, octets: contenu.length });
  } catch (e) {
    parentPort!.postMessage({ genre: "erreur", ms: performance.now() - t, message: String((e as Error).message) });
  }
});
