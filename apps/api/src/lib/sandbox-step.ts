import { executerAPart, type TravailAPart } from "./lecture-a-part.js";

export type RefusLectureStep = "step_fichier" | "step_unite" | "step_limite" | "step_solides" | "step_indisponible";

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

/** Le lecteur OCCT est arrêté à son délai sans interrompre le traitement des autres requêtes HTTP. */
export async function lireStepSandbox(octets: Buffer, signal: AbortSignal, bornes: Pick<TravailAPart, "delai" | "memoireMo"> = {}): Promise<ResultatLectureStep> {
  if (signal.aborted) return { ok: false, code: "step_indisponible" };
  if (formatEnteteStep(octets) !== "step") return { ok: false, code: "step_fichier" };
  const issue = await executerAPart<ResultatLectureStep>({
    developpement: new URL("./sandbox-step.worker-dev.mjs", import.meta.url),
    production: new URL("./sandbox-step.worker.js", import.meta.url),
    octets,
    signal,
    ...bornes,
  });
  if (issue.etat === "lue") return issue.reponse;
  // Seule sa propre mémoire dit un fichier trop lourd ; un délai passé ou un lecteur arrêté du dehors, la demande est à refaire.
  return { ok: false, code: issue.etat === "interrompue" && issue.cause === "memoire" ? "step_limite" : "step_indisponible" };
}
