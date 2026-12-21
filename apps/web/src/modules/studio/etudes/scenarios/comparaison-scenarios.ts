import type { ProgrammeView } from "../../../../lib/api";
import { evaluerScenario, nombreHypothese, type HypothesesScenario, type PeriodeScenario } from "../scenario-economique";

export interface SaisieExploratoire {
  readonly nom: string;
  readonly usage: string;
  readonly objectif: string;
  readonly emprise: string;
  readonly devise: string;
  readonly periode: PeriodeScenario | "";
  readonly taux: string;
  readonly flux: readonly string[];
}

export const scenarioVide = (): SaisieExploratoire => ({
  nom: "", usage: "", objectif: "", emprise: "", devise: "", periode: "", taux: "", flux: ["", ""],
});

/** Limite d'emprise déjà qualifiée. Une surface cadastrale ou une cible de programme n'est pas une limite. */
export interface CritereSite {
  readonly nature: string;
  readonly unite: string;
  readonly maximum: number;
  readonly source: string;
  readonly revision: string;
  readonly qualifie: boolean;
}

export type CompatibiliteSite =
  | { readonly etat: "non-evaluee"; readonly motif: "limite" | "emprise" | "incomparable" }
  | { readonly etat: "compatible" | "incompatible"; readonly critere: CritereSite };

export function comparerEmprise(emprise: number | null, critere: CritereSite | null): CompatibiliteSite {
  if (emprise === null || !Number.isFinite(emprise) || emprise < 0) return { etat: "non-evaluee", motif: "emprise" };
  if (!critere?.qualifie || !critere.source.trim() || !critere.revision.trim() ||
      !Number.isFinite(critere.maximum) || critere.maximum < 0) return { etat: "non-evaluee", motif: "limite" };
  if (critere.nature !== "emprise-au-sol-maximale" || critere.unite !== "m2") return { etat: "non-evaluee", motif: "incomparable" };
  return { etat: emprise <= critere.maximum ? "compatible" : "incompatible", critere };
}

function evaluer(saisie: SaisieExploratoire, critere: CritereSite | null) {
  const finance: HypothesesScenario = {
    devise: saisie.devise.trim().toUpperCase(), periode: saisie.periode || null,
    tauxPourcent: nombreHypothese(saisie.taux), flux: saisie.flux.map(nombreHypothese),
  };
  const empriseLue = nombreHypothese(saisie.emprise);
  const emprise = empriseLue !== null && empriseLue >= 0 ? empriseLue : null;
  return { saisie, finance, emprise, site: comparerEmprise(emprise, critere), ...evaluerScenario(finance) };
}

function ecartFini(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  const ecart = b - a;
  return Number.isFinite(ecart) ? ecart : null;
}

/** B − A ; n'infère pas de résultat opérationnel ni de recommandation. */
export function comparerScenarios(a: SaisieExploratoire, b: SaisieExploratoire, critere: CritereSite | null) {
  const gauche = evaluer(a, critere), droite = evaluer(b, critere);
  const f = gauche.finance, g = droite.finance;
  const cadreCommun = /^[A-Z]{3}$/.test(f.devise) && f.devise === g.devise && f.periode !== null && f.periode === g.periode &&
    f.flux.length === g.flux.length && f.tauxPourcent !== null && f.tauxPourcent > -100 && f.tauxPourcent === g.tauxPourcent;
  return {
    gauche, droite, cadreCommun,
    ecartVan: cadreCommun ? ecartFini(gauche.van, droite.van) : null,
    ecartTri: cadreCommun ? ecartFini(gauche.triPourcent, droite.triPourcent) : null,
  };
}

export type ProvenanceProgramme =
  | { readonly type: "referentiel" | "reglage" }
  | { readonly type: "exemple" | "cas"; readonly titre: string | null; readonly revision: number | null; readonly aReexaminer: boolean };

/** Distinguer l'origine sans assimiler un réglage ou un cas stocké à une approbation. */
export function provenanceProgramme(vue: Pick<ProgrammeView, "programmeCase" | "repartition" | "resolvedExample">): ProvenanceProgramme {
  const cas = vue.programmeCase;
  if (vue.resolvedExample || cas?.readOnly) return { type: "exemple", titre: cas?.title ?? null, revision: cas?.revision ?? null, aReexaminer: false };
  if (cas) return { type: "cas", titre: cas.title, revision: cas.revision, aReexaminer: cas.decisionReview?.required === true };
  return { type: vue.repartition.stored ? "reglage" : "referentiel" };
}
