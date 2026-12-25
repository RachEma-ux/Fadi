/**
 * Calculs demandés par un agent (A15 : emprises Studio, aperçu d'une proposition), hors du processus de l'API : chacun
 * se fait dans un programme à part (`lecture-a-part.ts`), arrêté au bout de `DELAI_CALCUL_AGENT_MS`. Un compte n'en a
 * jamais deux en cours : les suivants attendent leur tour, en nombre borné. Rien n'est écrit, rien n'est gardé.
 */
import type { applyStudioCommands } from "@parcours/atelier-model";
import type { StudioEmprisesAgent } from "@parcours/atelier-model/studio-agents";
import { executerAPart } from "./lecture-a-part.js";

type DocumentStudio = Parameters<typeof applyStudioCommands>[0];
export type DemandeCalcul =
  | { readonly genre: "emprises-studio"; readonly document: DocumentStudio; readonly objets?: string[] | undefined }
  | { readonly genre: "apercu-studio"; readonly document: DocumentStudio; readonly commandes: Parameters<typeof applyStudioCommands>[1] }
  | { readonly genre: "apercu-planche"; readonly modele: unknown; readonly version: number; readonly demande: unknown };

/** `dessin` absent : rien à dessiner. Les listes citent les premiers éléments, `nombres` les compte tous. */
export interface ImageCalculee {
  readonly dessin: { readonly png: string; readonly metresParPixel: number } | null;
  readonly crees: readonly string[];
  readonly modifies: readonly string[];
  readonly supprimes: readonly string[];
  readonly nonDessines: readonly (string | { readonly id: string; readonly motif: string })[];
  readonly nombres: { readonly crees: number; readonly modifies: number; readonly supprimes: number; readonly nonDessines: number };
}
export type ReponseCalcul =
  | { readonly etat: "emprises"; readonly emprises: StudioEmprisesAgent }
  | { readonly etat: "image"; readonly image: ImageCalculee; readonly empreinte?: string }
  | { readonly etat: "non_evalue"; readonly motif: string }
  | { readonly etat: "commandes_refusees"; readonly code: string; readonly path: string; readonly message: string };
/** `trop_lourd` : arrêté au délai ou à la limite de mémoire ; `occupe` : trop de calculs attendent déjà ; `indisponible` : le calcul n'a pas pu se faire. */
export type IssueCalcul = ReponseCalcul | { readonly etat: "trop_lourd" | "occupe" | "indisponible" };

export const DELAI_CALCUL_AGENT_MS = 8_000;
export const CALCULS_SIMULTANES = 2;
/** Calculs en attente d'un même compte, puis de tous ; au-delà, la demande est à refaire. */
export const ATTENTE_COMPTE_MAX = 10, ATTENTE_MAX = 40;
const MEMOIRE_MO = { objets: 384, processus: 640 } as const;

/** Une file par compte, servies à tour de rôle (l'ordre de la table est celui des tours). */
const files = new Map<string, (() => Promise<void>)[]>();
const enCours = new Set<string>();

function avancer(): void {
  for (const [compte, file] of files) {
    if (enCours.size >= CALCULS_SIMULTANES) return;
    if (enCours.has(compte)) continue;
    const calcul = file.shift()!;
    files.delete(compte);
    if (file.length) files.set(compte, file);
    enCours.add(compte);
    void calcul().finally(() => {
      enCours.delete(compte);
      avancer();
    });
  }
}

/** Calcule pour l'agent d'un compte, quand son tour vient. Ne lève jamais. */
export function calculerPourAgent(compte: string, demande: DemandeCalcul, delai = DELAI_CALCUL_AGENT_MS): Promise<IssueCalcul> {
  const file = files.get(compte) ?? [];
  if (file.length >= ATTENTE_COMPTE_MAX || [...files.values()].reduce((n, f) => n + f.length, 0) >= ATTENTE_MAX) return Promise.resolve({ etat: "occupe" });
  return new Promise((rendre) => {
    file.push(async () => {
      const issue = await executerAPart<ReponseCalcul>({
        developpement: new URL("./calcul-agent.worker-dev.mjs", import.meta.url),
        production: new URL("./calcul-agent.worker.js", import.meta.url),
        octets: Buffer.from(JSON.stringify(demande)),
        delai,
        memoireMo: MEMOIRE_MO,
      });
      rendre(issue.etat === "lue" ? issue.reponse : { etat: issue.etat === "interrompue" ? "trop_lourd" : "indisponible" });
    });
    files.set(compte, file);
    avancer();
  });
}
