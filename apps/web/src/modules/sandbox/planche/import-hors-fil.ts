/**
 * Import hors du fil principal (cas 4, étape 7a, D10-F14-027) : client du travailleur `import-planche.worker.ts`.
 * `lancerImport` rend la progression par rappel, une issue et `annuler` (le travailleur est arrêté : le dessin n'a pas
 * bougé). La borne de l'appareil vient d'un débit mesuré (étalonnage, puis chaque import réel), gardé dans ce navigateur ;
 * elle n'est jamais une valeur fixe du code.
 *
 * Compute Engine, lot B8.3 : le cycle du travailleur (création, annulation, panne, validation des réponses EX-063) est
 * celui de l'hôte commun `lib/calcul/hote-worker.ts`, comme pour la réduction (B3). Un hôte par import, arrêté à
 * l'issue : comme avant, chaque import a son propre travailleur, rendu à la fin. Avec un Worker, jamais de repli sur le
 * fil principal : une panne est dite. Sans Worker module (navigateur qui ne sait pas en lancer, détecté au départ par
 * `workerModuleDisponible`, comme B8.2c-R), les mêmes traitements tournent directement, dès la première demande.
 */
import { recevoirPositionsReference, triangleAvecAire } from "@parcours/sandbox-planche-model";
import type { AxeHaut, BilanAllegement, ContenuImporte, FormatFabricant, FormatImport, LectureScene, OptionsAllegement, SceneConstruite } from "@parcours/sandbox-planche-model";
import { ErreurHote, HoteWorker, type Progression } from "../../../lib/calcul/hote-worker";
import { executerDirectement } from "../../../lib/calcul/protocole-worker";
import { workerModuleDisponible } from "../../../lib/calcul/worker-module";
import { t } from "../messages";
import {
  ETAPE_LU, motifReponseImport, NATURE_ETALONNER, NATURE_IMPORTER, NATURE_LIRE_FBX, NATURE_LIRE_REFERENCE_FICHIER, NATURE_REFERENCE, NATURE_SCENE,
  TRAITEMENTS_IMPORT, type DemandeLireReferenceFichier, type ReponseEtalon, type ReponseImporter, type ReponseLireFbx,
  type ReponseLireReferenceFichier, type ReponseReference, type ReponseScene,
} from "./import-traitements";

/** Durée de travail visée pour l'import le plus gros accepté, en secondes. */
export const BUDGET_IMPORT_S = 20;
const CLE_DEBIT = "fadi.sandbox.planche.import.debit";
/**
 * Un import n'a pas de délai : sa borne est en triangles (débit × budget), pas en temps, comme avant B8.3. L'hôte commun
 * exige un délai : c'est le plus grand que `setTimeout` accepte (≈ 24 jours), et seul « Annuler » arrête l'import.
 */
const SANS_DELAI_MS = 2_147_483_647;

/** Environnement du calcul (injecté par les essais) : fabrique du Worker et Worker module disponible. */
export interface EnvironnementImport {
  readonly creer?: () => Worker;
  readonly workerDisponible?: () => boolean;
}

const creerTravailleur = (): Worker => new Worker(new URL("./import-planche.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-import" });

/**
 * Hôte d'un import (un seul travailleur, arrêté à l'issue). `motif` garde le dernier refus de validation, pour dire
 * pourquoi une réponse a été écartée. `null` : le Worker existe mais n'a pas pu être construit.
 */
export function hoteImport(env: EnvironnementImport): { readonly hote: HoteWorker; readonly refus: () => string | null } | null {
  const sansWorker = !(env.workerDisponible ?? workerModuleDisponible)();
  let travailleur: Worker | undefined;
  if (!sansWorker) {
    try { travailleur = (env.creer ?? creerTravailleur)(); } catch { return null; }
  }
  const w = travailleur;
  let refus: string | null = null;
  // Le Worker construit au départ sert à la première création ; si l'hôte en recrée un (après une panne non comptée,
  // ou une annulation qui laisse d'autres demandes), c'est un Worker neuf, jamais celui déjà arrêté (relecture B8.3).
  let premier = w;
  const hote = new HoteWorker({
    creer: () => {
      if (!w) throw new Error("Worker absent");
      if (premier) { const x = premier; premier = undefined; return x; }
      return (env.creer ?? creerTravailleur)();
    },
    delaiMs: SANS_DELAI_MS,
    echecsMax: 1,
    valider: (nature, valeur) => (refus = motifReponseImport(nature, valeur)),
    workerDisponible: () => w !== undefined,
    ...(w ? {} : { direct: executerDirectement(TRAITEMENTS_IMPORT) }),
  });
  return { hote, refus: () => refus };
}

