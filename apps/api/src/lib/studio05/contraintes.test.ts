import { describe, expect, it } from "vitest";
import { dateCivile, lireConstat } from "./contraintes.js";

const fiche = { studio05_nature: "clause", document: "Document de recette", repere_document: "Article X",
  constat: "Prescription de recette", juridiction: "Périmètre synthétique", debut_validite: "2024-02-29",
  fin_validite: "2024-10-01", non_compensable: true };
describe("lecture documentaire datée", () => {
  it("conserve la clause, sa portée et la contrainte explicite aux deux bornes incluses", () => {
    for (const d of [fiche.debut_validite, fiche.fin_validite])
      expect(lireConstat(fiche, "regles", d)).toMatchObject({ repere: "Article X", nonCompensable: true, juridiction: fiche.juridiction });
  });
  it.each(["2024-02-28","2024-10-02","2024-09-31"])("refuse la date hors portée %s", d => {
    expect(lireConstat(fiche, "regles", d)).toBeNull();
  });
  it.each(["document","repere_document","constat","juridiction","debut_validite"])("exige %s", k => {
    expect(lireConstat({ ...fiche, [k]: null }, "regles", fiche.debut_validite)).toBeNull();
  });
  it("ne déduit jamais la dureté et rejette les booléens textuels", () => {
    expect(lireConstat({ ...fiche, non_compensable: undefined }, "regles", fiche.debut_validite)?.nonCompensable).toBeNull();
    expect(lireConstat({ ...fiche, non_compensable: "false" }, "regles", fiche.debut_validite)).toBeNull();
  });
  it("une donnée hydrologique requiert un scénario source et reste distincte des clauses", () => {
    const eau = { ...fiche, studio05_nature: "eau" };
    expect(lireConstat(eau,"eau-risques",fiche.debut_validite)).toBeNull();
    expect(lireConstat({ ...eau, scenario_source: "Débit de recette" },"eau-risques",fiche.debut_validite)?.scenario).toBe("Débit de recette");
    expect(lireConstat(eau,"regles",fiche.debut_validite)).toBeNull();
  });
  it("rejette le 29 février hors année bissextile", () => expect(dateCivile("2023-02-29")).toBe(false));
});
