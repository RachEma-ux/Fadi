/**
 * GDE-L11 (relecture E-27 de e0905982, P2) : triangulations des calques L02, calculées hors de toute transaction,
 * regroupées par clé et gardées (cache) ; module pur, sans base.
 */
import { BUDGET_GDE } from "./intersection-gde.js";
import { triangulerIsole } from "./triangulation-isolee.js";
import type { Surface } from "./triangulation-wkb.js";

export type CauseRefus = "sommets" | "decoupage" | "delai" | "memoire" | "indisponible";
export type Triangulation = { readonly surfaces: Surface[]; readonly triangles: number };
/** Issue d'un calcul de calque : triangulation, ou cause du refus. */
export type IssueCalque = Triangulation | CauseRefus;
/** Calcul demandé hors transaction : clé (résultat L02 et calque) et WKB du calque. */
export type BesoinTriangulation = { readonly cle: string; readonly wkb: readonly string[] };

/**
 * Relecture E-27 de e0905982 (P2) : la lecture ne calcule jamais dans sa transaction. Si une triangulation manque,
 * elle lève `CalculTriangulationRequis` avec tout ce qu'il faut calculer ; `transactionDiagramme` ferme la transaction,
 * calcule (`calculerTriangulations`), puis rejoue la lecture avec les issues (même schéma que le COG).
 */
export class CalculTriangulationRequis extends Error {
  constructor(readonly besoins: readonly BesoinTriangulation[]) { super("triangulation requise"); }
}

/** Plafond de triangles d'un calque calculé (budget GDE) ; le reste du budget de la lecture s'applique à l'usage. */
const TRIANGLES_MAX = Math.floor(BUDGET_GDE.sommets / 3);

/**
 * Issues gardées pour un même résultat L02 (référence canonique, empreinte comprise) et un même calque : les WKB d'un
 * résultat figé ne changent pas. Un refus du calcul lui-même (découpage, délai, mémoire, sommets) est gardé aussi :
 * il ne se répète pas à volonté. « indisponible » (rien n'a été calculé) ne l'est pas. Retrait de la plus ancienne
 * insertion à partir de 16 entrées.
 */
export const cacheTriangulations = new Map<string, IssueCalque>();
const CACHE_MAX = 16;
/** Demandes identiques en cours : regroupées sur un seul calcul. */
const enCours = new Map<string, Promise<IssueCalque>>();

function garder(cle: string, issue: IssueCalque) {
  if (issue === "indisponible") return;
  if (cacheTriangulations.size >= CACHE_MAX) cacheTriangulations.delete(cacheTriangulations.keys().next().value!);
  cacheTriangulations.set(cle, issue);
}

/** Calcule, hors de toute transaction, les triangulations demandées ; regroupe les demandes de même clé. */
export async function calculerTriangulations(besoins: readonly BesoinTriangulation[]): Promise<Map<string, IssueCalque>> {
  const issues = new Map<string, IssueCalque>();
  await Promise.all(besoins.map(async ({ cle, wkb }) => {
    const garde = cacheTriangulations.get(cle);
    if (garde) { issues.set(cle, garde); return; }
    let calcul = enCours.get(cle);
    if (!calcul) {
      calcul = triangulerIsole({ wkb, limiteTriangles: TRIANGLES_MAX }).then((i): IssueCalque => {
        const issue: IssueCalque = i.ok ? { surfaces: i.surfaces, triangles: i.triangles }
          : i.cause === "triangulation" ? "decoupage" : i.cause === "limite" ? "sommets" : i.cause;
        garder(cle, issue);
        return issue;
      }).finally(() => enCours.delete(cle));
      enCours.set(cle, calcul);
    }
    issues.set(cle, await calcul);
  }));
  return issues;
}

