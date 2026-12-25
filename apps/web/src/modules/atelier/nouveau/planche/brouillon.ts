/**
 * Brouillon LOCAL de la Planche (cahier-planche C6, lot 2) : le modèle de géométrie libre est conservé dans ce
 * navigateur, par projet (IndexedDB via `localStore`, table clé / valeur), et affiché comme « Brouillon local — non
 * enregistré dans le projet ». Rien n'est envoyé au serveur : les commandes Planche arrivent au lot 7. Lecture
 * tolérante : un brouillon illisible est ignoré (jamais une erreur bloquante).
 */
import { lireModelePlanche, type Modele } from "@parcours/planche-model";
import { cleBrouillonPlanche, localStore } from "../../../../lib/local-store";

export const FORMAT_BROUILLON = "planche-brouillon/1";

/** Clé partagée avec `localStore.oublierProjet` (BD-7.5), qui l'efface quand l'accès au projet est perdu. */
export const cleBrouillon = cleBrouillonPlanche;

export function serialiserBrouillon(modele: Modele, maintenant = new Date()): string {
  return JSON.stringify({ format: FORMAT_BROUILLON, enregistreA: maintenant.toISOString(), modele });
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Modèle d'un brouillon sérialisé, ou `null` s'il est absent, d'un autre format ou mal formé (lecture validée du noyau, lot 7). */
export function lireBrouillon(texte: string | null): Modele | null {
  if (!texte) return null;
  try {
    const brut: unknown = JSON.parse(texte);
    if (!estObjet(brut) || brut["format"] !== FORMAT_BROUILLON) return null;
    return lireModelePlanche(brut["modele"]);
  } catch {
    return null;
  }
}

/** Stockage local disponible dans ce navigateur (sinon le brouillon ne vit que dans la page). */
export const stockageDisponible = (): boolean => typeof indexedDB !== "undefined";

export async function chargerBrouillon(projectId: string): Promise<Modele | null> {
  return lireBrouillon(await localStore.getValue(cleBrouillon(projectId)));
}

/** Un refus du navigateur (place pleine) remonte à l'appelant : le dessin n'est jamais dit gardé à tort. */
export async function enregistrerBrouillon(projectId: string, modele: Modele): Promise<void> {
  await localStore.setValueChecked(cleBrouillon(projectId), serialiserBrouillon(modele));
}
