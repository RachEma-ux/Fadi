import { describe, expect, it } from "vitest";
import { comparerScenarios } from "./studio06-comparaison.js";
import { FORMAT_ETUDE_ECONOMIQUE, lireEtudeEconomique, type EtudeEconomique, type PosteEconomique, type ValeurEconomique } from "./studio06-etude.js";
import { controlerEcheancier, fluxScenario } from "./studio06-flux.js";

// Valeurs artificielles de test (devise de test ISO XTS) : aucune n'est un prix ou un taux réel.
const hyp = (valeur: number, unite: string): ValeurEconomique => ({ etat: "hypothese", valeur, unite, justification: "Test", auteur: "recette" });
const forfait = (id: string, montant: ValeurEconomique, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement", valorisation: { mode: "forfait", montant }, couverture: { relation: "autonome" }, ...extra,
});
const etude = (postes: PosteEconomique[], conventions: Partial<EtudeEconomique["conventions"]> = {}): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Q", responsable: "recette", perimetre: "P", usage: null, rattachement: { type: "autonome" },
  conventions: { devise: "XTS", dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: "annee", horizon: 3, ...conventions },
  sources: [], scenarios: [{ id: "A", nom: "A", revision: 1, programme: null, postes, hypotheses: [] }],
});
const travaux = forfait("p1", hyp(2400000, "XTS"), { echeancier: [{ periode: 0, part: 0.3 }, { periode: 1, part: 0.7 }] });
const cession = forfait("p3", hyp(3000000, "XTS"), { categorie: "recette", echeancier: [{ periode: 2, part: 0.4 }, { periode: 3, part: 0.6 }] });

describe("flux par période (ECO-L07)", () => {
  it("répartit chaque poste selon son échéancier, sorties et entrées séparées, cumul", () => {
    const f = fluxScenario(etude([travaux, cession]), "A");
    expect(f.ok && f.periodes.map((p) => [p.sorties, p.entrees, p.solde, p.cumul])).toEqual([
      [720000, 0, -720000, -720000], [1680000, 0, -1680000, -2400000], [0, 1200000, 1200000, -1200000], [0, 1800000, 1800000, 600000],
    ]);
  });

  it("exige le pas et l'horizon de Cadrer, sans valeur par défaut", () => {
    expect(fluxScenario(etude([travaux], { pas: null }), "A")).toEqual({ ok: false, motif: "pas-absent" });
    expect(fluxScenario(etude([travaux], { horizon: null }), "A")).toEqual({ ok: false, motif: "horizon-absent" });
    expect(fluxScenario(etude([travaux]), "Z")).toEqual({ ok: false, motif: "scenario-inconnu" });
  });

  it("un scénario sans poste compté n'a pas de flux à zéro : il n'est pas évalué (revue D #881)", () => {
    expect(fluxScenario(etude([]), "A")).toEqual({ ok: false, motif: "aucun-poste" });
    const exclu = forfait("p7", hyp(5, "XTS"), { couverture: { relation: "exclu", motif: "hors périmètre" } });
    expect(fluxScenario(etude([exclu]), "A")).toEqual({ ok: false, motif: "aucun-poste" });
  });

  it("rend non évaluées les périodes d'un poste manquant, et toutes celles d'un poste sans échéancier", () => {
    const manquant = forfait("p2", { etat: "manquante", motif: "devis non reçu" }, { echeancier: [{ periode: 0, part: 1 }] });
    const f = fluxScenario(etude([travaux, cession, manquant]), "A");
    expect(f.ok && f.incomplets).toEqual([{ poste: "p2", motif: "non-valorise" }]);
    expect(f.ok && f.periodes.map((p) => [p.sorties, p.entrees, p.solde, p.cumul])).toEqual([
      [null, 0, null, null], [1680000, 0, -1680000, null], [0, 1200000, 1200000, null], [0, 1800000, 1800000, null],
    ]);
    const sans = fluxScenario(etude([travaux, cession, forfait("p4", hyp(1, "XTS"))]), "A");
    expect(sans.ok && sans.incomplets).toEqual([{ poste: "p4", motif: "sans-echeancier" }]);
    expect(sans.ok && sans.periodes.every((p) => p.sorties === null && p.entrees !== null && p.solde === null)).toBe(true);
  });

  it("contrôle l'échéancier : somme des parts, doublon, horizon ; ajustement sans sens", () => {
    expect(controlerEcheancier([{ periode: 0, part: 0.5 }], 3)).toBe("echeancier-invalide");
    expect(controlerEcheancier([{ periode: 0, part: 0.5 }, { periode: 0, part: 0.5 }], 3)).toBe("echeancier-invalide");
    expect(controlerEcheancier([{ periode: 4, part: 1 }], 3)).toBe("hors-horizon");
    expect(controlerEcheancier([{ periode: 0, part: 0.1 }, { periode: 1, part: 0.2 }, { periode: 2, part: 0.7 }], 3)).toBeNull();
    const ajustement = forfait("p5", hyp(10, "XTS"), { categorie: "ajustement", echeancier: [{ periode: 1, part: 1 }] });
    const f = fluxScenario(etude([ajustement]), "A");
    expect(f.ok && f.incomplets).toEqual([{ poste: "p5", motif: "sens-absent" }]);
    const g = fluxScenario(etude([{ ...ajustement, sens: "entree" }]), "A");
    expect(g.ok && g.periodes[1]).toEqual({ periode: 1, sorties: 0, entrees: 10, solde: 10, cumul: 10 });
    expect(lireEtudeEconomique(etude([forfait("p", hyp(1, "XTS"), { echeancier: [{ periode: 0, part: 0 }] })])).ok).toBe(false);
  });

  it("un poste couvert n'entre pas dans les flux ; un calendrier différent est une origine d'écart (ECO-A21)", () => {
    const couvert = forfait("p6", hyp(5, "XTS"), { couverture: { relation: "exclu", motif: "hors périmètre" } });
    const f = fluxScenario(etude([travaux, couvert]), "A");
    expect(f.ok && f.incomplets).toEqual([]);
    const e = etude([travaux]);
    e.scenarios.push({ ...e.scenarios[0]!, id: "B", nom: "B", postes: [{ ...travaux, echeancier: [{ periode: 0, part: 1 }] }] });
    expect(comparerScenarios(e, "A", "B")!.postes).toEqual([expect.objectContaining({ poste: "p1", ecart: 0, origines: [{ code: "calendrier" }] })]);
  });

  it("l'ordre de saisie des échéances ne crée pas de faux écart de calendrier (relecture ECO-L07)", () => {
    const e = etude([travaux]);
    e.scenarios.push({ ...e.scenarios[0]!, id: "B", nom: "B", postes: [{ ...travaux, echeancier: [...travaux.echeancier!].reverse() }] });
    expect(comparerScenarios(e, "A", "B")!.postes).toEqual([]);
  });
});
