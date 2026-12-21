/**
 * Studio 06 · Analyse économique · ECO-L07 : flux par période d'un scénario.
 *
 * Pur : ni React, ni DOM, ni base. Chaque poste compté est réparti selon l'échéancier déclaré par l'utilisateur
 * (aucune répartition par défaut) ; le sens vient de la catégorie (recette en entrée, investissement et
 * exploitation en sortie) ou, pour un ajustement, du sens déclaré. Un poste compté non valorisé, sans échéancier
 * ou mal réparti rend « non évaluées » les périodes qu'il touche (toutes, s'il n'est réparti nulle part) ; rien
 * n'est complété (concept 06 §6.3, ECO-A21). Un scénario sans aucun poste compté n'a pas de flux établi : ses
 * flux sont « non évalués » (motif `aucun-poste`), jamais une suite de zéros. La VAN et le TRI sont calculés à partir des soldes, hors de ce module.
 */
import { valoriserScenario, type CategoriePoste, type EtudeEconomique, type PosteEconomique } from "./studio06-etude.js";

export type MotifFluxIncomplet = "non-valorise" | "sans-echeancier" | "echeancier-invalide" | "hors-horizon" | "sens-absent";

export interface PeriodeFlux {
  periode: number;
  /** Montants positifs ; `null` si un poste compté du même sens n'est pas évalué dans la période. */
  sorties: number | null;
  entrees: number | null;
  /** Entrées moins sorties ; `null` si l'un des deux ne l'est pas. */
  solde: number | null;
  /** Somme des soldes jusqu'à la période ; `null` dès qu'un solde antérieur ne l'est pas. */
  cumul: number | null;
}

export type FluxScenario =
  | { ok: false; motif: "scenario-inconnu" | "pas-absent" | "horizon-absent" | "aucun-poste" }
  | { ok: true; pas: "mois" | "annee"; horizon: number; periodes: PeriodeFlux[]; incomplets: { poste: string; motif: MotifFluxIncomplet }[] };

const TOLERANCE_PARTS = 1e-9;

/** Sens d'un poste : `null` pour un ajustement sans sens déclaré. */
export function sensPoste(p: Pick<PosteEconomique, "categorie" | "sens">): "sortie" | "entree" | null {
  const fixe: Record<CategoriePoste, "sortie" | "entree" | null> = { investissement: "sortie", exploitation: "sortie", recette: "entree", ajustement: null };
  return p.categorie === "ajustement" ? p.sens ?? null : fixe[p.categorie];
}

/** Échéancier valide : parts de somme 1, périodes distinctes dans l'horizon. */
export function controlerEcheancier(echeancier: PosteEconomique["echeancier"], horizon: number): MotifFluxIncomplet | null {
  if (!echeancier) return "sans-echeancier";
  const periodes = new Set(echeancier.map((e) => e.periode));
  if (periodes.size !== echeancier.length) return "echeancier-invalide";
  const somme = echeancier.reduce((t, e) => t + e.part, 0);
  if (Math.abs(somme - 1) > TOLERANCE_PARTS) return "echeancier-invalide";
  if (echeancier.some((e) => e.periode > horizon)) return "hors-horizon";
  return null;
}

export function fluxScenario(etude: EtudeEconomique, scenarioId: string): FluxScenario {
  const s = etude.scenarios.find((x) => x.id === scenarioId);
  const v = valoriserScenario(etude, scenarioId);
  if (!s || !v) return { ok: false, motif: "scenario-inconnu" };
  const { pas, horizon } = etude.conventions;
  if (pas === null) return { ok: false, motif: "pas-absent" };
  if (horizon === null) return { ok: false, motif: "horizon-absent" };
  // Aucun poste compté : rien n'établit un flux nul, le scénario n'est pas évalué (revue D #881).
  if (!v.lignes.some((l) => l.etat === "valorise" || l.etat === "non-valorise")) return { ok: false, motif: "aucun-poste" };
  const sorties: (number | null)[] = Array.from({ length: horizon + 1 }, () => 0);
  const entrees: (number | null)[] = Array.from({ length: horizon + 1 }, () => 0);
  const ajouter = (cote: (number | null)[], i: number, montant: number | null) => {
    cote[i] = cote[i] === null || montant === null ? null : cote[i]! + montant;
  };
  const incomplets: { poste: string; motif: MotifFluxIncomplet }[] = [];
  const postes = new Map(s.postes.map((p) => [p.id, p]));
  for (const l of v.lignes) {
    // Un poste couvert, exclu ou non applicable n'entre pas au total : il n'entre pas non plus dans les flux.
    if (l.etat !== "valorise" && l.etat !== "non-valorise") continue;
    const p = postes.get(l.poste)!;
    const sens = sensPoste(p);
    const motifEcheancier = controlerEcheancier(p.echeancier, horizon);
    if (motifEcheancier) {
      // Montant réparti nulle part : il peut tomber dans n'importe quelle période, du côté de son sens.
      incomplets.push({ poste: p.id, motif: motifEcheancier });
      for (let i = 0; i <= horizon; i++) {
        if (sens !== "entree") ajouter(sorties, i, null);
        if (sens !== "sortie") ajouter(entrees, i, null);
      }
      continue;
    }
    if (sens === null) incomplets.push({ poste: p.id, motif: "sens-absent" });
    else if (l.etat === "non-valorise") incomplets.push({ poste: p.id, motif: "non-valorise" });
    for (const e of p.echeancier!) {
      const montant = l.etat === "valorise" && sens !== null ? l.montant * e.part : null;
      if (sens !== "entree") ajouter(sorties, e.periode, sens === null ? null : montant);
      if (sens !== "sortie") ajouter(entrees, e.periode, sens === null ? null : montant);
    }
  }
  let cumul: number | null = 0;
  const periodes = sorties.map((so, i): PeriodeFlux => {
    const en = entrees[i]!;
    const solde = so === null || en === null ? null : en - so;
    cumul = cumul === null || solde === null ? null : cumul + solde;
    return { periode: i, sorties: so, entrees: en, solde, cumul };
  });
  return { ok: true, pas, horizon, periodes, incomplets };
}
