/**
 * Noyau exact (OpenCascade) hors du processus de l'API : un seul processus, démarré au premier calcul, arrêté après un
 * repos. Un calcul à la fois, avec un délai et une mémoire bornés ; ni sa durée, ni sa mémoire, ni sa panne ne touchent
 * les autres demandes. Même noyau, mêmes entrées, mêmes résultats que dans l'API ; il ne reçoit ni secret, ni base.
 */
import type { ChildProcess } from "node:child_process";
import { ErreurExacte, type SolideExact } from "@parcours/geometry-exact";
import { demarrerLecteur, MEMOIRE_LECTURE_MO, memoireDe, surveillerMemoire } from "./lecture-a-part.js";
import { etapesDeballer, type SuiteReponse } from "./listes-a-part.js";
import { avecPlaceDeCalcul } from "./places-calcul.js";
import { parEtapes } from "./rendre-la-main.js";
import { surveillanceStudio, type MemoireProcessus } from "./studio-surveillance.js";

export type DemandeNoyau =
  | { readonly tache: "executer"; readonly entrees: unknown }
  | { readonly tache: "step"; readonly brep: string; readonly pose?: unknown }
  | { readonly tache: "step-pieces"; readonly pieces: unknown; readonly options: OptionsStep };
export interface OptionsStep { horodatage: string; nomFichier: string; description?: readonly string[] }
/** `entree` : opération mal décrite ; `noyau` : opération refusée par OpenCascade ; `limite` : trop de mémoire demandée. */
export type IssueNoyau =
  | { readonly ok: true; readonly resultat: unknown }
  | { readonly ok: false; readonly genre: "entree"; readonly chemin: string; readonly message: string }
  | { readonly ok: false; readonly genre: "noyau"; readonly message: string }
  | { readonly ok: false; readonly genre: "limite" };
/** Une fois chargé, le noyau se dit prêt ; puis chaque réponse, avec le nombre de ses suites, et chaque suite. */
export type EnvoiNoyau =
  | { readonly pret: { readonly avant: MemoireProcessus; readonly apres: MemoireProcessus } }
  | { readonly reponse: unknown; readonly suites: number }
  | { readonly suite: SuiteReponse };

/** Bornes de sûreté choisies par Fadi, pas des mesures. */
export const DELAI_CHARGEMENT_MS = 30_000;
export const DELAI_CALCUL_MS = 15_000;
/**
 * Attente derrière d'autres calculs du noyau, et leur nombre : au-delà, la demande est à refaire. Un enregistrement garde
 * une des dix connexions à la base pendant son attente : quatre au plus attendent, les autres demandes gardent les leurs.
 */
export const ATTENTE_NOYAU_MS = 30_000;
export const FILE_NOYAU_MAX = 4;
const REPOS_MS = 60_000;

/** Le noyau n'a pas pu calculer (absent, arrêté, trop de demandes) : rien n'est dit du solide, la demande est à refaire. */
export class NoyauExactIndisponible extends Error {
  constructor(message = "Le calcul des solides exacts n'est pas disponible pour l'instant : réessayez dans quelques instants.") {
    super(message);
    this.name = "NoyauExactIndisponible";
  }
}
/** Le calcul lui-même dépasse ce que le serveur accorde. Un export le rend tel quel (422, `app.ts`). */
export class CalculTropLourd extends Error {
  constructor() { super(TROP_LOURD); this.name = "CalculTropLourd"; }
}
/** Ce calcul dépasse le délai ou la mémoire accordés : le refaire tel quel n'aboutirait pas. */
export const TROP_LOURD = "ce solide demande trop de calcul au serveur ; simplifiez-le ou faites l'opération en plusieurs fois";

let noyau: Promise<ChildProcess> | null = null;
let actif: ChildProcess | null = null;
let repos: NodeJS.Timeout | undefined;

/** Un noyau au repos n'empêche pas l'API de s'arrêter. */
function retenir(p: ChildProcess, oui: boolean): void {
  if (oui) { p.ref(); p.channel?.ref(); } else { p.unref(); p.channel?.unref(); }
}
/** Arrête le noyau et attend sa fin : sa mémoire est alors libre. */
async function arreter(p: ChildProcess): Promise<void> {
  if (actif === p) { actif = null; noyau = null; }
  if (p.pid === undefined || p.exitCode !== null || p.signalCode !== null) return;
  await new Promise<void>((fini) => { p.once("exit", () => fini()); p.kill("SIGKILL"); });
}

type Fin<T> = { readonly etat: "fait"; readonly valeur: T } | { readonly etat: "limite" } | { readonly etat: "arret" };
/** Écoute le noyau jusqu'à ce que `lire` rende une valeur, qu'une borne soit passée ou qu'il s'arrête. */
function ecouter<T>(p: ChildProcess, delai: number, lire: (m: EnvoiNoyau) => T | undefined, envoi?: DemandeNoyau): Promise<Fin<T>> {
  return new Promise((resolve) => {
    const finir = (f: Fin<T>) => {
      clearTimeout(minuterie);
      cesser();
      p.off("message", recu).off("error", panne).off("exit", sortie);
      resolve(f);
    };
    const recu = (m: unknown) => { const v = lire(m as EnvoiNoyau); if (v !== undefined) finir({ etat: "fait", valeur: v }); };
    const panne = () => finir({ etat: "arret" });
    // À la limite de ses objets, Node s'arrête lui-même par un signal. SIGKILL ou SIGTERM viennent du dehors (système à
    // court de mémoire, redémarrage) : ils ne disent rien du solide.
    const sortie = (_code: number | null, signal: string | null) => finir({ etat: signal === null || signal === "SIGKILL" || signal === "SIGTERM" ? "arret" : "limite" });
    const minuterie = setTimeout(() => finir({ etat: "limite" }), delai);
    // Arrêté parce que tous les lecteurs ensemble occupent trop : ce n'est pas ce solide qui est trop lourd.
    const cesser = surveillerMemoire(p, MEMOIRE_LECTURE_MO.processus, () => finir({ etat: (memoireDe(p.pid!) ?? Infinity) > MEMOIRE_LECTURE_MO.processus ? "limite" : "arret" }));
    p.on("message", recu).once("error", panne).once("exit", sortie);
    if (envoi) try { p.send(envoi, (e) => { if (e) panne(); }); } catch { finir({ etat: "arret" }); }
  });
}

