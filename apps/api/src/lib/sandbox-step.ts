import { existsSync } from "node:fs";
import { Worker } from "node:worker_threads";

export type RefusLectureStep = "step_fichier" | "step_unite" | "step_limite" | "step_solides" | "step_trop_long" | "step_indisponible";

export type ResultatLectureStep =
  | { readonly ok: true; readonly contenu: string }
  | { readonly ok: false; readonly code: RefusLectureStep };

/** En-tête Part 21. Une chaîne descriptive ou un commentaire ne constitue pas un FILE_SCHEMA. */
export function formatEnteteStep(octets: Buffer): "step" | "ifc" | null {
  const entete = octets.subarray(0, 65536).toString("utf8").replace(/^\uFEFF/, "");
  const tokens = (entete.match(/\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|[A-Z0-9_-]+|[^\s]/gi) ?? [])
    .filter((token) => !token.startsWith("/*"));
  if (tokens[0]?.toUpperCase() !== "ISO-10303-21" || tokens[1] !== ";" || tokens[2]?.toUpperCase() !== "HEADER" || tokens[3] !== ";") return null;
  const fin = tokens.findIndex((token, i) => token.toUpperCase() === "ENDSEC" && tokens[i - 1] === ";" && tokens[i + 1] === ";");
  const schema = tokens.findIndex((token, i) => i < fin && token.toUpperCase() === "FILE_SCHEMA" && tokens[i - 1] === ";");
  if (schema < 0 || tokens[schema + 1] !== "(" || tokens[schema + 2] !== "(") return null;
  const schemas: string[] = [];
  for (let i = schema + 3; i < fin; i += 2) {
    const valeur = tokens[i];
    if (!valeur?.startsWith("'") || valeur.length <= 2) return null;
    schemas.push(valeur.slice(1, -1).trim());
    if (tokens[i + 1] === ")" && tokens[i + 2] === ")" && tokens[i + 3] === ";") {
      if (schemas.every((nom) => /^IFC/i.test(nom))) return "ifc";
      return schemas.every((nom) => /^[A-Z][A-Z0-9_]*(?:\s*\{[^}]+\})?$/i.test(nom) && !/^IFC/i.test(nom)) ? "step" : null;
    }
    if (tokens[i + 1] !== ",") return null;
  }
  return null;
}

/** Délai d'une lecture ; au-delà, le travailleur est arrêté et la lecture refusée (`step_trop_long`, B8.3b). */
export const DELAI_LECTURE_STEP_MS = 15_000;

/**
 * Corps STEP le plus grand qui se lit dans le délai (B8.3b, banc `scripts/bench/sandbox-step-bench.mts` : ≈ 9,8 s pour
 * 38,9 Mio, 15 s dépassées à 60 Mio, conteneur cloud de 4 cœurs). À revérifier sur la préproduction.
 */
export const LIMITE_CORPS_STEP_OCTETS = 40 * 1024 * 1024;

/**
 * Le lecteur OCCT peut être arrêté sans interrompre le traitement des autres requêtes HTTP. `delaiMs` ne sert qu'aux
 * témoins : la route garde le délai par défaut.
 */
export async function lireStepSandbox(octets: Buffer, signal: AbortSignal, options: { readonly delaiMs?: number } = {}): Promise<ResultatLectureStep> {
  if (signal.aborted) return { ok: false, code: "step_indisponible" };
  if (formatEnteteStep(octets) !== "step") return { ok: false, code: "step_fichier" };
  const source = new URL("./sandbox-step.worker-dev.mjs", import.meta.url);
  const cible = existsSync(source) ? source : new URL("./sandbox-step.worker.js", import.meta.url);
  const donnees = Uint8Array.from(octets);
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(cible, {
        workerData: donnees,
        transferList: [donnees.buffer],
        execArgv: [],
        stdout: true,
        stderr: true,
      });
    } catch {
      resolve({ ok: false, code: "step_indisponible" });
      return;
    }
    worker.stdout.resume();
    worker.stderr.resume();
    let termine = false;
    const finir = (resultat: ResultatLectureStep) => {
      if (termine) return;
      termine = true;
      clearTimeout(minuterie);
      signal.removeEventListener("abort", annuler);
      void worker.terminate().then(() => resolve(resultat), () => resolve({ ok: false, code: "step_indisponible" }));
    };
    const annuler = () => finir({ ok: false, code: "step_indisponible" });
    const minuterie = setTimeout(() => finir({ ok: false, code: "step_trop_long" }), options.delaiMs ?? DELAI_LECTURE_STEP_MS);
    worker.once("message", finir);
    worker.once("error", annuler);
    worker.once("exit", annuler);
    signal.addEventListener("abort", annuler, { once: true });
    if (signal.aborted) annuler();
  });
}
