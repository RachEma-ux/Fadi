/**
 * Lecture d'un contenu montré, hors du fil des requêtes : contrôle et copie sans position se font dans un travailleur
 * qu'on arrête au bout de `DELAI_LECTURE_MS`. Quel que soit le format, et même pour un défaut encore inconnu de ses
 * lecteurs, un contenu ne peut ni bloquer l'API, ni l'épuiser, ni empêcher de lire les autres : il est refusé.
 */
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import type { CopieRefusee, LieuConnu, PresentationLue } from "@parcours/sandbox-planche-model";

/** `modele` : le texte JSON tel que rangé, relu dans le travailleur seulement. */
export type ContenuALire =
  /** Planche d'un projet ; `connus` : voir `degresDuLieuMontre`. */
  | { readonly genre: "planche"; readonly nom: string; readonly modele: string; readonly connus: LieuConnu }
  /** Lien de consultation ; `accordee`, `depot` : voir `copieDeConsultation`. */
  | { readonly genre: "consultation"; readonly nom: string; readonly modele: string; readonly accordee: boolean; readonly depot: boolean; readonly projets?: readonly string[]; readonly connus?: readonly (readonly [number, number])[] }
  | { readonly genre: "presentation"; readonly publication: PresentationLue };
export interface Demande { readonly contenu: ContenuALire; readonly avecCopie: boolean }
/** `copie` : JSON de la copie montrable, déjà écrit ; vide si seul le verdict est demandé. `pointsRetenus` : pour l'auteur d'un lien seul. */
export type Reponse = { readonly ok: true; readonly copie: string; readonly sonsRetires: readonly string[]; readonly facesRetirees: number; readonly pointsRetenus?: readonly string[] } | CopieRefusee;
/** `interrompue` : arrêtée au délai ou à la limite de mémoire ; `indisponible` : la lecture n'a pas pu commencer. */
export type Issue = { readonly etat: "lu"; readonly reponse: Reponse } | { readonly etat: "interrompue" } | { readonly etat: "indisponible" };

export const DELAI_LECTURE_MS = 15_000;
/** Lectures en attente d'un même compte ; au-delà, elles sont à redemander. Une attente ne garde aucun contenu chargé. */
export const ATTENTE_MAX = 20;
const POSTES = 2, REPOS_MS = 60_000, MEMOIRE_MO = 384;

interface Tache { readonly compte: string; readonly charger: () => Promise<ContenuALire | null>; readonly avecCopie: boolean; readonly delai: number; readonly finir: (i: Issue | null) => void }
interface Poste { worker: Worker | null; compte: string | null; repos?: NodeJS.Timeout }
const postes: Poste[] = Array.from({ length: POSTES }, () => ({ worker: null, compte: null }));
/** Une file par compte, servies à tour de rôle (l'ordre de la table est celui des tours). */
const files = new Map<string, Tache[]>();

/** Prochaine lecture : un compte n'occupe jamais tous les postes, il en reste toujours un pour un autre membre. */
function prochaine(): Tache | null {
  for (const [compte, file] of files) {
    if (postes.filter((p) => p.compte === compte).length >= POSTES - 1) continue;
    const t = file.shift()!;
    files.delete(compte);
    if (file.length) files.set(compte, file);
    return t;
  }
  return null;
}

function demarrer(): Worker {
  const source = new URL("./lecture-isolee.worker-dev.mjs", import.meta.url);
  const w = new Worker(existsSync(source) ? source : new URL("./projet-contenus-lecture.worker.js", import.meta.url), {
    execArgv: [], resourceLimits: { maxOldGenerationSizeMb: MEMOIRE_MO }, stdout: true, stderr: true,
  });
  w.stdout.resume();
  w.stderr.resume();
  // Présent pour toute la vie du travailleur : une erreur entre deux lectures ne doit pas arrêter l'API.
  w.on("error", () => undefined);
  w.once("exit", () => {
    for (const p of postes) if (p.worker === w) p.worker = null;
  });
  return w;
}

async function jouer(poste: Poste, t: Tache): Promise<Issue | null> {
  let attente: NodeJS.Timeout | undefined;
  const lent = new Promise<"lent">((r) => { attente = setTimeout(() => r("lent"), DELAI_LECTURE_MS); });
  const contenu = await Promise.race([t.charger(), lent]).finally(() => clearTimeout(attente));
  if (!contenu) return null;
  if (contenu === "lent") return { etat: "indisponible" };
  const worker = (poste.worker ??= demarrer());
  worker.ref();
  const issue = await new Promise<Issue>((resolve) => {
    const finir = (i: Issue) => {
      clearTimeout(minuterie);
      worker.off("message", lu).off("error", erreur).off("exit", sortie);
      resolve(i);
    };
    const lu = (reponse: Reponse) => finir({ etat: "lu", reponse });
    const erreur = (e: NodeJS.ErrnoException) => finir({ etat: e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "interrompue" : "indisponible" });
    const sortie = () => finir({ etat: "indisponible" });
    const minuterie = setTimeout(() => finir({ etat: "interrompue" }), t.delai);
    worker.once("message", lu).once("error", erreur).once("exit", sortie);
    try {
      worker.postMessage({ contenu, avecCopie: t.avecCopie } satisfies Demande);
    } catch {
      // Une valeur qui ne se transmet pas (imbriquée à l'excès) n'est pas un contenu écrit par Fadi.
      finir({ etat: "lu", reponse: { ok: false, motif: "illisible" } });
    }
  });
  if (issue.etat === "lu") worker.unref();
  else {
    poste.worker = null;
    await worker.terminate().catch(() => undefined);
  }
  return issue;
}

function avancer(): void {
  for (const poste of postes) {
    if (poste.compte !== null) continue;
    const t = prochaine();
    if (!t) return;
    poste.compte = t.compte;
    clearTimeout(poste.repos);
    void jouer(poste, t).catch((): Issue => ({ etat: "indisponible" })).then((i) => {
      poste.compte = null;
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

/** Lit un contenu pour un compte, chargé seulement quand son tour vient ; `null` : il n'existe plus. Ne lève jamais. */
export function lireIsole(compte: string, charger: Tache["charger"], avecCopie: boolean, delai = DELAI_LECTURE_MS): Promise<Issue | null> {
  const file = files.get(compte) ?? [];
  if (file.length >= ATTENTE_MAX) return Promise.resolve({ etat: "indisponible" });
  return new Promise((finir) => {
    file.push({ compte, charger, avecCopie, delai, finir });
    files.set(compte, file);
    avancer();
  });
}
