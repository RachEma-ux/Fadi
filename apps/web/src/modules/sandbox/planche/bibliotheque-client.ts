/**
 * Client de la bibliothèque d'éléments (écart 8 de l'audit des extensions, 28.11.2026). Seul appelant de
 * `/sandbox/bibliotheque` : murs, portes et fenêtres sont des données de la base, lues ici et relues avec les règles du
 * modèle de la Planche ; la Planche n'en code aucun.
 */
import { elementsAJour, lireElementBibliotheque, type ElementBibliotheque } from "@parcours/sandbox-planche-model";

export const ADRESSE_BIBLIOTHEQUE = "/sandbox/bibliotheque";

/** Fichier d'où vient un élément, tel que le serveur l'a archivé. */
export interface FichierElement {
  readonly id: string;
  readonly nom: string;
  readonly importeLe: string;
}
export type ElementLu = ElementBibliotheque & { readonly fichier: FichierElement | null };

const lireFichier = (v: unknown): FichierElement | null => {
  if (typeof v !== "object" || v === null) return null;
  const { id, nom, importeLe } = v as Record<string, unknown>;
  return typeof id === "string" && typeof nom === "string" && typeof importeLe === "string" ? { id, nom, importeLe } : null;
};

/** Éléments à jour rangés en base ; `null` si la lecture a échoué (compte, réseau, serveur). */
export async function lireBibliothequeElements(): Promise<readonly ElementLu[] | null> {
  try {
    const r = await fetch(ADRESSE_BIBLIOTHEQUE, { credentials: "include" });
    if (!r.ok) return null;
    const corps = (await r.json()) as { elements?: unknown };
    if (!Array.isArray(corps.elements)) return null;
    const lus: ElementLu[] = [];
    for (const brut of corps.elements) {
      const e = lireElementBibliotheque(typeof brut === "object" && brut !== null ? { ...(brut as Record<string, unknown>), fichier: undefined } : brut);
      if (e) lus.push({ ...e, fichier: lireFichier((brut as Record<string, unknown>)["fichier"]) });
    }
    const ajour = new Set(elementsAJour(lus).map((e) => `${e.id}@${e.version}`));
    return lus.filter((e) => ajour.has(`${e.id}@${e.version}`));
  } catch {
    return null;
  }
}
