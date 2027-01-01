/**
 * Lecture et contrôle d'un dessin de Planche. Léger, sur place. Lourd (corps resté en octets, `corps-planche.ts`), dans un
 * processus séparé : analyser, contrôler puis réécrire 16 Mo de JSON retiendrait sinon toutes les autres demandes.
 */
import type { Request, RequestHandler } from "express";
import { executerAPart, type TravailAPart } from "./lecture-a-part.js";
import { signalDepart } from "./reception-fichier.js";
import { lireDessinRecu, type DemandeDessin, type ReponsesDessin } from "./dessin-lecture.js";

const DELAI_DESSIN_MS = 30_000;
const MEMOIRE_DESSIN_MO = { objets: 1024, processus: 1536 } as const;

export const illisible = () => Object.assign(new SyntaxError("corps JSON illisible"), { type: "entity.parse.failed", status: 400 });
const tropLourd = () => Object.assign(new Error("dessin trop lourd à lire"), { type: "entity.too.large", status: 413 });
/** Le serveur ne peut pas lire ce dessin maintenant : la demande est à refaire, rien n'a été écrit. */
export class DessinOccupe extends Error {}

export async function lireOctetsDessin<G extends DemandeDessin["genre"]>(demande: Extract<DemandeDessin, { genre: G }>, octets: Uint8Array, signal?: AbortSignal, bornes: Pick<TravailAPart, "delai" | "memoireMo"> = {}): Promise<ReponsesDessin[G]> {
  const issue = await executerAPart<ReponsesDessin[G] | null>({
    developpement: new URL("./dessin-a-part.worker-dev.mjs", import.meta.url),
    production: new URL("./dessin-a-part.worker.js", import.meta.url),
    octets, donnees: demande, delai: DELAI_DESSIN_MS, memoireMo: MEMOIRE_DESSIN_MO, ...bornes, signal,
  });
  // Seule sa propre mémoire dit un dessin trop lourd ; un délai passé ou un lecteur arrêté du dehors, la demande est à refaire.
  if (issue.etat === "interrompue" && issue.cause === "memoire") throw tropLourd();
  if (issue.etat !== "lue") throw new DessinOccupe();
  if (!issue.reponse) throw illisible();
  return issue.reponse;
}

const travaux = new WeakMap<Request, Promise<unknown>>();
/** Garde les places de la demande (`corps-planche.ts`) jusqu'à la fin de ce travail, même si le client part avant. */
export function tenirPlace<T>(req: Request, travail: Promise<T>): Promise<T> {
  travaux.set(req, Promise.allSettled([travaux.get(req), travail]));
  return travail;
}
/** Fin réelle de ce que la demande fait faire, travaux ajoutés en route compris. */
export async function finDesTravaux(req: Request): Promise<void> {
  for (let fait: unknown; travaux.get(req) !== fait;) await (fait = travaux.get(req));
}
/** Route qui lit un dessin : sa demande garde ses places jusqu'à ce que la route ait fini, écriture comprise. */
export const jusquAuBout = (route: (...p: Parameters<RequestHandler>) => Promise<unknown>): RequestHandler => (req, res, next) => tenirPlace(req, route(req, res, next));

/** Dessin de la demande ; le corps lourd est rendu à la mémoire dès qu'il est lu. Client parti : la lecture s'arrête. */
export async function lireDessin<G extends DemandeDessin["genre"]>(req: Request, demande: Extract<DemandeDessin, { genre: G }>): Promise<ReponsesDessin[G]> {
  const recu: unknown = req.body;
  if (!Buffer.isBuffer(recu)) return lireDessinRecu(demande, recu);
  req.body = undefined;
  if (req.res?.destroyed) throw new DessinOccupe();
  return tenirPlace(req, lireOctetsDessin(demande, recu, req.res && signalDepart(req.res)));
}
