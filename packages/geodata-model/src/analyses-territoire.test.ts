import { describe, expect, it } from "vitest";
import { FORME_ANALYSE, nonEvalue, rubrique, rubriquesProuvees, type ResultatAnalyse, type SourceAnalyse } from "./analyses-territoire.js";

const source: SourceAnalyse = { nom: "Relief", edition: "2", publieeLe: "2026-12-01T00:00:00.000Z", version: "v1", empreinte: "a".repeat(64), periode: null, licence: "Licence", attribution: "Producteur" };
const resultat = (x: Partial<ResultatAnalyse> = {}): ResultatAnalyse => ({
  forme: FORME_ANALYSE, analyse: "topographie", mention: null, methode: { id: "m", version: "1" },
  portee: { genre: "zone", id: "z", revision: 1 }, rubriques: [rubrique("minimum", 0, "m", [source], "absente")], ...x,
});

describe("résultat d'une analyse", () => {
  it("garde le zéro et refuse une valeur absente, vide ou non finie", () => {
    expect(rubrique("x", 0, "m", [source], "absente")).toMatchObject({ etat: "évalué", valeur: 0, motif: null });
    for (const v of [null, NaN, Infinity, " "]) expect(rubrique("x", v, "m", [source], "absente")).toEqual(nonEvalue("x", "absente", [], "m"));
  });

  it("ne prouve rien sans méthode, sans portée ou sans source complète", () => {
    expect(rubriquesProuvees(resultat())).toHaveLength(1);
    const sources = [[], [{ ...source, licence: " " }], [{ ...source, empreinte: "A" }], [source, { ...source, attribution: "" }], [{ ...source, nom: "" }], [{ ...source, publieeLe: "" }]];
    for (const r of [resultat({ methode: null }), resultat({ methode: { id: "m", version: "" } }), resultat({ portee: null }),
      resultat({ rubriques: [nonEvalue("x", "motif")] }), ...sources.map((s) => resultat({ rubriques: [rubrique("x", 1, "m", s, "absente")] }))]) {
      expect(rubriquesProuvees(r)).toEqual([]);
    }
  });
});
