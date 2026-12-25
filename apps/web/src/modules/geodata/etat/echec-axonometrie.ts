// GDE-L11 (relecture P2-2) : une panne de lecture de la géométrie 3D n'est jamais présentée comme une donnée absente.
// Coupure réseau ou erreur serveur : « Lecture impossible pour le moment », avec un geste pour réessayer.
// 409 « actualisation requise » : motif de l'actualisation (zone, source ou composition). Sinon, le refus du serveur.
import { ErreurGeoData } from "../client";
import { lireActualisationRequise } from "./revisions-diagramme";

export const MOTIFS_ECHEC_AXONOMETRIE = {
  panne: "Lecture impossible pour le moment. Réessayez.",
  zone: "La zone a changé depuis cette révision : actualisez le diagramme.",
  couche: "Une nouvelle édition d'une source est parue : actualisez le diagramme.",
  composition: "La composition a changé depuis cette révision : actualisez le diagramme.",
  refus: "Lecture refusée par le serveur.",
} as const;

export type EchecAxonometrie = { etat: "echec"; motif: string; reessayer: boolean };

export function echecAxonometrie(erreur: unknown): EchecAxonometrie {
  const actualisation = lireActualisationRequise(erreur);
  if (actualisation) return { etat: "echec", motif: MOTIFS_ECHEC_AXONOMETRIE[actualisation.cause], reessayer: false };
  if (erreur instanceof ErreurGeoData && erreur.statut >= 400 && erreur.statut < 500) {
    return { etat: "echec", motif: erreur.message.trim() || MOTIFS_ECHEC_AXONOMETRIE.refus, reessayer: erreur.statut === 429 };
  }
  // Réseau (statut 0), erreur serveur (5xx) ou réponse illisible : panne passagère, jamais « géométrie indisponible ».
  return { etat: "echec", motif: MOTIFS_ECHEC_AXONOMETRIE.panne, reessayer: true };
}
