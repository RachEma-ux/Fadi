/**
 * Familles dont aucun résultat qualifié n'est encore gardé : la fiche dit pourquoi, et les pièces attendues. Une méthode
 * `null` interdit à la porte commune d'ouvrir la fiche, même si une valeur apparaissait ici par erreur.
 */
import { blocagesMobilite } from "../mobilite.js";
import { ferme, type Lecture, type Producteur } from "./contrat.js";

export const MOTIF_OMBRES = "Les ombres sont calculées dans la Planche, pour une date et une heure données. Aucun résultat n’est gardé pour cette zone.";
export const MOTIFS_MOBILITE = {
  transports: "Aucun horaire de transport n’est qualifié pour cette zone.",
  isochrones: "Aucun réseau routable n’est qualifié pour cette zone.",
} as const;
/** Produits du registre dont chaque famille a besoin. */
const PRODUITS = { transports: ["MA-RAIL", "MA-TRANSIT", "GL-MOBILITY"], isochrones: ["MA-ROAD", "GL-OSM"] } as const;

export const ombres: Producteur = { analyse: "ombres", methode: null, droits: ["calcul"], lire: async () => ferme("ombres", MOTIF_OMBRES) };

const mobilite = (analyse: keyof typeof PRODUITS): Producteur => ({
  analyse, methode: null, droits: ["calcul"],
  lire: async ({ ex }: Lecture) => {
    const attendus: readonly string[] = PRODUITS[analyse];
    const blocages = (await blocagesMobilite(ex)).filter((b) => attendus.includes(b.id));
    return ferme(analyse, MOTIFS_MOBILITE[analyse], [...new Set(blocages.map((b) => b.piece))]);
  },
});
export const transports = mobilite("transports");
export const isochrones = mobilite("isochrones");
