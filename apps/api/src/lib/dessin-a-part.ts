/**
 * Lecture et contrôle d'un dessin de Planche. Léger, sur place. Lourd (corps resté en octets, `corps-planche.ts`), dans un
 * processus séparé : analyser, contrôler puis réécrire 16 Mo de JSON retiendrait sinon toutes les autres demandes.
 */
import type { Request } from "express";
import { executerAPart } from "./lecture-a-part.js";
import { lireDessinRecu, type DemandeDessin, type ReponsesDessin } from "./dessin-lecture.js";

const DELAI_DESSIN_MS = 30_000;
const MEMOIRE_DESSIN_MO = { objets: 1024, processus: 1536 } as const;

export const illisible = () => Object.assign(new SyntaxError("corps JSON illisible"), { type: "entity.parse.failed", status: 400 });
const tropLourd = () => Object.assign(new Error("dessin trop lourd à lire"), { type: "entity.too.large", status: 413 });
/** Le serveur ne peut pas lire ce dessin maintenant : la demande est à refaire, rien n'a été écrit. */
export class DessinOccupe extends Error {}

export async function lireOctetsDessin<G extends DemandeDessin["genre"]>(demande: Extract<DemandeDessin, { genre: G }>, octets: Uint8Array, signal?: AbortSignal): Promise<ReponsesDessin[G]> {
  const issue = await executerAPart<ReponsesDessin[G] | null>({
    developpement: new URL("./dessin-a-part.worker-dev.mjs", import.meta.url),
    production: new URL("./dessin-a-part.worker.js", import.meta.url),
    octets, donnees: demande, delai: DELAI_DESSIN_MS, memoireMo: MEMOIRE_DESSIN_MO, signal,
  });
  if (issue.etat === "interrompue") throw tropLourd();
  if (issue.etat !== "lue") throw new DessinOccupe();
  if (!issue.reponse) throw illisible();
  return issue.reponse;
}

/** Dessin de la demande ; le corps lourd est rendu à la mémoire dès qu'il est lu. */
export async function lireDessin<G extends DemandeDessin["genre"]>(req: Request, demande: Extract<DemandeDessin, { genre: G }>): Promise<ReponsesDessin[G]> {
  const recu: unknown = req.body;
  if (!Buffer.isBuffer(recu)) return lireDessinRecu(demande, recu);
  req.body = undefined;
  return lireOctetsDessin(demande, recu);
}
