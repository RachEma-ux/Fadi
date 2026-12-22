/**
 * Lecture d'un fichier reçu, hors du processus de l'API : le travail se fait dans un processus neuf, arrêté net au bout
 * de son délai et borné en mémoire. Un fichier trop lourd est refusé avec un motif ; ni sa durée, ni sa mémoire, ni une
 * panne de son lecteur ne touchent l'API. Un seul mécanisme et une seule file pour les fichiers IFC, STEP et nuages de
 * points de l'Atelier et pour le STEP de la Planche.
 */
import { fork, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { setPriority } from "node:os";
import { fileURLToPath } from "node:url";

export const DELAI_LECTURE_A_PART_MS = 15_000;
/** Mémoire d'une lecture (Mo) : objets JavaScript, mémoire d'un moteur de calcul (IFC, STEP), puis tout le processus. */
export const MEMOIRE_LECTURE_MO = { objets: 512, moteur: 768, processus: 1536 } as const;

/** `interrompue` : arrêtée au délai ou à la limite de mémoire ; `indisponible` : la lecture n'a pas pu se faire. */
export type IssueAPart<T> = { readonly etat: "lue"; readonly reponse: T } | { readonly etat: "interrompue" } | { readonly etat: "indisponible" };

export interface TravailAPart {
  /** Programme de lecture en développement (sources TypeScript), puis dans le bundle ; il répond par `repondreAPart`. */
  readonly developpement: URL;
  readonly production: URL;
  /** Le fichier, puis ce qui l'accompagne (petit, transmis à part). */
  readonly octets: Uint8Array;
  readonly donnees?: object;
  readonly delai?: number | undefined;
  readonly memoireMo?: { readonly objets: number; readonly processus: number } | undefined;
  readonly signal?: AbortSignal | undefined;
}

const lecteurs = new Set<ChildProcess>();
process.once("exit", () => { for (const l of lecteurs) l.kill("SIGKILL"); });

/** Mémoire résidente d'un processus (Mo) ; `null` hors de Linux. */
function memoireDe(pid: number): number | null {
  try {
    return Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "latin1"))?.[1] ?? 0) / 1024;
  } catch {
    return null;
  }
}

/** Lance un processus de lecture, attend sa réponse et l'arrête toujours. Ne lève jamais. */
export function executerAPart<T>(t: TravailAPart): Promise<IssueAPart<T>> {
  if (t.signal?.aborted) return Promise.resolve({ etat: "indisponible" });
  const memoire = t.memoireMo ?? MEMOIRE_LECTURE_MO;
  return new Promise((resolve) => {
    let lecteur: ChildProcess;
    try {
      lecteur = fork(fileURLToPath(existsSync(t.developpement) ? t.developpement : t.production), [JSON.stringify(t.donnees ?? {})], {
        // Rien de l'API ne passe au lecteur : ni ses options, ni ses secrets.
        execArgv: [`--max-old-space-size=${memoire.objets}`],
        env: { PATH: process.env["PATH"] ?? "", TZ: process.env["TZ"] ?? "", NODE_ENV: process.env["NODE_ENV"] ?? "" },
        serialization: "advanced",
        stdio: ["pipe", "ignore", "ignore", "ipc"],
      });
    } catch {
      resolve({ etat: "indisponible" });
      return;
    }
    lecteurs.add(lecteur);
    let issue: IssueAPart<T> | null = null;
    const finir = (i: IssueAPart<T>) => {
      if (issue) return;
      issue = i;
      clearTimeout(minuterie);
      clearInterval(surveillance);
      t.signal?.removeEventListener("abort", annuler);
      if (lecteur.pid === undefined || lecteur.exitCode !== null || lecteur.signalCode !== null) finie();
      else lecteur.kill("SIGKILL");
    };
    // La réponse n'est rendue qu'une fois le processus fini : sa mémoire est alors libre pour la lecture suivante.
    const finie = () => {
      lecteurs.delete(lecteur);
      resolve(issue!);
    };
    const annuler = () => finir({ etat: "indisponible" });
    const minuterie = setTimeout(() => finir({ etat: "interrompue" }), t.delai ?? DELAI_LECTURE_A_PART_MS);
    const surveillance = setInterval(() => {
      if ((memoireDe(lecteur.pid!) ?? 0) > memoire.processus) finir({ etat: "interrompue" });
    }, 200);
    lecteur.once("message", (reponse) => finir({ etat: "lue", reponse: reponse as T }));
    lecteur.on("error", annuler);
    lecteur.once("exit", (_code, signal) => {
      // À la limite de ses objets, Node s'arrête par un signal ; le système peut aussi arrêter un processus trop lourd.
      finir({ etat: signal === null ? "indisponible" : "interrompue" });
      finie();
    });
    t.signal?.addEventListener("abort", annuler, { once: true });
    if (lecteur.pid !== undefined) {
      // Le calcul d'un fichier passe après les demandes de l'API.
      try { setPriority(lecteur.pid, 10); } catch { /* sans effet sur la lecture */ }
    }
    // Un lecteur arrêté avant d'avoir tout reçu ferme son entrée : son arrêt suffit à le dire.
    lecteur.stdin!.on("error", () => undefined);
    lecteur.stdin!.end(t.octets);
  });
}

/** Lectures en même temps, demandes admises en tout (réception, attente, lecture, pose). Au-delà, la demande est à refaire. */
export const LECTURES_SIMULTANEES = 1;
export const DEMANDES_MAX = 6;

let enCours = 0;
const attente: (() => void)[] = [];
const comptes = new Set<string>();

/**
 * Donne une place à la lecture d'un compte, puis la rend. `null` : la demande est à refaire, parce que ce compte lit
 * déjà un fichier ou que trop de fichiers attendent. La place se prend avant de recevoir le fichier ; seule la lecture
 * elle-même (`tour`) attend son tour, la pose qui la suit ne retient aucune autre lecture.
 */
export async function avecPlaceDeLecture<T>(compte: string, faire: (tour: <R>(lire: () => Promise<R>) => Promise<R>) => Promise<T>): Promise<T | null> {
  if (comptes.has(compte) || comptes.size >= DEMANDES_MAX) return null;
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
