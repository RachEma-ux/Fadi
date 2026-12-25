/** Fichiers reçus par l'Atelier (IFC, STEP, nuage de points), lus à part (`lecture-a-part.ts`) ; refus en une phrase. */
import type { SolideExact } from "@parcours/geometry-exact";
import type { LectureIfc, NuageLu } from "@parcours/atelier-model";
import { executerAPart, type TravailAPart } from "./lecture-a-part.js";

export type DemandeAtelier =
  | { readonly genre: "ifc" }
  | { readonly genre: "step" }
  | { readonly genre: "nuage"; readonly nom: string; readonly plafond: number };
interface Resultats { readonly ifc: LectureIfc; readonly step: readonly SolideExact[]; readonly nuage: NuageLu }
export type ReponseAtelier<T> = { readonly ok: true; readonly lecture: T } | { readonly ok: false; readonly message: string; readonly tropLourd?: true } | { readonly ok: false; readonly memoire: true };

const TROP_LOURD = "Ce fichier demande trop de mémoire pour être lu. Exportez-le en plusieurs parties, ou avec une géométrie simplifiée.";
const TROP_LENT = "La lecture de ce fichier n'a pas fini à temps. Réessayez dans un instant ; si cela se répète, exportez-le en plusieurs parties.";
const INDISPONIBLE = "La lecture de ce fichier n'a pas pu se faire. Réessayez dans un instant.";
export const LECTURES_OCCUPEES = "Un autre fichier est en cours de lecture. Réessayez dans un instant.";

/** Lit un fichier de l'Atelier ; `signal` : la demande est abandonnée. À n'appeler que dans son tour (`avecPlaceDeLecture`). */
export async function lireAPart<G extends DemandeAtelier["genre"]>(octets: Uint8Array, demande: Extract<DemandeAtelier, { genre: G }>, o: { readonly delai?: number; readonly memoireMo?: TravailAPart["memoireMo"]; readonly signal?: AbortSignal } = {}): Promise<{ readonly statut: 200; readonly lecture: Resultats[G] } | { readonly statut: 400 | 413 | 503; readonly message: string }> {
  const issue = await executerAPart<ReponseAtelier<Resultats[G]>>({
    developpement: new URL("./atelier-lectures.worker-dev.mjs", import.meta.url),
    production: new URL("./atelier-lectures.worker.js", import.meta.url),
    octets,
    donnees: demande,
    ...o,
  });
  // Seule sa propre mémoire dit un fichier trop lourd ; un délai passé peut venir d'un serveur chargé, la demande est à refaire.
  if (issue.etat === "interrompue") return issue.cause === "memoire" ? { statut: 413, message: TROP_LOURD } : { statut: 503, message: TROP_LENT };
  if (issue.etat === "indisponible") return { statut: 503, message: INDISPONIBLE };
  const r = issue.reponse;
  if (!r.ok && "memoire" in r) return { statut: 413, message: TROP_LOURD };
  return r.ok ? { statut: 200, lecture: r.lecture } : { statut: r.tropLourd ? 413 : 400, message: r.message };
}
