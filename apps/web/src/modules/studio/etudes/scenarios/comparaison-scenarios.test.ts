import { describe, expect, it } from "vitest";
import type { ProgrammeView } from "../../../../lib/api";
import { comparerEmprise, comparerScenarios, provenanceProgramme, scenarioVide, type CritereSite, type SaisieExploratoire } from "./comparaison-scenarios";

const a: SaisieExploratoire = { ...scenarioVide(), emprise: "300", devise: "mad", periode: "annee", taux: "0", flux: ["-100", "110"] };
const b: SaisieExploratoire = { ...a, emprise: "340", flux: ["-100", "120"] };
const limite: CritereSite = { nature: "emprise-au-sol-maximale", unite: "m2", maximum: 330, qualifie: true, source: "Fixture", revision: "7" };

describe("comparaison S03", () => {
  it("conserve A et B distincts, calcule prix et points dans un cadre commun, n'écrit rien", () => {
    Object.freeze(a.flux); Object.freeze(a); Object.freeze(limite);
    const resultat = comparerScenarios(a, b, limite);
    expect(resultat.gauche.van).toBe(10);
    expect(resultat.droite.van).toBe(20);
    expect(resultat.gauche.triPourcent).toBeCloseTo(10);
    expect(resultat.droite.triPourcent).toBeCloseTo(20);
    expect(resultat.ecartVan).toBe(10);
    expect(resultat.ecartTri).toBeCloseTo(10);
    expect(resultat.gauche.site).toEqual({ etat: "compatible", critere: limite });
    expect(resultat.droite.site).toEqual({ etat: "incompatible", critere: limite });
  });

  it.each([
    ["devise", { devise: "CHF" }],
    ["période", { periode: "mois" }],
    ["horizon", { flux: ["-100", "120", "0"] }],
    ["taux", { taux: "1" }],
    ["convention incomplète", { taux: "" }],
  ] as const)("ne rapproche pas des cadres différents : %s", (_nom, change) => {
    expect(comparerScenarios(a, { ...b, ...change }, limite)).toMatchObject({
      cadreCommun: false, ecartVan: null, ecartTri: null,
    });
  });

  it("un flux vidé retire les résultats, mais 0 explicite reste calculable", () => {
    expect(comparerScenarios(a, { ...b, flux: ["-100", ""] }, limite)).toMatchObject({
      droite: { van: null, triPourcent: null }, ecartVan: null, ecartTri: null,
    });
    expect(comparerScenarios(a, { ...b, flux: ["-100", "0"], emprise: "0" }, limite)).toMatchObject({
      droite: { van: -100, emprise: 0, site: { etat: "compatible" } }, ecartVan: -110,
    });
  });

  it("ne se substitue pas à la limite disparue, compare à la bonne nature, unité et provenance", () => {
    expect(comparerScenarios(a, b, null)).toMatchObject({
      gauche: { site: { etat: "non-evaluee", motif: "limite" } },
      droite: { site: { etat: "non-evaluee", motif: "limite" } },
    });
    expect(comparerEmprise(300, { ...limite, nature: "superficie-cadastrale" })).toEqual({ etat: "non-evaluee", motif: "incomparable" });
    expect(comparerEmprise(300, { ...limite, unite: "ha" })).toEqual({ etat: "non-evaluee", motif: "incomparable" });
    expect(comparerEmprise(300, { ...limite, revision: "" })).toEqual({ etat: "non-evaluee", motif: "limite" });
    expect(comparerEmprise(300, { ...limite, qualifie: false })).toEqual({ etat: "non-evaluee", motif: "limite" });
    expect(comparerEmprise(null, limite)).toEqual({ etat: "non-evaluee", motif: "emprise" });
    expect(comparerEmprise(330, limite).etat).toBe("compatible");
  });

  it("n’affiche aucun écart infini même quand les deux VAN sont finies", () => {
    const gros = "9" + "0".repeat(307);
    expect(comparerScenarios({ ...a, flux: ["-" + gros, "0"] }, { ...b, flux: [gros, "0"] }, null).ecartVan).toBeNull();
  });
});

describe("provenance du programme natif", () => {
  const repartition: ProgrammeView["repartition"] = { type: "bureaux", baseArea: 330, mode: "cible", custom: {}, components: [], stored: false };
  const cas: NonNullable<ProgrammeView["programmeCase"]> = {
    title: "Cas t", scenarioLabel: "Cas test", revision: 7, users: null, spaceCount: 0,
    sums: { principal: 0, circulation: 0, technique: 0, sanitaires: 0, convivialite: 0, supportAutres: 0, parois: 0, support: 0, programme: 0, total: 0 },
  };
  it("un référentiel n’est pas un réglage, un réglage n’est pas une approbation", () => {
    expect(provenanceProgramme({ repartition, resolvedExample: false, programmeCase: null })).toEqual({ type: "referentiel" });
    expect(provenanceProgramme({ repartition: { ...repartition, stored: true }, resolvedExample: false, programmeCase: null })).toEqual({ type: "reglage" });
  });
  it("un cas chargé n’est pas un exemple et garde le statut de décision à réexaminer", () => {
    expect(provenanceProgramme({ repartition, resolvedExample: false, programmeCase: {
      ...cas, decisionReview: { required: true, reason: "Version modifiée", at: "2026-12-07T00:00:00.000Z" },
    } })).toEqual({ type: "cas", titre: cas.title, revision: 7, aReexaminer: true });
    expect(provenanceProgramme({ repartition, resolvedExample: true, programmeCase: cas })).toEqual({ type: "exemple", titre: cas.title, revision: 7, aReexaminer: false });
    expect(provenanceProgramme({ repartition, resolvedExample: false, programmeCase: { ...cas, readOnly: true, revision: null } })).toMatchObject({ type: "exemple", revision: null });
  });
});
