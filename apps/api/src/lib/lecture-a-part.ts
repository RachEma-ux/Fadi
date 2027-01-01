/**
 * Lecture d'un fichier reçu, hors du processus de l'API : le travail se fait dans un processus neuf, arrêté net au bout
 * de son délai et borné en mémoire. Un fichier trop lourd est refusé avec un motif ; ni sa durée, ni sa mémoire, ni une
 * panne de son lecteur ne touchent l'API. Un seul mécanisme et une seule file pour les fichiers IFC, STEP et nuages de
 * points de l'Atelier et pour le STEP de la Planche.
 */
import { fork, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { setPriority } from "node:os";
import { fileURLToPath } from "node:url";
import { etapesDeballer, type SuiteReponse } from "./listes-a-part.js";
import { avecPlaceDeCalcul } from "./places-calcul.js";
import { parEtapes } from "./rendre-la-main.js";

export const DELAI_LECTURE_A_PART_MS = 15_000;
/** Mémoire d'une lecture (Mo) : objets JavaScript, mémoire d'un moteur de calcul (IFC, STEP), puis tout le processus, et tous les lecteurs ensemble. */
export const MEMOIRE_LECTURE_MO = { objets: 512, moteur: 768, processus: 1536 } as const;

/** `interrompue` : le fichier passe le délai ou la mémoire d'une lecture ; `indisponible` : la lecture n'a pas pu se faire, le fichier n'y est pour rien. */
export type IssueAPart<T> = { readonly etat: "lue"; readonly reponse: T } | { readonly etat: "interrompue"; readonly cause: "delai" | "memoire" } | { readonly etat: "indisponible" };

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

/** Ce que le lecteur envoie : la réponse et le nombre de ses suites, puis chaque suite. */
export type MessageLecteur = { readonly reponse: unknown; readonly suites: number } | { readonly suite: SuiteReponse };

const lecteurs = new Set<ChildProcess>();
process.once("exit", () => { for (const l of lecteurs) l.kill("SIGKILL"); });

/** Mémoire résidente d'un processus (Mo) ; `null` hors de Linux. */
export function memoireDe(pid: number): number | null {
  try {
    return Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "latin1"))?.[1] ?? 0) / 1024;
  } catch {
    return null;
  }
}

/**
 * Démarre un processus de lecture, borné en mémoire et arrêté avec l'API. Lève une erreur s'il ne peut pas démarrer.
 * Rien de l'API ne lui passe : ni ses options, ni ses secrets.
 */
export function demarrerLecteur(o: { readonly developpement: URL; readonly production: URL; readonly objetsMo: number; readonly donnees?: object }): ChildProcess {
  const lecteur = fork(fileURLToPath(existsSync(o.developpement) ? o.developpement : o.production), [JSON.stringify(o.donnees ?? {})], {
    execArgv: [`--max-old-space-size=${o.objetsMo}`],
    env: { PATH: process.env["PATH"] ?? "", TZ: process.env["TZ"] ?? "", NODE_ENV: process.env["NODE_ENV"] ?? "" },
    serialization: "advanced",
    stdio: ["pipe", "ignore", "ignore", "ipc"],
  });
  lecteurs.add(lecteur);
  lecteur.once("exit", () => lecteurs.delete(lecteur));
  // Un lecteur arrêté avant d'avoir tout reçu ferme son entrée : son arrêt suffit à le dire.
  lecteur.stdin!.on("error", () => undefined);
  if (lecteur.pid !== undefined) {
    // Le calcul d'un fichier passe après les demandes de l'API.
    try { setPriority(lecteur.pid, 10); } catch { /* sans effet sur la lecture */ }
    // Si la machine manque de mémoire, le système arrête ce lecteur avant l'API.
    try { writeFileSync(`/proc/${lecteur.pid}/oom_score_adj`, "1000"); } catch { /* hors de Linux */ }
  }
  return lecteur;
}

/**
 * À la limite de ses objets, Node s'arrête lui-même par un de ces signaux. Un autre signal vient du dehors (le système qui
 * manque de mémoire, un arrêt) : il ne dit rien du fichier.
 */
export const arretPourMemoire = (signal: string | null): boolean => signal === "SIGABRT" || signal === "SIGTRAP" || signal === "SIGILL";

