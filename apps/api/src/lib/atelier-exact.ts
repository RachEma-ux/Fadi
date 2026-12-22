/**
 * Noyau exact côté serveur (P2-1, D-177) : le même `@parcours/geometry-exact` (occt-wasm, binaire LGPL chargé à la
 * demande dans le processus Node) recalcule chaque opération annoncée par le navigateur. Une commande
 * `solideExact.creer` arrive avec `operation.entrees` (l'opération) et, facultativement, l'empreinte du brep obtenu
 * en aperçu : le serveur calcule, refuse (409, motif `exact`) si l'empreinte annoncée diffère de la sienne, et écrit
 * **ses** résultats (brep, maillage, volume, aire, faces) dans les paramètres — le serveur est l'autorité (R9).
 * Jamais chargé à l'ouverture : seulement quand une telle commande arrive.
 */
import { ErreurExacte, MoteurExact, type OperationExacte, type SolideExact } from "@parcours/geometry-exact";
import type { Commande } from "@parcours/atelier-model";
import { lireAPart } from "./atelier-lectures.js";
import { surveillanceStudio } from "./studio-surveillance.js";

let moteur: Promise<MoteurExact> | null = null;
export function moteurExact(): Promise<MoteurExact> {
  // Chargement mesuré (R.5-03) : durée, mémoire du processus avant / après, échec compté.
  moteur ??= surveillanceStudio.mesurerChargement("exact", () => MoteurExact.charger()).catch((e) => { moteur = null; throw e; });
  return moteur;
}

export const TYPE_CREER_EXACT = "solideExact.creer";

/** Solides déjà calculés par le serveur pour un import STEP, repérés par l'opération elle-même (jamais par son contenu). */
const calcules = new WeakMap<object, SolideExact>();
export function retenirSolideCalcule(entrees: object, solide: SolideExact): void { calcules.set(entrees, solide); }

/** Lit à part, une fois par fichier, les imports STEP reçus dans une commande. */
async function calculerImportsStep(operations: readonly unknown[]): Promise<{ readonly statut: number; readonly message: string } | null> {
  const parFichier = new Map<string, { solide?: unknown }[]>();
  for (const e of operations) {
    const o = e as { type?: unknown; step?: unknown; solide?: unknown } | null;
    if (!o || typeof o !== "object" || o.type !== "import-step" || typeof o.step !== "string" || calcules.has(o)) continue;
    parFichier.set(o.step, [...(parFichier.get(o.step) ?? []), o]);
  }
  for (const [step, demandes] of parFichier) {
    const r = await lireAPart<"step">({ genre: "step", octets: new TextEncoder().encode(step) });
    if (r.statut !== 200) return r;
    for (const o of demandes) {
      const n = r.lecture.length, rang = o.solide ?? (n === 1 ? 0 : null);
      if (rang === null) return { statut: 400, message: `${n} solides dans le fichier : importez-les un par un (champ « solide »)` };
      const s = typeof rang === "number" ? r.lecture[rang] : undefined;
      if (!s) return { statut: 400, message: `rang ${String(rang)} hors du fichier (${n} solide(s))` };
      calcules.set(o, s);
    }
  }
  return null;
}

export interface RefusExact { status: 400 | 409 | 413 | 503; reponse: Record<string, unknown> }

type Brut = Record<string, unknown>;

/** Opération d'une commande `solideExact.creer` (dans `params.operation.entrees`), ou null si absente. */
function entreesDe(c: Commande): unknown {
  const p = (c.params ?? {}) as Brut;
  const params = (p["params"] as Brut | undefined) ?? p;
  const op = params["operation"] as Brut | undefined;
  return op?.["entrees"] ?? null;
}

/**
 * Recalcule les commandes `solideExact.creer` d'un lot et remplace leurs résultats par ceux du serveur. Retourne un
 * refus à renvoyer tel quel, ou null quand tout est cohérent. Les commandes sans `operation.entrees` sont refusées :
 * un brep ne s'écrit jamais sans être recalculé ici.
 */
export async function revaliderSolidesExacts(commandes: Commande[]): Promise<RefusExact | null> {
  const cibles = commandes.map((c, i) => [c, i] as const).filter(([c]) => c.type === TYPE_CREER_EXACT);
  if (!cibles.length) return null;
  const illisible = await calculerImportsStep(cibles.map(([c]) => entreesDe(c)));
  if (illisible) return { status: illisible.statut as RefusExact["status"], reponse: { erreur: "invalide", message: illisible.message, details: [{ chemin: "commands", message: illisible.message }] } };
  const importe = (e: unknown) => typeof e === "object" && e !== null && calcules.has(e);
  const M = cibles.every(([c]) => importe(entreesDe(c))) ? null : await moteurExact();
  for (const [c, i] of cibles) {
    const entrees = entreesDe(c);
    if (!entrees) return { status: 400, reponse: { erreur: "invalide", details: [{ chemin: `commands[${i}].params.operation.entrees`, message: "opération exacte absente : le serveur recalcule toute géométrie exacte" }] } };
    let r: SolideExact;
    try {
      r = calcules.get(entrees) ?? surveillanceStudio.mesurer("exact", TYPE_CREER_EXACT, () => M!.executer(entrees as OperationExacte));
    } catch (err) {
      if (err instanceof ErreurExacte) return { status: 400, reponse: { erreur: "invalide", details: [{ chemin: `commands[${i}].params.operation.entrees.${err.chemin}`, message: err.message }] } };
      return { status: 400, reponse: { erreur: "invalide", details: [{ chemin: `commands[${i}].params.operation.entrees`, message: `noyau exact : ${err instanceof Error ? err.message : String(err)}` }] } };
    }
    const p = (c.params ?? {}) as Brut;
    const params = ((p["params"] as Brut | undefined) ?? p) as Brut;
    const annoncee = params["empreinteBrep"];
    if (typeof annoncee === "string" && annoncee !== r.empreinte) {
      return { status: 409, reponse: { erreur: "conflit", motif: "exact", conflits: [{ chemin: `commands[${i}].params.empreinteBrep`, motif: `l'aperçu du navigateur (${annoncee}) ne reproduit pas le calcul du serveur (${r.empreinte}) : reprenez l'opération` }] } };
    }
    const op = (params["operation"] as Brut | undefined) ?? {};
    const { entrees: _e, ...operation } = op;
    // Perçage (P2-7) : les entrées sont retirées (le brep y figure), mais le trou d'une opération « trou » est conservé
    // tel que le noyau l'a validé, pour le tableau des perçages.
    const e = entrees as { type?: string; centre?: unknown; direction?: unknown; diametre?: unknown; profondeur?: unknown };
    const percage = e.type === "trou" ? { centre: e.centre, direction: e.direction, diametre: e.diametre, profondeur: e.profondeur ?? null } : undefined;
    Object.assign(params, { brep: r.brep, maillage: r.maillage, volume: r.volume, aire: r.aire, faces: r.faces, moteur: r.moteur, versionMoteur: r.versionMoteur, empreinteBrep: r.empreinte, operation: { ...operation, type: e.type ?? operation["type"] ?? "inconnue", ...(percage ? { percage } : {}) } });
  }
  return null;
}
