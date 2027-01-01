/**
 * Émission C5 hors de la boucle d'événements (Compute Engine, lot B8.2b, CE-08 publication).
 *
 * Banc B8.2a : la régénération du lot d'un jalon dépasse 1 s dès une archive de 2 Mio. Elle tournait dans la requête, sur
 * la boucle de l'API, sous les verrous du projet et du jalon. Elle tourne désormais dans un processus neuf, entre deux
 * transactions courtes de la route : aucun verrou n'est tenu pendant le calcul. Le processus, sa mémoire et sa place de
 * calcul sont ceux des lectures de fichiers (`lecture-a-part.ts`). Les émissions passent une par une dans leur propre file :
 * plus longues, elles ne retiennent pas les lectures. La sortie est validée ; une panne ou un délai est un refus motivé, jamais un lot partiel. Contrat HTTP inchangé.
 */
import { createHash } from "node:crypto";
import { LIMITE_ARCHIVE_C5 } from "@parcours/sandbox-planche-model";
import { avecPlaceDeLecture, executerAPart, fileEmissions } from "./lecture-a-part.js";

/** Borne d'une régénération (banc B8.2a : quelques secondes à la limite de 5 Mio sur le conteneur de mesure). */
export const DELAI_EMISSION_C5_MS = 60_000;

export interface EntreeEmissionC5 {
  readonly jalon: unknown;
  readonly contenu: string | null;
  readonly jeu: unknown;
}
export type SortieEmissionC5 =
  | { readonly ok: true; readonly octets: Uint8Array; readonly archive: string; readonly empreinteManifeste: string; readonly sha256: string }
  | { readonly ok: false; readonly motif: string };
/** Refus propres au calcul hors fil (en plus des motifs de `preparerEmissionC5`). */
export type MotifCalculC5 = "emission_delai" | "emission_indisponible";

const hex64 = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

/** Contrôle de la sortie du processus (EX-063) : null = acceptée, sinon motif. */
export function motifSortieEmissionC5(v: unknown): string | null {
  if (!v || typeof v !== "object") return "sortie invalide";
  const s = v as Record<string, unknown>;
  if (s.ok === false) return typeof s.motif === "string" && s.motif.length > 0 && s.motif.length <= 40 ? null : "motif invalide";
  if (s.ok !== true) return "sortie invalide";
  if (!(s.octets instanceof Uint8Array) || s.octets.length === 0 || s.octets.length > LIMITE_ARCHIVE_C5) return "octets invalides";
  if (typeof s.archive !== "string" || !s.archive) return "nom invalide";
  return hex64(s.empreinteManifeste) && hex64(s.sha256) ? null : "empreinte invalide";
}

type IssueEmissionC5 = SortieEmissionC5 | { readonly ok: false; readonly motif: MotifCalculC5 };
/** Partages d'un même compte à la fois : celui qui se calcule et ceux qui attendent. */
export const EMISSIONS_PAR_COMPTE = 4;
/** Par compte, dans l'ordre d'arrivée : empreinte de l'entrée, et son calcul. */
const parCompte = new Map<string, Map<string, Promise<IssueEmissionC5>>>();

/**
 * Régénère le lot d'un jalon à part ; ne lève jamais. Le calcul attend son tour dans la file des émissions.
 * Le même partage envoyé deux fois à la fois (double appui, envoi répété) ne se calcule qu'une fois : les deux demandes
 * reçoivent le même lot. Un autre partage du même compte passe après le précédent ; une lecture de fichier en cours de ce
 * compte ne le refuse pas. Au-delà de `EMISSIONS_PAR_COMPTE`, ou si la file est pleine, il est refusé
 * « emission_indisponible » (503) : le client peut reprendre.
 */
export function preparerEmissionC5HorsFil(compte: string, entree: EntreeEmissionC5, o: { delaiMs?: number; cible?: URL } = {}): Promise<IssueEmissionC5> {
  const octets = Buffer.from(JSON.stringify(entree));
  const empreinte = createHash("sha256").update(octets).digest("hex");
  const siens = parCompte.get(compte) ?? new Map<string, Promise<IssueEmissionC5>>();
  const deja = siens.get(empreinte);
  if (deja) return deja;
  if (siens.size >= EMISSIONS_PAR_COMPTE) return Promise.resolve({ ok: false, motif: "emission_indisponible" });
  const precedent = [...siens.values()].at(-1);
  const calcul = (precedent ? precedent.then(() => regenerer(compte, octets, o), () => regenerer(compte, octets, o)) : regenerer(compte, octets, o))
    .finally(() => {
      siens.delete(empreinte);
      if (!siens.size) parCompte.delete(compte);
    });
  siens.set(empreinte, calcul);
  parCompte.set(compte, siens);
  return calcul;
}

async function regenerer(compte: string, octets: Buffer, o: { delaiMs?: number; cible?: URL }): Promise<IssueEmissionC5> {
  const indisponible = { ok: false, motif: "emission_indisponible" } as const;
  const issue = await avecPlaceDeLecture(`emission ${compte}`, (tour) => tour(() => executerAPart<unknown>({
    developpement: o.cible ?? new URL("./planche-c5-emission.worker-dev.mjs", import.meta.url),
    production: o.cible ?? new URL("./planche-c5-emission.worker.js", import.meta.url),
    octets,
    delai: o.delaiMs ?? DELAI_EMISSION_C5_MS,
  })), fileEmissions);
  if (!issue || issue.etat === "indisponible") return indisponible;
  if (issue.etat === "interrompue") return { ok: false, motif: "emission_delai" };
  return motifSortieEmissionC5(issue.reponse) === null ? issue.reponse as SortieEmissionC5 : indisponible;
}