/** Message d'une erreur de l'hôte (annulation exceptée), traduit comme avant B8.3. */
function messageHote(e: unknown, refus: string | null): string {
  if (!(e instanceof ErreurHote)) return e instanceof Error ? e.message : String(e);
  switch (e.code) {
    case "invalide": return t(refus === "inattendu" ? "planche.import.travailleur.inattendu" : refus === "debit" ? "planche.import.travailleur.debit" : "planche.import.travailleur.incomplet");
    case "illisible": return t("planche.import.travailleur.illisible");
    case "indisponible": return t("planche.import.travailleur.indisponible");
    case "calcul": return e.message;
    default: return t("planche.import.travailleur.panne");
  }
}

export interface Debit {
  readonly trianglesParSeconde: number;
  /** Date de la mesure (ISO). */
  readonly mesure: string;
}

export function lireDebit(): Debit | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_DEBIT) ?? "null") as Partial<Debit> | null;
    return v && typeof v.trianglesParSeconde === "number" && Number.isFinite(v.trianglesParSeconde) && v.trianglesParSeconde > 0 && typeof v.mesure === "string" ? { trianglesParSeconde: v.trianglesParSeconde, mesure: v.mesure } : null;
  } catch {
    return null;
  }
}

function ecrireDebit(trianglesParSeconde: number): void {
  try {
    localStorage.setItem(CLE_DEBIT, JSON.stringify({ trianglesParSeconde: Math.round(trianglesParSeconde), mesure: new Date().toISOString() }));
  } catch {
    /* stockage indisponible : la mesure sera refaite */
  }
}

/** Borne en triangles pour un débit : budget × débit, arrondie au millier inférieur. */
export const borneImport = (trianglesParSeconde: number): number => Math.max(1000, Math.floor((trianglesParSeconde * BUDGET_IMPORT_S) / 1000) * 1000);

/** Mesure de la construction d'un import, rendue avec son issue ; la pose l'achève par `noterPose` (B8.3d). */
export interface MesureImport {
  readonly triangles: number;
  readonly ms: number;
}

export type IssueImport =
  | { readonly genre: "fini"; readonly contenus: readonly ContenuImporte[]; readonly ignores: number; readonly jonctions: number | null; readonly echelle: number; readonly triangles: number; readonly mesure?: MesureImport }
  | { readonly genre: "fini-scene"; readonly scene: SceneConstruite; readonly echelle: number; readonly triangles: number; readonly bilan?: BilanAllegement; readonly mesure?: MesureImport }
  | { readonly genre: "fini-reference"; readonly positions: Float32Array; readonly triangles: number; readonly objets: number; readonly ignores: number }
  | { readonly genre: "trop-gros"; readonly triangles: number; readonly borne: number }
  | { readonly genre: "erreur"; readonly message: string }
  | { readonly genre: "annule" };

export interface EtatImport {
  readonly phase: "etalonnage" | "lecture" | "insertion";
  readonly fait: number;
  readonly total: number;
  readonly borne: number | null;
  readonly debit: Debit | null;
}

export interface ImportEnCours {
  readonly issue: Promise<IssueImport>;
  readonly annuler: () => void;
}

/**
 * Lance un import ; la construction est mesurée et rendue avec l'issue (`mesure`), la pose (fil principal) est mesurée
 * par l'appelant et rapportée par `noterPose(issue.mesure, ms)` pour affiner le débit. Aucune mesure n'est gardée au
 * niveau du module : deux imports simultanés ne se l'écrasent pas (B8.3d).
 */
