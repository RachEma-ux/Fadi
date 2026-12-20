/**
 * F11.6 : seul client réseau du chiffrage (bordereaux, estimatifs, affectations, comparatif, export CSV). Les panneaux
 * n'appellent jamais le serveur directement (test d'indépendance du Sandbox).
 */
export const ADRESSE_PROJETS_CHIFFRAGE = "/projects";

/** Requête vers l'API des projets, avec la session ; la réponse est rendue telle quelle au panneau. */
export function requeteChiffrage(adresse: string, init?: RequestInit): Promise<Response> {
  return fetch(adresse, { credentials: "include", ...init });
}
