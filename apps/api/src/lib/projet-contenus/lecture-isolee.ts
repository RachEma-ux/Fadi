/**
 * Lecture d'un contenu montré, hors du processus de l'API : contrôle et copie sans position se font dans un lecteur
 * (`lecture-a-part.ts`) qu'on arrête au bout de `DELAI_LECTURE_MS`. Quel que soit le format, et même pour un défaut encore inconnu de ses
 * lecteurs, un contenu ne peut ni bloquer l'API, ni l'épuiser, ni empêcher de lire les autres : il est refusé.
 */
import type { ChildProcess } from "node:child_process";
import type { CopieRefusee, LieuConnu, PresentationLue } from "@parcours/sandbox-planche-model";
import { demarrerLecteur, MEMOIRE_LECTURE_MO, surveillerMemoire } from "../lecture-a-part.js";
import { avecPlaceDeCalcul } from "../places-calcul.js";

/** `modele` : le texte JSON tel que rangé, relu dans le lecteur seulement. */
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
const POSTES = 2, REPOS_MS = 60_000;

interface Tache { readonly compte: string; readonly charger: () => Promise<ContenuALire | null>; readonly avecCopie: boolean; readonly delai: number; readonly finir: (i: Issue | null) => void }
interface Poste { lecteur: ChildProcess | null; compte: string | null; repos?: NodeJS.Timeout }
const postes: Poste[] = Array.from({ length: POSTES }, () => ({ lecteur: null, compte: null }));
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

function demarrer(): ChildProcess {
  const l = demarrerLecteur({ developpement: new URL("./lecture-isolee.worker-dev.mjs", import.meta.url), production: new URL("./projet-contenus-lecture.worker.js", import.meta.url), objetsMo: MEMOIRE_LECTURE_MO.objets });
  l.stdin!.destroy();
  // Présent pour toute la vie du lecteur : une erreur entre deux lectures ne doit pas arrêter l'API.
  l.on("error", () => undefined);
  l.once("exit", () => {
    for (const p of postes) if (p.lecteur === l) p.lecteur = null;
  });
  return l;
}
/** Un lecteur au repos n'empêche pas l'API de s'arrêter. */
function retenir(l: ChildProcess, oui: boolean): void {
  if (oui) { l.ref(); l.channel?.ref(); } else { l.unref(); l.channel?.unref(); }
}
/** Arrête un lecteur et attend sa fin : sa mémoire est alors libre. */
const arreter = (l: ChildProcess) => new Promise<void>((fini) => {
  if (l.pid === undefined || l.exitCode !== null || l.signalCode !== null) return fini();
  l.once("exit", () => fini());
  l.kill("SIGKILL");
});

async function jouer(poste: Poste, t: Tache): Promise<Issue | null> {
  let attente: NodeJS.Timeout | undefined;
  const lent = new Promise<"lent">((r) => { attente = setTimeout(() => r("lent"), DELAI_LECTURE_MS); });
  const contenu = await Promise.race([t.charger(), lent]).finally(() => clearTimeout(attente));
  if (!contenu) return null;
  if (contenu === "lent") return { etat: "indisponible" };
  const lecteur = (poste.lecteur ??= demarrer());
  retenir(lecteur, true);
  const issue = await new Promise<Issue>((resolve) => {
    const finir = (i: Issue) => {
      clearTimeout(minuterie);
      cesser();
      lecteur.off("message", lu).off("error", erreur).off("exit", sortie);
      resolve(i);
    };
    const lu = (reponse: unknown) => finir({ etat: "lu", reponse: reponse as Reponse });
    const erreur = () => finir({ etat: "indisponible" });
    // À la limite de ses objets, Node s'arrête par un signal ; le système peut aussi arrêter un processus trop lourd.
    const sortie = (_code: number | null, signal: string | null) => finir({ etat: signal === null ? "indisponible" : "interrompue" });
    const cesser = surveillerMemoire(lecteur, MEMOIRE_LECTURE_MO.processus, () => finir({ etat: "interrompue" }));
    const minuterie = setTimeout(() => finir({ etat: "interrompue" }), t.delai);
    lecteur.once("message", lu).once("error", erreur).once("exit", sortie);
    try {
      lecteur.send({ contenu, avecCopie: t.avecCopie } satisfies Demande, () => undefined);
    } catch {
      // Une valeur qui ne se transmet pas (imbriquée à l'excès) n'est pas un contenu écrit par Fadi.
      finir({ etat: "lu", reponse: { ok: false, motif: "illisible" } });
    }
  });
  if (issue.etat === "lu") retenir(lecteur, false);
  else {
    poste.lecteur = null;
    await arreter(lecteur);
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
    // Le contenu n'est chargé qu'une fois la place de calcul obtenue : une attente ne garde rien en mémoire.
    void avecPlaceDeCalcul(async () => ({ issue: await jouer(poste, t) })).then((r): Issue | null => (r ? r.issue : { etat: "indisponible" })).catch((): Issue => ({ etat: "indisponible" })).then((i) => {
      poste.compte = null;
      poste.repos = setTimeout(() => {
        if (poste.lecteur) void arreter(poste.lecteur);
        poste.lecteur = null;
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