export function lancerImport(
  demande: { readonly format: FormatImport; readonly donnees: string | Uint8Array; readonly echelle: number | null; readonly nom: string }
    | { readonly genre: "scene"; readonly format: FormatFabricant; readonly donnees: Uint8Array; readonly lecture?: LectureScene; readonly echelle: number; readonly axe: AxeHaut; readonly alleger?: OptionsAllegement }
    | { readonly genre: "reference"; readonly lecture: LectureScene },
  suivre: (e: EtatImport) => void,
  env: EnvironnementImport = {},
): ImportEnCours {
  const h = hoteImport(env);
  if (!h) return { issue: Promise.resolve({ genre: "erreur", message: t("planche.import.travailleur.indisponible") }), annuler: () => {} };
  const { hote, refus } = h;
  const arret = new AbortController();
  let debit = lireDebit();
  let borne = debit ? borneImport(debit.trianglesParSeconde) : null;
  let total = 0;
  const surProgression = (p: Progression): void => {
    if (p.etape === ETAPE_LU) {
      total = p.total ?? 0;
      suivre({ phase: "insertion", fait: 0, total, borne, debit });
    } else suivre({ phase: "insertion", fait: p.fait ?? 0, total: p.total ?? 0, borne, debit });
  };
  const derouler = async (): Promise<IssueImport> => {
    if (borne === null) {
      suivre({ phase: "etalonnage", fait: 0, total: 0, borne, debit });
      const m = await hote.demander<ReponseEtalon | Extract<ReponseImporter, { genre: "erreur" }>>(NATURE_ETALONNER, {}, { signal: arret.signal });
      if (m.genre === "erreur") return { genre: "erreur", message: m.message };
      ecrireDebit(m.trianglesParSeconde);
      debit = lireDebit() ?? { trianglesParSeconde: m.trianglesParSeconde, mesure: new Date().toISOString() };
      borne = borneImport(m.trianglesParSeconde);
    }
    suivre({ phase: "lecture", fait: 0, total: 0, borne, debit });
    // Le fichier lu n'est jamais modifié : pas de copie de plus.
    const o = { signal: arret.signal, surProgression, chargeImmuable: true };
    if (!("genre" in demande)) {
      const m = await hote.demander<ReponseImporter>(NATURE_IMPORTER, { ...demande, borne }, o);
      if (m.genre !== "fini") return m.genre === "erreur" ? { genre: "erreur", message: m.message } : { genre: "trop-gros", triangles: m.triangles, borne: m.borne };
      // Débit réel de la construction (la pose en ajoute autant environ : compté par `noterPose`).
      const mesure = mesureDe(total, m.ms);
      return { genre: "fini", contenus: m.contenus, ignores: m.ignores, jonctions: m.jonctions, echelle: m.echelle, triangles: total, ...(mesure ? { mesure } : {}) };
    }
    if (demande.genre === "scene") {
      const { genre: _g, ...scene } = demande;
      const m = await hote.demander<ReponseScene>(NATURE_SCENE, { ...scene, borne }, o);
      if (m.genre !== "fini-scene") return m.genre === "erreur" ? { genre: "erreur", message: m.message } : { genre: "trop-gros", triangles: m.triangles, borne: m.borne };
      const mesure = mesureDe(total, m.ms);
      return { genre: "fini-scene", scene: m.scene, echelle: m.echelle, triangles: total, ...(m.bilan ? { bilan: m.bilan } : {}), ...(mesure ? { mesure } : {}) };
    }
    const m = await hote.demander<ReponseReference>(NATURE_REFERENCE, { lecture: demande.lecture, borne }, o);
    if (m.genre !== "fini-reference") return m.genre === "erreur" ? { genre: "erreur", message: m.message } : { genre: "trop-gros", triangles: m.triangles, borne: m.borne };
    const positions = recevoirPositionsReference(m);
    if (!positions || !Number.isSafeInteger(m.ignores) || m.ignores < 0) return { genre: "erreur", message: "Référence reçue incohérente" };
    if (!Number.isSafeInteger(m.objets) || m.objets <= 0) return { genre: "erreur", message: "Nombre d’objets de référence invalide" };
    // Le compactage peut éliminer toutes les faces d’un objet. Vérifier les faces restantes
    // avec le même critère que l’émetteur, sans imposer un triangle par objet.
    for (let i = 0; i < positions.length; i += 9) {
      if (!triangleAvecAire(positions, i) || (m.source && !triangleAvecAire(m.source, i))) {
        return { genre: "erreur", message: "La référence contient une face sans aire" };
      }
    }
    return { genre: "fini-reference", positions, triangles: m.triangles, objets: m.objets, ignores: m.ignores };
  };
  const issue = derouler()
    .catch((e: unknown): IssueImport => (e instanceof ErreurHote && e.code === "annulee" ? { genre: "annule" } : { genre: "erreur", message: messageHote(e, refus()) }))
    .finally(() => hote.arreter());
  return { issue, annuler: () => arret.abort() };
}

