/**
 * Lecture d'un fichier reçu, hors du fil des requêtes : le travail se fait dans un travailleur neuf, arrêté au bout de
 * son délai et borné en mémoire. Un fichier trop lourd est refusé avec un motif ; les autres demandes de l'API avancent
 * pendant ce temps. Un seul mécanisme pour les fichiers IFC, STEP et nuages de points de l'Atelier et pour le STEP de
 * la Planche.
 */
import { existsSync } from "node:fs";
import { Worker, type TransferListItem } from "node:worker_threads";

export const DELAI_LECTURE_A_PART_MS = 15_000;
/** Lectures en cours en même temps, puis fichiers en attente de leur tour ; au-delà, la demande est à refaire. */
export const LECTURES_SIMULTANEES = 1;
export const LECTURES_EN_ATTENTE = 3;
/** Mémoire d'un travailleur (Mo) : objets JavaScript, puis mémoire d'un moteur de calcul (IFC, STEP). */
export const MEMOIRE_LECTURE_MO = { objets: 512, moteur: 768 } as const;

/** `interrompue` : arrêtée au délai ou à la limite de mémoire ; `indisponible` : la lecture n'a pas pu se faire. */
export type IssueAPart<T> = { readonly etat: "lue"; readonly reponse: T } | { readonly etat: "interrompue" } | { readonly etat: "indisponible" };

export interface TravailAPart {
  /** Fichier du travailleur en développement (sources TypeScript), puis dans le bundle. */
  readonly developpement: URL;
  readonly production: URL;
  readonly donnees: unknown;
  readonly transferts?: readonly TransferListItem[];
  readonly delai?: number;
  readonly signal?: AbortSignal;
}

/** Lance un travailleur, attend sa première réponse et l'arrête toujours. Ne lève jamais. */
export function executerAPart<T>(t: TravailAPart): Promise<IssueAPart<T>> {
  if (t.signal?.aborted) return Promise.resolve({ etat: "indisponible" });
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(existsSync(t.developpement) ? t.developpement : t.production, {
        workerData: t.donnees,
        transferList: [...(t.transferts ?? [])],
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: MEMOIRE_LECTURE_MO.objets },
        stdout: true,
        stderr: true,
      });
    } catch {
      resolve({ etat: "indisponible" });
      return;
    }
    worker.stdout.resume();
    worker.stderr.resume();
    let termine = false;
    const finir = (issue: IssueAPart<T>) => {
      if (termine) return;
      termine = true;
      clearTimeout(minuterie);
      t.signal?.removeEventListener("abort", annuler);
      void worker.terminate().then(() => resolve(issue), () => resolve(issue));
    };
    const annuler = () => finir({ etat: "indisponible" });
    const minuterie = setTimeout(() => finir({ etat: "interrompue" }), t.delai ?? DELAI_LECTURE_A_PART_MS);
    worker.once("message", (reponse: T) => finir({ etat: "lue", reponse }));
    // Reste présent : une erreur tardive du travailleur ne doit pas arrêter l'API.
    worker.on("error", (e: NodeJS.ErrnoException) => finir({ etat: e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "interrompue" : "indisponible" }));
    worker.once("exit", annuler);
    t.signal?.addEventListener("abort", annuler, { once: true });
    if (t.signal?.aborted) annuler();
  });
}

let enCours = 0;
const attente: (() => void)[] = [];
const comptes = new Set<string>();

/**
 * Donne une place à la lecture d'un compte, puis la rend. `null` : la demande est à refaire, parce que ce compte lit
 * déjà un fichier ou que trop de fichiers attendent. La place se prend avant de recevoir le fichier.
 */
export async function avecPlaceDeLecture<T>(compte: string, faire: (tour: <R>(lire: () => Promise<R>) => Promise<R>) => Promise<T>): Promise<T | null> {
  if (comptes.has(compte) || comptes.size >= LECTURES_SIMULTANEES + LECTURES_EN_ATTENTE) return null;
  comptes.add(compte);
  try {
    return await faire(async (lire) => {
      if (enCours >= LECTURES_SIMULTANEES) await new Promise<void>((r) => attente.push(r));
      else enCours += 1;
      try {
        return await lire();
      } finally {
        const suivant = attente.shift();
        // La place passe directement au suivant.
        if (suivant) suivant();
        else enCours -= 1;
      }
    });
  } finally {
    comptes.delete(compte);
  }
}
