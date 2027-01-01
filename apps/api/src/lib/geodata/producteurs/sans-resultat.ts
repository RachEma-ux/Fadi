/**
 * Familles dont aucun résultat qualifié n'est encore gardé : la fiche dit pourquoi, et les pièces attendues. Une méthode
 * `null` interdit à la porte commune d'ouvrir la fiche, même si une valeur apparaissait ici par erreur.
 */
import { blocagesMobilite } from "../mobilite.js";
import { ferme, type Lecture, type Producteur } from "./contrat.js";

export const MOTIF_OMBRES = "Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone.";
export const MOTIFS_MOBILITE = {
  transports: "Aucun horaire de transport n’est qualifié pour cette zone.",
} as const;
/** Produits du registre dont chaque famille a besoin. */
const PRODUITS = { transports: ["MA-RAIL", "MA-TRANSIT", "GL-MOBILITY"] } as const;

export const ombres: Producteur = { analyse: "ombres", methode: null, droits: ["calcul"], lire: async () => ferme("ombres", MOTIF_OMBRES) };

/** Pièces qui manquent encore à des produits du registre de mobilité. */
export async function piecesAttendues(ex: Lecture["ex"], attendus: readonly string[]): Promise<string[]> {
  return [...new Set((await blocagesMobilite(ex)).filter((b) => attendus.includes(b.id)).map((b) => b.piece))];
}

const mobilite = (analyse: keyof typeof PRODUITS): Producteur => ({
  analyse, methode: null, droits: ["calcul"],
  lire: async ({ ex }: Lecture) => ferme(analyse, MOTIFS_MOBILITE[analyse], await piecesAttendues(ex, PRODUITS[analyse])),
});
export const transports = mobilite("transports");
