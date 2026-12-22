import { describe, expect, it } from "vitest";
import {
  comparerRevisions, comparerScenarios, comparerScenariosEntre, controlerSensibilites, evaluerSensibilite,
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

describe("comparaison de deux révisions d'une étude (Studio 06 · révisions)", () => {
  const A4 = scenario("A", [unitaire("p1", 1200, 2000), forfait("p2", hyp(310000, "XTS")), forfait("p3", manquante), unitaire("p4", 10, 5)]);
  const A7 = scenario("A", [unitaire("p1", 1200, 2100), forfait("p2", hyp(295000, "XTS")), forfait("p3", manquante), unitaire("p4", 10, 5), forfait("p6", hyp(400, "XTS"))]);
  const B = scenario("B", [unitaire("p1", 2, 3)]);
  const C = scenario("C", [unitaire("p1", 2, 3)]);
  const source = (id: string, revision: string) => ({ id, revision });

  it("apparie les scénarios par identifiant et attribue chaque écart à son poste", () => {
    const r4 = { ...etude([A4, B]), sources: [source("s1", "v1"), source("s2", "v3")] };
    const r7 = { ...etude([A7, C]), sources: [source("s1", "v2"), source("s3", "v1")] };
    const c = comparerRevisions(r4, r7);
    expect(c.memeDevise).toBe(true);
    expect(c.devise).toBe("XTS");
    expect(c.conventions).toEqual([]);
    expect(c.sources).toEqual({ ajoutees: [source("s3", "v1")], retirees: [source("s2", "v3")], changees: [{ id: "s1", de: "v1", a: "v2" }] });
    expect(c.scenarios.map((s) => [s.id, s.etat])).toEqual([["A", "compare"], ["B", "ancienne-seulement"], ["C", "actuelle-seulement"]]);
    const a = c.scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    expect(a.comparaison.postes.map((p) => [p.poste, p.ecart, p.origines.map((o) => o.code)])).toEqual([
      ["p1", 120000, ["prix-unitaire"]],
      ["p2", -15000, ["montant"]],
      ["p6", 400, ["present-compare-seulement"]],
    ]);
    // p3, identique et non évalué des deux côtés, et p4 ne changent pas.
    expect(a.inchanges).toBe(2);
    expect(a.ecartTotal).toBe(120000 - 15000 + 400);
    expect([c.postesChanges, c.postesInchanges]).toEqual([3, 2]);
  });

  it("un poste non évalué dans une seule révision rend l'écart total non évalué", () => {
    const A7manque = { ...A7, postes: A7.postes.map((p) => (p.id === "p4" ? forfait("p4", manquante) : p)) };
    const a = comparerRevisions(etude([A4]), etude([A7manque])).scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    expect(a.comparaison.postes.find((p) => p.poste === "p4")).toMatchObject({ ecart: null });
    expect(a.ecartTotal).toBeNull();
  });

  it("deux révisions identiques : aucun écart", () => {
    const meme = comparerRevisions(etude([A4, B]), etude([A4, B]));
    expect([meme.postesChanges, meme.postesInchanges, meme.conventions, meme.sources.ajoutees, meme.sources.retirees, meme.sources.changees])
      .toEqual([0, 5, [], [], [], []]);
    expect(meme.scenarios.every((s) => s.etat === "compare" && s.ecartTotal === 0 && s.comparaison.postes.length === 0)).toBe(true);
  });

  it("devise différente : conventions signalées, aucun écart de montant évalué, aucune conversion", () => {
    const c = comparerRevisions(etude([A4]), etude([A7], undefined, "XXX"));
    expect(c.conventions).toEqual([{ cle: "devise", de: "XTS", a: "XXX" }]);
    expect(c.memeDevise).toBe(false);
    expect(c.devise).toBeNull();
    const a = c.scenarios[0]!;
    if (a.etat !== "compare") throw new Error("A comparé");
    expect(a.ecartTotal).toBeNull();
    expect(a.comparaison.postes.every((p) => p.ecart === null)).toBe(true);
    expect(Object.values(a.comparaison.totaux).every((t) => t === null)).toBe(true);
    expect(a.comparaison.couverture).toBeNull();
    // Les origines restent lisibles : la cause de l'écart ne dépend pas de la devise.
    expect(a.comparaison.postes[0]!.origines).toContainEqual(expect.objectContaining({ code: "prix-unitaire" }));
  });

  it("devise non déclarée des deux côtés : écarts non évalués", () => {
    const c = comparerRevisions(etude([A4], undefined, null), etude([A7], undefined, null));
    expect(c.memeDevise).toBe(false);
    const a = c.scenarios[0]!;
    expect(a.etat === "compare" && a.ecartTotal).toBeNull();
  });

  it("autres conventions : de quoi à quoi", () => {
    const r7 = etude([A4]);
    const c = comparerRevisions(etude([A4]), { ...r7, conventions: { ...r7.conventions, dateReference: "2027-01-01", horizon: 25 } });
    expect(c.conventions).toEqual([{ cle: "dateReference", de: "2026-12-20", a: "2027-01-01" }, { cle: "horizon", de: null, a: 25 }]);
    expect(c.memeDevise).toBe(true);
  });

  it("comparerScenariosEntre sur une même étude rend exactement comparerScenarios", () => {
    const e = etude([A4, A7].map((s, i) => ({ ...s, id: i === 0 ? "X" : "Y" })));
    expect(comparerScenariosEntre(e, "X", e, "Y")).toEqual(comparerScenarios(e, "X", "Y"));
  });
});
