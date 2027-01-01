/**
 * Chargements joués après les registres de GeoData, dans la même chaîne d'import, pour le compte d'un autre module. GeoData
 * ne connaît que ce contrat : le point d'entrée (`db/import-reference.ts`) y inscrit ce qu'il assemble.
 */
import type { Executeur } from "./acces.js";

export interface ChargementAnnexe {
  /** Nom écrit au journal quand le chargement échoue. */
  readonly nom: string;
  /** Charge depuis le dossier livré et rend la ligne de bilan. */
  readonly charger: (ex: Executeur, dossier: string) => Promise<string>;
}

export const chargementsAnnexes: ChargementAnnexe[] = [];

/** Joue chaque chargement inscrit ; une erreur est signalée sans arrêter la chaîne d'import. */
export async function jouerChargementsAnnexes(ex: Executeur, dossier: string): Promise<void> {
  for (const { nom, charger } of chargementsAnnexes) {
    try {
      console.log(await charger(ex, dossier));
    } catch (e) {
      console.error(`${nom} non chargé : ${e instanceof Error ? e.message : e}`);
    }
  }
}
