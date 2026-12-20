import type { Propriete } from "./modele.js";

export const PROPRIETE_VOLEE_ATELIER = "atelier:volée-native";

/** Identité de la volée créée par la commande native, liée à son occurrence et groupe exacts ; pas son nom ni sa forme. */
export function attesterVoleeAtelier(occurrenceId: string, groupeId: string, groupeEscalier: string): Propriete {
  return { valeur: { occurrenceId, groupeId, groupeEscalier }, provenance: "regle", statut: "verifiee" };
}
