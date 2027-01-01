/** Lecture des fichiers étalons (`analyses/etalons/`), pour les essais seulement : aucun écran ne les importe. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const DOSSIER = fileURLToPath(new URL("../../../../analyses/etalons/", import.meta.url));
export const lire = (chemin: string): string => readFileSync(join(DOSSIER, chemin), "utf8");

/** Lignes d'un tableau « ; », par nom de colonne. */
export function tableau(chemin: string): Record<string, string>[] {
  const [entete, ...lignes] = lire(chemin).trimEnd().split("\n").map((l) => l.split(";"));
  return lignes.map((l) => Object.fromEntries(entete!.map((c, i) => [c, l[i] ?? ""])));
}

export const fichiersPresents = (dossier = DOSSIER): string[] =>
  readdirSync(dossier, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => readdirSync(join(dossier, d.name)).map((f) => `${d.name}/${f}`)).sort();

export interface FicheEtalon {
  readonly id: string;
  readonly titre: string;
  readonly fichiers: readonly string[];
  /**
   * « controle » : la valeur attendue est contrôlée ; « partiel » : une partie l'est, `reste` dit laquelle manque ; « ecart » : jouée,
   * et Fadi n'atteint pas la valeur ; « fichier » : fichier prêt, sans fonction à contrôler ; « a-faire » : pas de fichier.
   */
  readonly etat: "controle" | "partiel" | "ecart" | "fichier" | "a-faire";
  readonly attendu: string;
  readonly reste?: string;
}
export const MANIFESTE = JSON.parse(lire("etalons.json")) as { readonly source: string; readonly etalons: readonly FicheEtalon[] };
