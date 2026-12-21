/**
 * Émission C5 hors de la boucle d'événements (Compute Engine, lot B8.2b, CE-08 publication ; option A visée le 21.12.2026).
 *
 * Banc B8.2a : la régénération du lot d'un jalon dépasse 1 s dès une archive de 2 Mio. Elle tournait dans la requête, sur la
 * boucle de l'API, sous les verrous du projet et du jalon. Elle tourne désormais dans un `worker_threads` Node (modèle de
 * la lecture STEP, `sandbox-step.ts`), entre deux transactions courtes de la route : aucun verrou n'est tenu pendant le
 * calcul. Un travailleur par émission, arrêté à l'issue ; délai borné ; entrée et sortie validées ; une panne ou un délai
 * est un refus motivé, jamais un lot partiel. Contrat HTTP inchangé.
 */
import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { LIMITE_ARCHIVE_C5 } from "@parcours/sandbox-planche-model";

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

/** Contrôle de la sortie du travailleur (EX-063) : null = acceptée, sinon motif. */
export function motifSortieEmissionC5(v: unknown): string | null {
  if (!v || typeof v !== "object") return "sortie invalide";
  const s = v as Record<string, unknown>;
  if (s.ok === false) return typeof s.motif === "string" && s.motif.length > 0 && s.motif.length <= 40 ? null : "motif invalide";
  if (s.ok !== true) return "sortie invalide";
  if (!(s.octets instanceof Uint8Array) || s.octets.length === 0 || s.octets.length > LIMITE_ARCHIVE_C5) return "octets invalides";
  if (typeof s.archive !== "string" || !s.archive) return "nom invalide";
  return hex64(s.empreinteManifeste) && hex64(s.sha256) ? null : "empreinte invalide";
}

/**
 * Plafond des régénérations simultanées dans ce processus (relecture P2-1) : chaque calcul occupe un travailleur et sa
 * mémoire. Au-delà, refus immédiat « emission_indisponible » (503), sans file d'attente : le client peut reprendre.
 */
export const CALCULS_C5_SIMULTANES_MAX = 2;
let calculsEnCours = 0;
/** Nombre de régénérations en cours (essais). */
export const calculsC5EnCours = (): number => calculsEnCours;

/** Régénère le lot d'un jalon dans un travailleur ; ne lève jamais. */
export async function preparerEmissionC5HorsFil(entree: EntreeEmissionC5, o: { delaiMs?: number; cible?: URL } = {}): Promise<SortieEmissionC5 | { readonly ok: false; readonly motif: MotifCalculC5 }> {
  if (calculsEnCours >= CALCULS_C5_SIMULTANES_MAX) return { ok: false, motif: "emission_indisponible" };
  calculsEnCours++;
  try {
    return await calculer(entree, o);
  } finally {
    calculsEnCours--;
  }
}

function calculer(entree: EntreeEmissionC5, o: { delaiMs?: number; cible?: URL }): Promise<SortieEmissionC5 | { readonly ok: false; readonly motif: MotifCalculC5 }> {
  const source = new URL("./planche-c5-emission.worker-dev.mjs", import.meta.url);
  const cible = o.cible ?? (existsSync(source) ? source : new URL("./planche-c5-emission.worker.js", import.meta.url));
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(cible, { workerData: entree, execArgv: [], stdout: true, stderr: true });
    } catch {
      resolve({ ok: false, motif: "emission_indisponible" });
      return;
    }
    worker.stdout.resume();
    worker.stderr.resume();
    let termine = false;
    const finir = (r: SortieEmissionC5 | { ok: false; motif: MotifCalculC5 }) => {
      if (termine) return;
      termine = true;
      clearTimeout(minuterie);
      void worker.terminate().then(() => resolve(r), () => resolve(r));
    };
    const minuterie = setTimeout(() => finir({ ok: false, motif: "emission_delai" }), o.delaiMs ?? DELAI_EMISSION_C5_MS);
    worker.once("message", (m: unknown) => finir(motifSortieEmissionC5(m) === null ? m as SortieEmissionC5 : { ok: false, motif: "emission_indisponible" }));
    worker.once("error", () => finir({ ok: false, motif: "emission_indisponible" }));
    worker.once("exit", () => finir({ ok: false, motif: "emission_indisponible" }));
  });
}
