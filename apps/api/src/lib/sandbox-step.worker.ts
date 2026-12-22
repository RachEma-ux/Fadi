import { memoireMoteur } from "./memoire-moteur.js";
import { parentPort, workerData } from "node:worker_threads";
import { ErreurExacte, MoteurExact } from "@parcours/geometry-exact";
import type { LectureStepFabricant, Matrice4 } from "@parcours/sandbox-planche-model";
import type { RefusLectureStep, ResultatLectureStep } from "./sandbox-step.js";

/** La scène doit pouvoir être transférée au téléphone sans échange JSON démesuré. */
const LIMITE_SCENE_OCTETS = 16 * 1024 * 1024;

async function lire(donnees: Uint8Array): Promise<ResultatLectureStep> {
  let step: string;
  try {
    step = new TextDecoder("utf-8", { fatal: true }).decode(donnees);
  } catch {
    return { ok: false, code: "step_fichier" };
  }
  let moteur: MoteurExact;
  try {
    moteur = await MoteurExact.charger();
  } catch {
    return { ok: false, code: "step_indisponible" };
  }
  try {
    const scene = moteur.lireSceneStep(step);
    if (scene.objets.length === 0) return { ok: false, code: "step_solides" };
    // Une clé par occurrence empêche le parcours Fabricants de regrouper deux solides répétés en composant.
    const resultat: LectureStepFabricant = {
      lecture: {
        format: "step",
        uniteFichier: 1,
        axeFichier: "z",
        objets: scene.objets.map((o, i) => ({ nom: o.nom, positions: o.positions, triangles: o.triangles, pose: o.pose as Matrice4, cle: `step-${i}` })),
        matieres: {},
        omis: [],
      },
      uniteSource: scene.uniteSource,
      chemins: scene.objets.map((o) => o.chemin),
      ignores: scene.ignores,
    };
    // Borner aussi les tableaux avant leur sérialisation. Chaque nombre prend au moins un octet.
    const valeurs = scene.objets.reduce((n, objet) => n + objet.positions.length + objet.triangles.length, 0);
    if (valeurs > LIMITE_SCENE_OCTETS) return { ok: false, code: "step_limite" };
    const contenu = JSON.stringify(resultat);
    return Buffer.byteLength(contenu, "utf8") <= LIMITE_SCENE_OCTETS ? { ok: true, contenu } : { ok: false, code: "step_limite" };
  } catch (err) {
    let code: RefusLectureStep = memoireMoteur.atteinte ? "step_limite" : "step_fichier";
    if (err instanceof ErreurExacte) {
      if (err.chemin === "unite") code = "step_unite";
      else if (err.chemin === "limite") code = "step_limite";
      else if (err.chemin === "solides") code = "step_solides";
    }
    return { ok: false, code };
  }
}

const port = parentPort;
if (port) port.postMessage(await lire(workerData as Uint8Array));
