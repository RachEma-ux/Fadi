/**
 * Une grande Planche se convertit hors du serveur principal : les autres comptes n'attendent pas. Même mécanisme et même
 * file que les fichiers IFC et STEP (`lecture-a-part.ts`). Une petite se calcule sur place, en quelques millisecondes.
 */
import { randomUUID } from "node:crypto";
import { avecPlaceDeLecture, executerAPart } from "./lecture-a-part.js";
import { calculer, type DemandePlanche, type ResultatsPlanche } from "./planche-calculs.js";

/** Au-delà de ce poids (caractères de JSON), le calcul part dans un autre processus. */
export const PLANCHE_SUR_PLACE = 64_000;
export const DELAI_PLANCHE_MS = 30_000;
/** `occupe` : trop de fichiers attendent, ou le calcul n'a pas pu se faire ; la demande est à refaire. */
export type IssuePlanche<G extends DemandePlanche["genre"]> = ResultatsPlanche[G] | { statut: "occupe" } | { statut: "refuse"; motif: "limites" };

/** Demandes d'un même compte, l'une après l'autre : changer de Planche dans la liste ne donne pas de refus. */
const parCompte = new Map<string, Promise<unknown>>();

export async function calculerPlanche<G extends DemandePlanche["genre"]>(demande: Extract<DemandePlanche, { genre: G }>, compte: string, signal?: AbortSignal, o: { delai?: number } = {}): Promise<IssuePlanche<G>> {
  const poids = demande.modele.length;
  const octets = poids > PLANCHE_SUR_PLACE || demande.genre === "fusionner" ? Buffer.from(JSON.stringify(demande)) : null;
  if (!octets || octets.length <= PLANCHE_SUR_PLACE) return calculer(demande);
  const lire = async (): Promise<IssuePlanche<G>> => {
    if (signal?.aborted) return { statut: "occupe" };
    const issue = await avecPlaceDeLecture(`planche:${randomUUID()}`, (tour, compter) => (compter(octets.length)
      ? tour(() => executerAPart<ResultatsPlanche[G]>({
        developpement: new URL("./planche-a-part.worker-dev.mjs", import.meta.url),
        production: new URL("./planche-a-part.worker.js", import.meta.url),
        octets, signal, delai: o.delai ?? DELAI_PLANCHE_MS,
      }))
      : Promise.resolve(null)));
    if (issue?.etat === "lue") return issue.reponse;
    return issue?.etat === "interrompue" ? { statut: "refuse", motif: "limites" } : { statut: "occupe" };
  };
  const mienne = (parCompte.get(compte) ?? Promise.resolve()).then(lire, lire);
  parCompte.set(compte, mienne);
  try { return await mienne; } finally { if (parCompte.get(compte) === mienne) parCompte.delete(compte); }
}
