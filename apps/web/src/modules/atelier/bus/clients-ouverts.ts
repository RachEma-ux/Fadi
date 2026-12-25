/**
 * Clients de l'Atelier déjà ouverts dans cet onglet, par projet. Module léger, sans le modèle de l'Atelier : l'en-tête
 * d'un projet et le bandeau des conflits (chargés par tous les écrans) y lisent le client ouvert sans tirer
 * `atelier-client.ts` (et donc `@parcours/atelier-model`) dans l'entrée du site.
 */
import type { AtelierClient } from "./atelier-client";

const clients = new Map<string, AtelierClient>();

/** Le client déjà ouvert pour ce projet, sans en créer (en-tête, bandeau des conflits) ; aucun si le compte de l'onglet a changé. */
export function atelierClientExistant(projectId: string): AtelierClient | null {
  const c = clients.get(projectId);
  return c && !c.termine ? c : null;
}

/** Réservé à `atelier-client.ts` : inscrit le client créé pour ce projet. */
export function inscrireClientOuvert(projectId: string, client: AtelierClient): void {
  clients.set(projectId, client);
}
