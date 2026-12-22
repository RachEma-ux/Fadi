/**
 * Refus d'une saisie Studio : une phrase en français par champ refusé, avec le chemin du champ, pour que l'écran la
 * montre à sa place. `details` reste tel que le lisent déjà les clients (agents, relais, recettes).
 */
import type { z } from "zod";

export interface RaisonSaisie { chemin: string; raison: string }
export type RefusSaisie = { error: "invalid_input"; details: { formErrors: string[]; fieldErrors: Record<string, string[] | undefined> }; raisons: RaisonSaisie[] };

/** Au-delà, la liste n'aide plus la personne et la réponse grossirait avec une saisie faite pour cela. */
export const RAISONS_MAX = 20;
/** Phrases par défaut de Zod, en anglais : toute autre phrase est écrite par une règle de Fadi et se garde. */
const PAR_DEFAUT = /^(Invalid|Too|Unrecognized|Expected|Required)\b/;

function phrase(m: string): string {
  const t = m.trim();
  return `${t.charAt(0).toLocaleUpperCase("fr")}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`;
}

function raisonDe(i: z.core.$ZodIssue): string {
  if (i.message && !PAR_DEFAUT.test(i.message)) return phrase(i.message);
  switch (i.code) {
    case "invalid_type":
      if (/received undefined/.test(i.message)) return "Valeur obligatoire.";
      return i.expected === "number" || i.expected === "int" ? "Nombre attendu." : "Valeur non valide.";
    case "too_big":
      if (i.origin === "string") return `${i.maximum} caractères au plus.`;
      if (i.origin === "array" || i.origin === "set") return i.maximum === 1 ? "Un seul élément au plus." : `${i.maximum} éléments au plus.`;
      return i.inclusive === false ? `Valeur inférieure à ${i.maximum} attendue.` : `Valeur maximale : ${i.maximum}.`;
    case "too_small":
      if (i.origin === "string") return i.minimum === 1 ? "Valeur obligatoire." : `${i.minimum} caractères au moins.`;
      if (i.origin === "array" || i.origin === "set") return i.minimum === 1 ? "Choisissez au moins un élément." : `${i.minimum} éléments au moins.`;
      return i.inclusive === false ? `Valeur supérieure à ${i.minimum} attendue.` : `Valeur minimale : ${i.minimum}.`;
    case "invalid_format": return "Format non reconnu.";
    case "invalid_value": return "Choix non reconnu.";
    case "unrecognized_keys": return "Champ non reconnu.";
    default: return "Valeur non valide.";
  }
}

export function raisonsSaisie(error: z.ZodError): RaisonSaisie[] {
  const vues = new Set<string>();
  const out: RaisonSaisie[] = [];
  for (const i of error.issues) {
    const chemin = i.path.map(String).join(".").slice(0, 200);
    const raison = raisonDe(i);
    const cle = `${chemin}\u0000${raison}`;
    if (vues.has(cle)) continue;
    vues.add(cle);
    out.push({ chemin, raison });
    if (out.length === RAISONS_MAX) break;
  }
  return out;
}

export function refusSaisie(error: z.ZodError): RefusSaisie {
  return { error: "invalid_input", details: error.flatten() as RefusSaisie["details"], raisons: raisonsSaisie(error) };
}
