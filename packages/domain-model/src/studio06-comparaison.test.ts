import { describe, expect, it } from "vitest";
import {
  comparerScenarios, controlerSensibilites, evaluerSensibilite,
} from "./studio06-comparaison.js";
import {
  FORMAT_ETUDE_ECONOMIQUE, lireEtudeEconomique, type EtudeEconomique, type PosteEconomique, type ScenarioEconomique,
  type Sensibilite, type ValeurEconomique,
} from "./studio06-etude.js";

// Valeurs artificielles de test (devise de test ISO XTS) : aucune n'est un prix, un taux ou un ratio réel.
const hyp = (valeur: number, unite: string): ValeurEconomique =>
  ({ etat: "hypothese", valeur, unite, justification: "Valeur de test", auteur: "recette" });
const manquante: ValeurEconomique = { etat: "manquante", motif: "devis non reçu" };
const unitaire = (id: string, q: number, pu: number, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement",
  valorisation: { mode: "unitaire", quantite: hyp(q, "m2"), prixUnitaire: hyp(pu, "XTS/m2") }, couverture: { relation: "autonome" }, ...extra,
});
const forfait = (id: string, montant: ValeurEconomique, extra: Partial<PosteEconomique> = {}): PosteEconomique => ({
  id, libelle: `Poste ${id}`, categorie: "investissement", valorisation: { mode: "forfait", montant }, couverture: { relation: "autonome" }, ...extra,
});
const scenario = (id: string, postes: PosteEconomique[]): ScenarioEconomique => ({ id, nom: id, revision: 1, programme: null, postes, hypotheses: [] });
const etude = (scenarios: ScenarioEconomique[], sensibilites?: Sensibilite[], devise: string | null = "XTS"): EtudeEconomique => ({
  format: FORMAT_ETUDE_ECONOMIQUE, question: "Comparer deux programmes", responsable: "recette", perimetre: "Test",
  usage: null, rattachement: { type: "autonome" },
  conventions: { devise, dateReference: "2026-12-20", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null },
  sources: [], scenarios, ...(sensibilites ? { sensibilites } : {}),
});
const plage = (extra: Partial<Sensibilite> = {}): Sensibilite => ({
  scenario: "A", poste: "p1", valeur: "prixUnitaire", unite: "XTS/m2", basse: 1800, haute: 2200, justification: "Écart entre deux devis de test", auteur: "recette", ...extra,
});

describe("comparaison de deux scénarios (ECO-L06)", () => {
  const A = scenario("A", [unitaire("p1", 1200, 2000), forfait("p2", manquante)]);
  const B = scenario("B", [unitaire("p1", 1080, 2000), forfait("p2", manquante), forfait("p5", hyp(150000, "XTS"))]);

  it("attribue chaque écart au poste et à la valeur qui le produisent", () => {
    const c = comparerScenarios(etude([A, B]), "A", "B")!;
    expect(c.totaux.investissement).toBe(2310000 - 2400000);
    expect(c.totaux.exploitation).toBeNull();
    expect(c.couverture).toBe(1);
    expect(c.postes.map((p) => [p.poste, p.ecart, p.origines])).toEqual([
      ["p1", -240000, [{ code: "quantite", de: { valeur: 1200, unite: "m2" }, a: { valeur: 1080, unite: "m2" } }]],
      ["p2", null, [{ code: "non-evalue-des-deux-cotes" }]],
      ["p5", 150000, [{ code: "present-compare-seulement" }]],
    ]);
  });

  it("n'affiche pas un poste identique et compte un poste exclu comme hors total", () => {
    const exclu = { couverture: { relation: "exclu" as const, motif: "hors périmètre" } };
    const c = comparerScenarios(etude([scenario("A", [unitaire("p1", 2, 3), unitaire("p2", 1, 10)]), scenario("B", [unitaire("p1", 2, 3), unitaire("p2", 1, 10, exclu)])]), "A", "B")!;
    expect(c.postes).toEqual([expect.objectContaining({ poste: "p2", ecart: -10, origines: [{ code: "couverture-differente" }] })]);
  });

  it("ne compare pas la couverture sans devise déclarée ; scénario inconnu : null", () => {
    const e = etude([A, B], undefined, null);
    expect(comparerScenarios(e, "A", "B")!.couverture).toBeNull();
    expect(comparerScenarios(e, "A", "Z")).toBeNull();
  });
});

describe("plages de sensibilité (ECO-L06)", () => {
  const A = scenario("A", [unitaire("p1", 1200, 2000), forfait("p2", manquante)]);

  it("valorise le scénario aux deux bornes", () => {
    const r = evaluerSensibilite(etude([A]), plage());
    expect(r).toEqual({ ok: true, resultat: { scenario: "A", categorie: "investissement", actuelle: 2000, basse: 2160000, haute: 2640000 } });
  });

  it("refuse une plage dont la valeur actuelle tombe hors des bornes, avec son motif", () => {
    expect(evaluerSensibilite(etude([A]), plage({ basse: 2100 }))).toEqual({ ok: false, refus: { code: "hors-bornes", actuelle: 2000 } });
    expect(evaluerSensibilite(etude([A]), plage({ basse: 2200, haute: 2200 }))).toEqual({ ok: false, refus: { code: "bornes-inversees" } });
    expect(evaluerSensibilite(etude([A]), plage({ poste: "p2", valeur: "montant" }))).toEqual({ ok: false, refus: { code: "valeur-non-numerique" } });
    expect(evaluerSensibilite(etude([A]), plage({ valeur: "montant" }))).toEqual({ ok: false, refus: { code: "valeur-non-numerique" } });
    expect(evaluerSensibilite(etude([A]), plage({ poste: "p9" }))).toEqual({ ok: false, refus: { code: "poste-inconnu" } });
    // Témoin : l'unité de la valeur visée a changé depuis la déclaration de la plage.
    expect(evaluerSensibilite(etude([A]), plage({ unite: "XTS/m3" })))
      .toEqual({ ok: false, refus: { code: "unite-differente", declaree: "XTS/m3", actuelle: "XTS/m2" } });
  });

  it("contrôle les plages d'une étude : doublon et valeur devenue hors bornes", () => {
    const e = etude([A], [plage(), plage({ basse: 1000 }), plage({ valeur: "quantite", unite: "m2", basse: 1300, haute: 1400 })]);
    expect(controlerSensibilites(e)).toEqual([
      { index: 1, refus: { code: "plage-en-double" } },
      { index: 2, refus: { code: "hors-bornes", actuelle: 1200 } },
    ]);
  });

  it("exige une justification ; une étude antérieure sans plage reste lisible", () => {
    expect(lireEtudeEconomique(etude([A], [plage({ justification: " " })])).ok).toBe(false);
    expect(lireEtudeEconomique(etude([A])).ok).toBe(true);
  });
});
