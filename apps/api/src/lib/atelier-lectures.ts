/** Fichiers reçus par l'Atelier (IFC, STEP, nuage de points), lus à part (`lecture-a-part.ts`) ; refus en une phrase. */
import type { SolideExact } from "@parcours/geometry-exact";
import type { LectureIfc, NuageLu } from "@parcours/atelier-model";
import { executerAPart } from "./lecture-a-part.js";

export type DemandeAtelier =
  | { readonly genre: "ifc"; readonly octets: Uint8Array }
  | { readonly genre: "step"; readonly octets: Uint8Array }
  | { readonly genre: "nuage"; readonly octets: Uint8Array; readonly nom: string; readonly plafond: number };
interface Resultats { readonly ifc: LectureIfc; readonly step: readonly SolideExact[]; readonly nuage: NuageLu }
export type ReponseAtelier<T> = { readonly ok: true; readonly lecture: T } | { readonly ok: false; readonly message: string } | { readonly ok: false; readonly memoire: true };

const TROP_LOURD = "Ce fichier demande trop de temps ou de mémoire pour être lu. Exportez-le en plusieurs parties, ou avec une géométrie simplifiée.";
const INDISPONIBLE = "La lecture de ce fichier n'a pas pu se faire. Réessayez dans un instant.";
export const LECTURES_OCCUPEES = "Un autre fichier est en cours de lecture. Réessayez dans un instant.";

/** Lit un fichier de l'Atelier ; `octets` est transmis au travailleur et n'est plus utilisable ensuite. */
export async function lireAPart<G extends DemandeAtelier["genre"]>(demande: Extract<DemandeAtelier, { genre: G }>, delai?: number): Promise<{ readonly statut: 200; readonly lecture: Resultats[G] } | { readonly statut: 400 | 413 | 503; readonly message: string }> {
  const octets = Uint8Array.from(demande.octets);
  const issue = await executerAPart<ReponseAtelier<Resultats[G]>>({
    developpement: new URL("./atelier-lectures.worker-dev.mjs", import.meta.url),
    production: new URL("./atelier-lectures.worker.js", import.meta.url),
    donnees: { ...demande, octets },
    transferts: [octets.buffer],
    ...(delai === undefined ? {} : { delai }),
  });
  if (issue.etat === "interrompue") return { statut: 413, message: TROP_LOURD };
  if (issue.etat === "indisponible") return { statut: 503, message: INDISPONIBLE };
  const r = issue.reponse;
  if (!r.ok && "memoire" in r) return { statut: 413, message: TROP_LOURD };
  return r.ok ? { statut: 200, lecture: r.lecture } : { statut: 400, message: r.message };
}