/** Prépare la représentation du STEP, en mètres et Z haut, sans ajouter d'objets au dessin. */
export function preparerReferenceFabricant(lecture: LectureScene, suivre: (e: EtatImport) => void): ImportEnCours {
  return lancerImport({ genre: "reference", lecture }, suivre);
}

export type IssueLectureReferenceFichier =
  | { readonly genre: "fichier-reference-lu"; readonly positions: Float32Array; readonly triangles: number; readonly echelleFichier: number | null }
  | { readonly genre: "erreur"; readonly code: "travailleur-indisponible" | "unite" | "unite-contradictoire" | "lecture" }
  | { readonly genre: "annule" };

/** La lecture de référence exige un Worker. Un tampon d'archive lui est cédé, le Blob d'origine reste archivable. */
export async function lireReferenceHorsFil(
  demande: DemandeLireReferenceFichier,
  signal: AbortSignal,
  env: EnvironnementImport = {},
): Promise<IssueLectureReferenceFichier> {
  if (signal.aborted) return { genre: "annule" };
  if (!(env.workerDisponible ?? workerModuleDisponible)()) return { genre: "erreur", code: "travailleur-indisponible" };
  const h = hoteImport({ ...env, workerDisponible: () => true });
  if (!h) return { genre: "erreur", code: "travailleur-indisponible" };
  try {
    const transfert = demande.donnees instanceof ArrayBuffer ? [demande.donnees] : [];
    const r = await h.hote.demander<ReponseLireReferenceFichier>(NATURE_LIRE_REFERENCE_FICHIER, demande, { signal, transfert });
    if (signal.aborted) return { genre: "annule" };
    if (r.genre === "erreur") return { genre: "erreur", code: r.code === "unite" || r.code === "unite-contradictoire" ? r.code : "lecture" };
    const positions = recevoirPositionsReference(r);
    if (!positions) return { genre: "erreur", code: "lecture" };
    return { genre: r.genre, positions, triangles: r.triangles, echelleFichier: r.echelleFichier };
  } catch (e) {
    if (signal.aborted || (e instanceof ErreurHote && e.code === "annulee")) return { genre: "annule" };
    return { genre: "erreur", code: e instanceof ErreurHote && e.code === "indisponible" ? "travailleur-indisponible" : "lecture" };
  } finally {
    h.hote.arreter();
  }
}

/** Mesure retenue pour affiner le débit : au moins mille triangles et une durée positive. */
const mesureDe = (triangles: number, ms: number): MesureImport | null => (triangles >= 1000 && ms > 0 ? { triangles, ms } : null);

/** Affine le débit avec la mesure de l'import posé (construction + pose) ; sans mesure, rien n'est écrit. */
export function noterPose(mesure: MesureImport | undefined, msPose: number): void {
  if (!mesure) return;
  ecrireDebit((mesure.triangles / (mesure.ms + msPose)) * 1000);
}

export type IssueLectureFbx =
  | { readonly genre:"fbx-lu"; readonly lecture:LectureScene }
  | { readonly genre:"erreur"; readonly code:string }
  | { readonly genre:"annule" };

/** Lecture de la fiche avant confirmation : même travailleur, aucun effet sur le dessin et aucun stockage. */
export function lireFbxHorsFil(donnees: Uint8Array, env: EnvironnementImport = {}): { readonly issue: Promise<IssueLectureFbx>; readonly annuler: () => void } {
  const h = hoteImport(env);
  if (!h) return { issue: Promise.resolve({ genre: "erreur", code: "illisible" }), annuler: () => {} };
  const arret = new AbortController();
  // Au-delà du budget d'un import, la fiche est jugée trop grande (contrat d'avant B8.3) ; ce n'est pas une panne.
  const issue = h.hote.demander<ReponseLireFbx>(NATURE_LIRE_FBX, { donnees }, { signal: arret.signal, delaiMs: BUDGET_IMPORT_S * 1000, compterEchec: false, chargeImmuable: true })
    .then((m): IssueLectureFbx => (m.genre === "fbx-lu" ? m : { genre: "erreur", code: m.code }))
    .catch((e: unknown): IssueLectureFbx => e instanceof ErreurHote && e.code === "annulee" ? { genre: "annule" }
      : { genre: "erreur", code: e instanceof ErreurHote && e.code === "delai" ? "trop-grand" : "illisible" })
    .finally(() => h.hote.arreter());
  return { issue, annuler: () => arret.abort() };
}
