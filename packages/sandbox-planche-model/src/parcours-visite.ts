import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { TEXTE_PLAN_MAX } from "./plan-de-vol.js";

/** Le parcours garde le choix de l'auteur. Le graphe et la caméra sont recalculés sur le dessin ouvert. */
export interface ParcoursVisite {
  readonly nom: string;
  readonly locaux: readonly Id[];
}

/** Lecture structurelle. Les locaux disparus restent identifiables lors de la réouverture du parcours. */
export function estParcoursVisite(v: unknown): v is ParcoursVisite {
  if (typeof v !== "object" || !v || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (Object.keys(o).length !== 2 || !Object.hasOwn(o, "nom") || !Object.hasOwn(o, "locaux")) return false;
  const { nom, locaux } = o;
  if (typeof nom !== "string" || nom.length === 0 || nom.length > TEXTE_PLAN_MAX || nom !== nom.trim() || nom.includes("\0")) return false;
  if (!Array.isArray(locaux) || locaux.length < 2) return false;
  for (const id of locaux) {
    if (typeof id !== "string" || id.length === 0 || id.length > 64 || id.includes("\0")) return false;
  }
  return true;
}

/** Pose un parcours préparé dans le document. L'hôte contrôle le franchissement avant d'appeler cette opération. */
export function enregistrerParcoursVisite(m: Modele, parcours: ParcoursVisite): Modele | null {
  if (!estParcoursVisite(parcours) || !parcours.locaux.every((id) => Object.hasOwn(m.annotations?.locaux ?? {}, id))) return null;
  const precedent = m.annotations?.parcoursVisite;
  if (precedent?.nom === parcours.nom && precedent.locaux.length === parcours.locaux.length
    && precedent.locaux.every((id, i) => id === parcours.locaux[i])) return m;
  return modifierAnnotations(m, (a) => {
    a.parcoursVisite = Object.freeze({ nom: parcours.nom, locaux: Object.freeze([...parcours.locaux]) });
  }).modele;
}
