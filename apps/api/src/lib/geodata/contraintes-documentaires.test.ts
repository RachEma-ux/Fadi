import { describe, expect, it } from "vitest";
import { dateCivile, lireConstat } from "./contraintes-documentaires.js";

const fiche = {
  studio05_nature: "clause",
  document: "Document de recette",
  repere_document: "Article X",
  constat: "Prescription de recette",
  juridiction: "Périmètre synthétique",
  debut_validite: "2024-02-29",
  fin_validite: "2024-10-01",
  non_compensable: true,
};

describe("dates civiles", () => {
  it("accepte un 29 février bissextile au format canonique", () => {
    expect(dateCivile(fiche.debut_validite)).toBe(true);
  });

  it.each(["2023-02-29", "2024-09-31", "2024-2-29", "2024-02-29T00:00:00Z", " 2024-02-29", null, 20240229])(
    "refuse la date invalide %s",
    (date) => expect(dateCivile(date)).toBe(false),
  );
});

describe("lecture documentaire datée", () => {
  it("conserve la clause et sa portée exacte aux deux bornes incluses", () => {
    for (const date of [fiche.debut_validite, fiche.fin_validite]) {
      expect(lireConstat(fiche, "regles", date)).toEqual({
        nature: "clause",
        document: fiche.document,
        repere: fiche.repere_document,
        constat: fiche.constat,
        juridiction: fiche.juridiction,
        debut: fiche.debut_validite,
        fin: fiche.fin_validite,
        scenario: null,
        nonCompensable: true,
      });
    }
  });

  it.each(["2024-02-28", "2024-10-02", "2024-09-31"])("refuse la date hors portée %s", (date) => {
    expect(lireConstat(fiche, "regles", date)).toBeNull();
  });

  it("accepte une fin absente et exige une date civile lorsque la source la renseigne", () => {
    expect(lireConstat({ ...fiche, fin_validite: undefined }, "regles", "2024-11-01")?.fin).toBeNull();
    expect(lireConstat({ ...fiche, fin_validite: "2024-11-31" }, "regles", fiche.debut_validite)).toBeNull();
  });

  it.each(["document", "repere_document", "constat", "juridiction", "debut_validite"])(
    "exige le champ documentaire %s",
    (champ) => {
      expect(lireConstat({ ...fiche, [champ]: null }, "regles", fiche.debut_validite)).toBeNull();
      expect(lireConstat({ ...fiche, [champ]: "  " }, "regles", fiche.debut_validite)).toBeNull();
    },
  );

  it("ne déduit pas la dureté d’une clause et préserve un booléen faux", () => {
    expect(lireConstat({ ...fiche, non_compensable: undefined }, "regles", fiche.debut_validite)?.nonCompensable).toBeNull();
    expect(lireConstat({ ...fiche, non_compensable: false }, "regles", fiche.debut_validite)?.nonCompensable).toBe(false);
  });

  it.each(["true", "false"])("refuse le booléen textuel %s", (dure) => {
    expect(lireConstat({ ...fiche, non_compensable: dure }, "regles", fiche.debut_validite)).toBeNull();
  });

  it.each(["eau", "risque"])("exige un scénario source pour %s et sépare les familles", (nature) => {
    const lecture = { ...fiche, studio05_nature: nature, scenario_source: "Scénario de recette" };
    expect(lireConstat({ ...lecture, scenario_source: undefined }, "eau-risques", fiche.debut_validite)).toBeNull();
    expect(lireConstat(lecture, "eau-risques", fiche.debut_validite)).toMatchObject({
      nature,
      scenario: lecture.scenario_source,
    });
    expect(lireConstat(lecture, "regles", fiche.debut_validite)).toBeNull();
    expect(lireConstat({ ...fiche, scenario_source: lecture.scenario_source }, "eau-risques", fiche.debut_validite)).toBeNull();
  });
});
