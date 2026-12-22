/**
 * GDE-L11 (relecture E-27 de 10983732, P2-1) : triangulation hors du fil des requêtes. Le calcul se fait dans un
 * travailleur (même disposition que la lecture des contenus de projet de la PR #904 et que sandbox-step), arrêté au
 * délai du budget GDE ; les sommets sont bornés avant tout calcul. Un calque ne peut donc ni bloquer l'API, ni
 * l'épuiser : il est refusé, avec sa vraie cause.
 */
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { BUDGET_GDE } from "./intersection-gde.js";
import type { DemandeTriangulation, ReponseTriangulation } from "./triangulation.worker.js";

/** `delai` : arrêtée au délai ou à la limite de mémoire ; `indisponible` : le calcul n'a pas pu commencer. */
export type IssueTriangulation = ReponseTriangulation | { readonly ok: false; readonly cause: "delai" | "indisponible" };

const POSTES = 1, FILE_MAX = 50, REPOS_MS = 60_000, MEMOIRE_MO = 512;

interface Tache { readonly demande: DemandeTriangulation; readonly delai: number; readonly finir: (i: IssueTriangulation) => void }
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
    const erreur = (e: NodeJS.ErrnoException) => finir({ ok: false, cause: e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "delai" : "indisponible" });
    const sortie = () => finir({ ok: false, cause: "indisponible" });
    const minuterie = setTimeout(() => finir({ ok: false, cause: "delai" }), t.delai);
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
    const t = file.shift();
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

/** Triangule les WKB d'un calque hors du fil des requêtes. Ne lève jamais. */
export function triangulerIsole(demande: DemandeTriangulation, delai: number = BUDGET_GDE.dureeMs): Promise<IssueTriangulation> {
  if (file.length >= FILE_MAX) return Promise.resolve({ ok: false, cause: "indisponible" });
  return new Promise((finir) => {
    file.push({ demande, delai, finir });
    avancer();
  });
}