/** Le noyau chargé, démarré s'il ne l'est pas. Chargement mesuré (R.5-03) : durée, mémoire du noyau, échec compté. */
function charge(): Promise<ChildProcess> {
  noyau ??= surveillanceStudio.mesurerChargement("exact", async () => {
    const p = demarrerLecteur({ developpement: new URL("./noyau-exact.worker-dev.mjs", import.meta.url), production: new URL("./noyau-exact.worker.js", import.meta.url), objetsMo: MEMOIRE_LECTURE_MO.objets });
    actif = p;
    p.stdin!.destroy();
    // Présents pour toute la vie du noyau : une erreur entre deux calculs ne doit pas arrêter l'API.
    p.on("error", () => undefined);
    p.once("exit", () => { if (actif === p) { actif = null; noyau = null; } });
    const f = await ecouter(p, DELAI_CHARGEMENT_MS, (m) => ("pret" in m ? m.pret : undefined));
    if (f.etat !== "fait") { await arreter(p); throw new NoyauExactIndisponible(); }
    return { p, ...f.valeur };
  }, (r) => r).then((r) => r.p).catch((e) => { noyau = null; throw e instanceof NoyauExactIndisponible ? e : new NoyauExactIndisponible(); });
  return noyau;
}

async function calculer(d: DemandeNoyau, delai: number): Promise<unknown> {
  const p = await charge();
  retenir(p, true);
  let tete: { readonly reponse: unknown; readonly suites: number } | null = null;
  const suites: SuiteReponse[] = [];
  const f = await ecouter(p, delai, (m) => {
    if ("suite" in m) suites.push(m.suite);
    else if ("reponse" in m) tete = m;
    return tete && suites.length >= tete.suites ? { reponse: tete.reponse, suites } : undefined;
  }, d);
  if (f.etat !== "fait") {
    await arreter(p);
    if (f.etat === "arret") throw new NoyauExactIndisponible();
    throw new CalculTropLourd();
  }
  const issue = await parEtapes(etapesDeballer(f.valeur)) as IssueNoyau;
  if (issue.ok) { retenir(p, false); return issue.resultat; }
  if (issue.genre === "limite") { await arreter(p); throw new CalculTropLourd(); }
  retenir(p, false);
  throw issue.genre === "entree" ? new ErreurExacte(issue.chemin, issue.message) : new Error(issue.message);
}

let occupe = false;
const file: (() => void)[] = [];
/** Un calcul du noyau à la fois, dans l'ordre des demandes. */
async function aSonTour<T>(faire: () => Promise<T>): Promise<T> {
  if (occupe) {
    if (file.length >= FILE_NOYAU_MAX) throw new NoyauExactIndisponible();
    await new Promise<void>((entrer, renoncer) => {
      const tour = () => { clearTimeout(garde); entrer(); };
      const garde = setTimeout(() => { file.splice(file.indexOf(tour), 1); renoncer(new NoyauExactIndisponible()); }, ATTENTE_NOYAU_MS);
      file.push(tour);
    });
  }
  occupe = true;
  clearTimeout(repos);
  try {
    return await faire();
  } finally {
    const suivant = file.shift();
    if (suivant) suivant();
    else {
      occupe = false;
      repos = setTimeout(() => { if (actif) void arreter(actif); }, REPOS_MS);
      repos.unref();
    }
  }
}

/**
 * `enEcriture` : le calcul se fait pendant un enregistrement, le projet est verrouillé. Il n'attend alors aucune place de
 * calcul, mais les autres l'attendent ; un export ou un essai, eux, attendent la leur.
 */
async function demander<T>(d: DemandeNoyau, enEcriture: boolean, delai = DELAI_CALCUL_MS): Promise<T> {
  const faire = async () => ({ resultat: await calculer(d, delai) as T });
  const r = enEcriture ? await aSonTour(() => avecPlaceDeCalcul(faire, { sansAttendre: true })) : await avecPlaceDeCalcul(() => aSonTour(faire));
  if (!r) throw new NoyauExactIndisponible();
  return r.resultat;
}

export interface NoyauExact {
  /** `enEcriture` : vrai par défaut ; faux pour un calcul demandé sans rien enregistrer. */
  executer(entrees: unknown, o?: { readonly delai?: number; readonly enEcriture?: boolean }): Promise<SolideExact>;
  exporterStep(brep: string, pose?: unknown): Promise<string>;
  exporterStepPieces(pieces: unknown, options: OptionsStep): Promise<string>;
}
export const noyauExact: NoyauExact = {
  executer: (entrees, o) => demander({ tache: "executer", entrees }, o?.enEcriture ?? true, o?.delai),
  exporterStep: (brep, pose) => demander({ tache: "step", brep, pose }, false),
  exporterStepPieces: (pieces, options) => demander({ tache: "step-pieces", pieces, options }, false),
};
