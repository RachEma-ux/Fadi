/**
 * Preuve des parties d'une proposition d'agent, hors du fil des requêtes (relecture E-27 : rejouée à chaque lecture de la
 * liste, elle occupait l'API pendant plusieurs secondes). Un seul travailleur, arrêté à une échéance ; une preuve qui n'a
 * pas abouti ne bloque rien : la proposition se décide alors en bloc.
 */
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import type { DemandePropositionAgent, PreuveC5 } from "@parcours/sandbox-planche-model";

/** `modele` : le texte JSON tel que rangé, relu dans le travailleur seulement. */
export interface AProuver { readonly modele: string; readonly demande: DemandePropositionAgent }
export interface DemandePreuve { readonly aProuver: AProuver; readonly delai: number }

/** Temps de calcul d'une preuve ; le travailleur est arrêté un peu après s'il n'a pas rendu la main de lui-même. */
export const DELAI_PREUVE_MS = 10_000;
const MARGE_MS = 3_000, REPOS_MS = 60_000, MEMOIRE_MO = 384;
const ABANDON: PreuveC5 = { etat: "trop-longue" };

interface Tache { readonly charger: () => Promise<AProuver | null>; readonly delai: number; readonly finir: (p: PreuveC5) => void }
/** Une file par compte, servies à tour de rôle. Leur longueur est bornée par la file des propositions (quatre par compte). */
const files = new Map<string, Tache[]>();
let worker: Worker | null = null;
let occupe = false;
let repos: NodeJS.Timeout | undefined;

function prochaine(): Tache | null {
  for (const [compte, file] of files) {
    const t = file.shift()!;
    files.delete(compte);
    if (file.length) files.set(compte, file);
    return t;
  }
  return null;
}

function demarrer(): Worker {
  const source = new URL("./preuve-isolee.worker-dev.mjs", import.meta.url);
  const w = new Worker(existsSync(source) ? source : new URL("./agents-preuve.worker.js", import.meta.url), {
    execArgv: [], resourceLimits: { maxOldGenerationSizeMb: MEMOIRE_MO }, stdout: true, stderr: true,
  });
  w.stdout.resume();
  w.stderr.resume();
  // Présent pour toute la vie du travailleur : une erreur entre deux preuves ne doit pas arrêter l'API.
  w.on("error", () => undefined);
  w.once("exit", () => { if (worker === w) worker = null; });
  return w;
}

async function jouer(t: Tache): Promise<PreuveC5> {
  const aProuver = await t.charger();
  if (!aProuver) return ABANDON;
  const w = (worker ??= demarrer());
  w.ref();
  const preuve = await new Promise<PreuveC5 | null>((resolve) => {
    const finir = (p: PreuveC5 | null) => {
      clearTimeout(minuterie);
      w.off("message", lu).off("error", perdu).off("exit", perdu);
      resolve(p);
    };
    const lu = (p: PreuveC5) => finir(p);
    const perdu = () => finir(null);
    const minuterie = setTimeout(perdu, t.delai + MARGE_MS);
    w.once("message", lu).once("error", perdu).once("exit", perdu);
    w.postMessage({ aProuver, delai: t.delai } satisfies DemandePreuve);
  });
  if (preuve) {
    w.unref();
    return preuve;
  }
  worker = null;
  await w.terminate().catch(() => undefined);
  return ABANDON;
}

function avancer(): void {
  if (occupe) return;
  const t = prochaine();
  if (!t) return;
  occupe = true;
  clearTimeout(repos);
  void jouer(t).catch(() => ABANDON).then((p) => {
    occupe = false;
    repos = setTimeout(() => {
      void worker?.terminate();
      worker = null;
    }, REPOS_MS);
    repos.unref();
    t.finir(p);
    avancer();
  });
}

/** Prouve une proposition pour un compte ; le dessin n'est chargé qu'à son tour (`null` : il a changé). Ne lève jamais. */
export function prouverIsole(compte: string, charger: Tache["charger"], delai = DELAI_PREUVE_MS): Promise<PreuveC5> {
  return new Promise((finir) => {
    const file = files.get(compte) ?? [];
    file.push({ charger, delai, finir });
    files.set(compte, file);
    avancer();
  });
}
