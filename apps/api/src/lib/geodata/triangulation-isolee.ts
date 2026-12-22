/**
 * GDE-L11 (relecture E-27 de 10983732, P2-1) : triangulation hors du fil des requêtes. Le calcul se fait dans un
 * travailleur (même disposition que la lecture des contenus de projet de la PR #904 et que sandbox-step), arrêté à
 * une échéance courte comptée dès l'entrée dans la file ; les sommets sont bornés avant tout calcul. Un calque ne peut donc ni bloquer l'API, ni
 * l'épuiser : il est refusé, avec sa vraie cause.
 */
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import type { DemandeTriangulation, ReponseTriangulation } from "./triangulation.worker.js";

/**
 * `delai` : le calcul a eu le délai entier sans finir ; `memoire` : arrêté à la limite de mémoire ; `indisponible` : le
 * calcul n'a pas pu commencer ou n'a pas eu le délai entier (file pleine, attente dans la file, travailleur absent).
 */
export type IssueTriangulation = ReponseTriangulation | { readonly ok: false; readonly cause: "delai" | "memoire" | "indisponible" };

/**
 * Relecture E-27 de e0905982 (P2) : délai court, compté dès l'entrée dans la file (échéance), et non au début du
 * calcul ; la lecture n'attend jamais plus que lui, et aucune transaction n'est ouverte pendant l'attente.
 */
export const DELAI_TRIANGULATION_MS = 3_000;
const POSTES = 1, FILE_MAX = 50, REPOS_MS = 60_000, MEMOIRE_MO = 512;

interface Tache { readonly demande: DemandeTriangulation; readonly delai: number; readonly echeance: number; readonly finir: (i: IssueTriangulation) => void }
interface Poste { worker: Worker | null; libre: boolean; repos?: NodeJS.Timeout }
const postes: Poste[] = Array.from({ length: POSTES }, () => ({ worker: null, libre: true }));
const file: Tache[] = [];

function demarrer(): Worker {
  const source = new URL("./triangulation.worker-dev.mjs", import.meta.url);
  const w = new Worker(existsSync(source) ? source : new URL("./geodata-triangulation.worker.js", import.meta.url), {
    execArgv: [], resourceLimits: { maxOldGenerationSizeMb: MEMOIRE_MO }, stdout: true, stderr: true,
  });
  w.stdout.resume();
  w.stderr.resume();
  // Présent pour toute la vie du travailleur : une erreur entre deux calculs ne doit pas arrêter l'API.
  w.on("error", () => undefined);
  w.once("exit", () => {
    for (const p of postes) if (p.worker === w) p.worker = null;
  });
  return w;
}

async function jouer(poste: Poste, t: Tache): Promise<IssueTriangulation> {
  const worker = (poste.worker ??= demarrer());
  worker.ref();
  const issue = await new Promise<IssueTriangulation>((resolve) => {
    const finir = (i: IssueTriangulation) => {
      clearTimeout(minuterie);
      worker.off("message", lu).off("error", erreur).off("exit", sortie);
      resolve(i);
    };
    const lu = (r: ReponseTriangulation) => finir(r);
    const erreur = (e: NodeJS.ErrnoException) => finir({ ok: false, cause: e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "memoire" : "indisponible" });
    const sortie = () => finir({ ok: false, cause: "indisponible" });
    // Relecture E-27 de 662ed7c1 (P2) : « délai » seulement si le calcul a eu le délai entier ; commencé tard (après
    // une attente dans la file), il est rendu « indisponible », sans rien dire du calque.
    const debut = Date.now();
    const minuterie = setTimeout(() => finir({ ok: false, cause: Date.now() - debut >= t.delai ? "delai" : "indisponible" }),
      Math.max(0, t.echeance - debut));
    worker.once("message", lu).once("error", erreur).once("exit", sortie);
    worker.postMessage(t.demande);
  });
  if (issue.ok || issue.cause === "triangulation" || issue.cause === "limite") worker.unref();
  else {
    poste.worker = null;
    await worker.terminate().catch(() => undefined);
  }
  return issue;
}

function avancer(): void {
  for (const poste of postes) {
    if (!poste.libre) continue;
    let t = file.shift();
    // Échéance atteinte pendant l'attente : refus « indisponible » (rien n'a été calculé), sans occuper le poste.
    while (t && t.echeance <= Date.now()) { t.finir({ ok: false, cause: "indisponible" }); t = file.shift(); }
    if (!t) return;
    poste.libre = false;
    clearTimeout(poste.repos);
    void jouer(poste, t).catch((): IssueTriangulation => ({ ok: false, cause: "indisponible" })).then((i) => {
      poste.libre = true;
      poste.repos = setTimeout(() => {
        void poste.worker?.terminate();
        poste.worker = null;
      }, REPOS_MS);
      poste.repos.unref();
      t.finir(i);
      avancer();
    });
  }
}

/** Triangule les WKB d'un calque hors du fil des requêtes, au plus `delai` ms depuis l'appel. Ne lève jamais. */
export function triangulerIsole(demande: DemandeTriangulation, delai: number = DELAI_TRIANGULATION_MS): Promise<IssueTriangulation> {
  if (file.length >= FILE_MAX) return Promise.resolve({ ok: false, cause: "indisponible" });
  return new Promise((finir) => {
    const echeance = Date.now() + delai;
    // Une tâche dont l'échéance tombe dans la file est rendue à l'échéance, sans attendre son tour.
    const garde = setTimeout(() => {
      const i = file.findIndex((t) => t.finir === rendre);
      if (i >= 0) { file.splice(i, 1); rendre({ ok: false, cause: "indisponible" }); }
    }, delai);
    garde.unref();
    let rendu = false;
    function rendre(i: IssueTriangulation) { if (rendu) return; rendu = true; clearTimeout(garde); finir(i); }
    file.push({ demande, delai, echeance, finir: rendre });
    avancer();
  });
}
