import { lireValeur, type ValeurIndicateur } from "./valeurs.js";

/** G08. Mesures déjà autorisées, rapportées à une emprise exacte et versionnée.
 * Aucun effectif n'est extrapolé depuis la seule part de surface intersectée. */
export interface MesureTerritoriale {
  readonly emprise: string;
  readonly definition: string;
  readonly unite: string;
  readonly date: string; // période d’observation telle que publiée
  readonly mesure: ValeurIndicateur;
}

export type OperationTerritoriale = "ratio" | "densite-km2" | "evolution-pourcent";
const absente = (motif: "non-evaluee" | "non-comparable") => lireValeur(null, motif);
/** Conserve la série et la précision d’origine. Une campagne sur deux ans
 * ne devient ni une année civile ni une date arbitraire. */
export function seriePeriode(periode: string): string | null {
  if (/^\d{4}$/.test(periode)) return "annee";
  if (/^RGPH \d{4}$/.test(periode)) return "rgph";
  const campagne = /^CEE (\d{4})\/(\d{4})$/.exec(periode);
  if (campagne && Number(campagne[2]) === Number(campagne[1]) + 1) return "cee";
  if (/^\d{4}-\d{2}-\d{2}$/.test(periode) && Number.isFinite(Date.parse(periode)) &&
      new Date(periode).toISOString().slice(0, 10) === periode) return "jour";
  return null;
}

/** Pour une évolution, le numérateur désigne l'observation récente et le dénominateur la référence. */
export function calculTerritorial(op: OperationTerritoriale, a: MesureTerritoriale, b: MesureTerritoriale): ValeurIndicateur {
  const serieA = seriePeriode(a.date), serieB = seriePeriode(b.date);
  if (!serieA || !serieB || ![a, b].every(m => m.emprise.trim() && m.definition.trim() && m.unite.trim()))
    return absente("non-evaluee");
  if (serieA !== serieB || a.emprise !== b.emprise) return absente("non-comparable");
  if (op === "evolution-pourcent") {
    if (a.date <= b.date || a.definition !== b.definition || a.unite !== b.unite) return absente("non-comparable");
  } else if (a.date !== b.date || (op === "densite-km2" ? b.unite !== "m²" : a.unite !== b.unite)) {
    return absente("non-comparable");
  }
  const x = lireValeur(a.mesure.valeur, a.mesure.motifAbsence);
  const y = lireValeur(b.mesure.valeur, b.mesure.motifAbsence);
  if (x.valeur === null) return x;
  if (y.valeur === null) return y;
  if (y.valeur <= 0 || (op === "densite-km2" && x.valeur < 0)) return absente("non-evaluee");
  const rapport = op === "evolution-pourcent" ? (x.valeur - y.valeur) / y.valeur : x.valeur / y.valeur;
  return lireValeur(rapport * (op === "densite-km2" ? 1_000_000 : op === "evolution-pourcent" ? 100 : 1), null);
}