/** `seul` : le lecteur passe sa propre borne ; sinon, il est arrêté parce que tous ensemble occupent trop. */
type Trop = (seul: boolean) => void;
const surveilles = new Map<ChildProcess, { readonly borneMo: number; readonly trop: Trop }>();
let ronde: NodeJS.Timeout | undefined;

/** Arrête les lecteurs qui passent leur borne, puis les plus lourds tant que tous ensemble dépassent `ensembleMo`. */
export function verifierMemoires(mesures: readonly { readonly mo: number; readonly borneMo: number; readonly trop: Trop }[], ensembleMo: number): void {
  let total = mesures.reduce((n, m) => n + m.mo, 0);
  for (const m of [...mesures].sort((a, b) => b.mo - a.mo)) {
    if (m.mo <= m.borneMo && total <= ensembleMo) continue;
    total -= m.mo;
    m.trop(m.mo > m.borneMo);
  }
}

/** Appelle `trop` si le processus passe sa borne, ou s'il est le plus lourd de lecteurs trop lourds ensemble ; rend de quoi cesser. */
export function surveillerMemoire(lecteur: ChildProcess, borneMo: number, trop: Trop): () => void {
  surveilles.set(lecteur, { borneMo, trop });
  ronde ??= setInterval(() => verifierMemoires([...surveilles].map(([l, s]) => ({ ...s, mo: memoireDe(l.pid!) ?? 0 })), MEMOIRE_LECTURE_MO.processus), 200);
  return () => {
    surveilles.delete(lecteur);
    if (surveilles.size) return;
    clearInterval(ronde);
    ronde = undefined;
  };
}

/** Attend une place de calcul, lance un processus de lecture, attend sa réponse et l'arrête toujours. Le délai ne compte pas l'attente. Ne lève jamais. */
export async function executerAPart<T>(t: TravailAPart): Promise<IssueAPart<T>> {
  return await avecPlaceDeCalcul(() => lancerAPart<T>(t), { signal: t.signal }) ?? { etat: "indisponible" };
}

function lancerAPart<T>(t: TravailAPart): Promise<IssueAPart<T>> {
  const memoire = t.memoireMo ?? MEMOIRE_LECTURE_MO;
  return new Promise((resolve) => {
    let lecteur: ChildProcess;
    try {
      lecteur = demarrerLecteur({ developpement: t.developpement, production: t.production, objetsMo: memoire.objets, donnees: t.donnees ?? {} });
    } catch {
      resolve({ etat: "indisponible" });
      return;
    }
    let issue: IssueAPart<T> | null = null;
    let recue: { readonly reponse: unknown; readonly attendues: number; readonly suites: SuiteReponse[] } | null = null;
    const finir = (i: IssueAPart<T>) => {
      if (issue) return;
      issue = i;
      clearTimeout(minuterie);
      cesser();
      t.signal?.removeEventListener("abort", annuler);
      if (lecteur.pid === undefined || lecteur.exitCode !== null || lecteur.signalCode !== null) finie();
      else lecteur.kill("SIGKILL");
    };
    // La réponse n'est rendue qu'une fois le processus fini : sa mémoire est alors libre pour la lecture suivante.
    const finie = () => {
      if (!recue || issue!.etat !== "lue") return resolve(issue!);
      const emballee = recue;
      recue = null;
      parEtapes(etapesDeballer(emballee)).then((r) => resolve({ etat: "lue", reponse: r as T }), () => resolve({ etat: "indisponible" }));
    };
    const annuler = () => finir({ etat: "indisponible" });
    const minuterie = setTimeout(() => finir({ etat: "interrompue", cause: "delai" }), t.delai ?? DELAI_LECTURE_A_PART_MS);
    const cesser = surveillerMemoire(lecteur, memoire.processus, (seul) => finir(seul ? { etat: "interrompue", cause: "memoire" } : { etat: "indisponible" }));
    lecteur.on("message", (message) => {
      if (issue) return;
      const m = message as MessageLecteur;
      if ("suite" in m) recue?.suites.push(m.suite);
      else recue ??= { reponse: m.reponse, attendues: m.suites, suites: [] };
      if (recue && recue.suites.length >= recue.attendues) finir({ etat: "lue", reponse: null as T });
    });
    lecteur.on("error", annuler);
    lecteur.once("exit", (_code, signal) => {
      finir(arretPourMemoire(signal) ? { etat: "interrompue", cause: "memoire" } : { etat: "indisponible" });
      finie();
    });
    t.signal?.addEventListener("abort", annuler, { once: true });
    lecteur.stdin!.end(t.octets);
  });
}

