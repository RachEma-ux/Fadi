import { calculTerritorial, type MesureTerritoriale } from "./statistiques-territoriales.js";
import { lireValeur, type ValeurIndicateur } from "./valeurs.js";

/** B4. Statistiques d'un territoire dans sa fiche : population légale, densité, part du pays, évolution et contrôle des
 * totaux. Une mesure absente garde son motif ; la raison dit à l'écran pourquoi elle n'est pas évaluée. */
export type RaisonDensite = "sans-valeur" | "sans-contour" | "contour-incomplet";
export type RaisonPart = "sans-valeur" | "sans-total" | "non-comparable";
export type RaisonEvolution = "un-seul-recensement" | "sans-reference" | "non-comparable" | "sans-valeur";
export type NiveauControle = "regions" | "provinces" | "communes";
export type EtatControle = "concordant" | "ecart" | "incomplet" | "vide";

export interface ControleNiveau {
  readonly niveau: NiveauControle;
  readonly unites: number;
  /** Unités sans valeur publiée : jamais comptées comme zéro. */
  readonly sansValeur: number;
  /** Somme des seules valeurs connues. */
  readonly population: number;
  /** Total du pays moins la somme connue. L'écart reste un constat : il n'est réparti sur aucune unité. */
  readonly ecart: number;
  readonly etat: EtatControle;
}

/** Une source et son recensement ; les niveaux d'une même source peuvent écrire leur licence différemment. */
export interface SourceStatistique { readonly attribution: string; readonly periode: string; readonly licences: readonly string[] }

export interface StatistiquesTerritoire {
  readonly periode: string | null;
  readonly population: ValeurIndicateur;
  readonly densite: { readonly mesure: ValeurIndicateur; readonly raison: RaisonDensite | null };
  /** En pour cent de la population légale du pays, au même recensement. */
  readonly part: { readonly mesure: ValeurIndicateur; readonly raison: RaisonPart | null };
  readonly evolution: { readonly mesure: ValeurIndicateur; readonly raison: RaisonEvolution | null; readonly depuis: string | null };
  readonly controle: { readonly pays: number; readonly niveaux: readonly ControleNiveau[] } | null;
  readonly sources: readonly SourceStatistique[];
}

/** Part d'un territoire dans le pays : deux populations légales du même recensement. Un effectif supérieur au total du
 * pays n'est pas une part : la mesure est refusée. */
export function partDuPays(
  territoire: Pick<MesureTerritoriale, "date" | "unite" | "mesure">, pays: Pick<MesureTerritoriale, "date" | "unite" | "mesure"> | null,
): StatistiquesTerritoire["part"] {
  if (territoire.mesure.valeur === null) return { mesure: lireValeur(null, territoire.mesure.motifAbsence), raison: "sans-valeur" };
  if (!pays || !pays.mesure.valeur) return { mesure: lireValeur(null, "non-evaluee"), raison: "sans-total" };
  const commun = { emprise: "pays", definition: "Population légale" };
  const rapport = calculTerritorial("ratio", { ...territoire, ...commun }, { ...pays, ...commun });
  if (rapport.valeur === null || rapport.valeur > 1) return { mesure: lireValeur(null, "non-comparable"), raison: "non-comparable" };
  return { mesure: lireValeur(rapport.valeur * 100, null), raison: null };
}

/** Un niveau face au total du pays. Une seule unité sans valeur suffit à rendre la comparaison incomplète. */
export function controlerNiveau(niveau: NiveauControle, pays: number, n: { unites: number; absences: number; connu: number }): ControleNiveau {
  const etat: EtatControle = n.unites === 0 ? "vide" : n.absences > 0 ? "incomplet" : n.connu === pays ? "concordant" : "ecart";
  return { niveau, unites: n.unites, sansValeur: n.absences, population: n.connu, ecart: pays - n.connu, etat };
}
