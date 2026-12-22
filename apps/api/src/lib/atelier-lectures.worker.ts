/** Travailleur des lectures de l'Atelier : un fichier, une réponse. */
import { memoireMoteur } from "./memoire-moteur.js";
import { parentPort, workerData } from "node:worker_threads";
import { ErreurNuage, lireNuage } from "@parcours/atelier-model";
import { MoteurExact, type SolideExact } from "@parcours/geometry-exact";
import { lireIfc } from "./atelier-ifc.js";
import type { DemandeAtelier, ReponseAtelier } from "./atelier-lectures.js";

const texte = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function lire(d: DemandeAtelier): Promise<ReponseAtelier<unknown>> {
  if (d.genre === "nuage") {
    try {
      return { ok: true, lecture: lireNuage(d.nom, d.octets, d.plafond) };
    } catch (err) {
      return { ok: false, message: err instanceof ErreurNuage ? err.message : `Nuage illisible : ${texte(err)}` };
    }
  }
  if (d.genre === "ifc") {
    try {
      return { ok: true, lecture: await lireIfc(d.octets) };
    } catch (err) {
      return { ok: false, message: `Fichier IFC illisible : ${texte(err)}` };
    }
  }
  const moteur = await MoteurExact.charger();
  let solides: readonly SolideExact[];
  try {
    solides = moteur.lireSolidesStep(new TextDecoder().decode(d.octets));
  } catch (err) {
    return { ok: false, message: `Fichier STEP illisible : ${texte(err)}` };
  }
  return solides.length ? { ok: true, lecture: solides } : { ok: false, message: "Le fichier STEP ne contient aucun solide." };
}

const reponse = await lire(workerData as DemandeAtelier);
// Une lecture arrêtée faute de mémoire se dit comme telle, quel que soit le message du moteur.
parentPort?.postMessage(memoireMoteur.atteinte && !reponse.ok ? { ok: false, memoire: true } satisfies ReponseAtelier<unknown> : reponse);