/** Une place de lecture : attend son tour, lit, puis laisse la suivante. Une lecture `lourde` garde le tour jusqu'à la fin. */
export type TourDeLecture = <R>(lire: () => Promise<R>, lourde?: (lue: R) => boolean) => Promise<R>;

/** Lectures en même temps, demandes admises en tout une fois leur fichier reçu (attente, lecture, pose). Au-delà, la demande est à refaire. */
export const LECTURES_SIMULTANEES = 1;
export const DEMANDES_MAX = 6;
/** Fichiers reçus en même temps, et ce qu'ils peuvent occuper ensemble en mémoire : un envoi lent n'y tient presque pas de place. */
export const RECEPTIONS_MAX = 100;
export const OCTETS_RECUS_MAX = 256 * 1024 * 1024;

/** Une suite de travaux servis un par un, dans l'ordre d'arrivée. */
interface FileDeTravaux { enCours: number; readonly attente: (() => void)[] }
const fileLectures: FileDeTravaux = { enCours: 0, attente: [] };
/** Émissions de documents : jusqu'à 60 s chacune, elles attendent entre elles et ne retiennent pas une lecture de fichier. */
export const fileEmissions: FileDeTravaux = { enCours: 0, attente: [] };
const comptes = new Set<string>();
let admises = 0, octetsRecus = 0;

/** La demande est à refaire plus tard : trop de fichiers attendent, ou occupent déjà la mémoire. */
export class LecturesOccupees extends Error {}
/** Réception d'une demande : compte ce qu'elle garde en mémoire, `false` quand il n'y a plus de place. */
export type CompterOctets = (octets: number) => boolean;

/** Ce compte lit déjà un fichier, ou fait déjà un calcul à part : sa demande suivante sera refusée jusque-là. */
export const compteEnLecture = (compte: string): boolean => comptes.has(compte);

/**
 * Donne une place à la lecture d'un compte, puis la rend. `null` : la demande est à refaire, parce que ce compte lit
 * déjà un fichier ou que trop de fichiers attendent. Un envoi lent ne prend pas la place d'une lecture : elle se prend
 * une fois le fichier reçu (`tour`), et seule la lecture elle-même attend son tour. La pose qui la suit ne retient aucune autre lecture, sauf si la réponse est
 * lourde : l'API n'en garde alors qu'une en mémoire à la fois. `file` : celle des lectures, sauf pour un travail plus long
 * qui a la sienne ; les places de calcul (`places-calcul.ts`) bornent toutes les files ensemble.
 */
export async function avecPlaceDeLecture<T>(compte: string, faire: (tour: TourDeLecture, compter: CompterOctets) => Promise<T>, file: FileDeTravaux = fileLectures): Promise<T | null> {
  if (comptes.has(compte) || comptes.size >= RECEPTIONS_MAX || admises >= DEMANDES_MAX) return null;
  comptes.add(compte);
  let gardees = 0, admise = false, gardes = 0, finie = false;
  const compter: CompterOctets = (octets) => {
    // Une demande finie a rendu sa place : elle ne compte plus rien.
    if (finie || octetsRecus + octets > OCTETS_RECUS_MAX) return false;
    octetsRecus += octets;
    gardes += octets;
    return true;
  };
  const rendre = () => {
    const suivant = file.attente.shift();
    // La place passe directement au suivant.
    if (suivant) suivant();
    else file.enCours -= 1;
  };
  try {
    return await faire(async (lire, lourde) => {
      if (!admise) {
        if (admises >= DEMANDES_MAX) throw new LecturesOccupees();
        admise = true;
        admises += 1;
      }
      if (file.enCours >= LECTURES_SIMULTANEES) await new Promise<void>((r) => file.attente.push(r));
      else file.enCours += 1;
      let garder = false;
      try {
        const lue = await lire();
        garder = lourde?.(lue) ?? false;
        return lue;
      } finally {
        if (garder) gardees += 1;
        else rendre();
      }
    }, compter);
  } catch (err) {
    if (err instanceof LecturesOccupees) return null;
    throw err;
  } finally {
    finie = true;
    comptes.delete(compte);
    octetsRecus -= gardes;
    if (admise) admises -= 1;
    for (; gardees > 0; gardees--) rendre();
  }
}
