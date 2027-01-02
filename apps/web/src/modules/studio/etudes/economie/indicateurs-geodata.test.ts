import { describe, expect, it } from "vitest";
import { controlerDiagnostic, diagnosticVide, DiagnosticTerritorialSchema, type DiagnosticTerritorial } from "@parcours/domain-model";
import {
  dejaRepris, filtrerIndicateurs, lignesReprises, lireUnites, lireValeurs, manques, nomNouveauTerritoire, reprendre, saisieGeoData, territoireDeUnite, type IndicateurLu, type SaisieGeoData,
} from "./indicateurs-geodata";

const source = { id: "v1", revision: "e1", titre: "Source témoin" };
const couche = { id: "c1", titre: "Communes" };
const lu = (id: string, valeur: number | null, periode: string | null = "2024"): IndicateurLu =>
  ({ id, titre: `Indicateur ${id}`, unite: "u", periode, valeur, motifAbsence: valeur === null ? "non-publiee" : null });
const lus = [lu("a", 0), lu("b", 12), lu("c", null), lu("d", 3, null)];
const saisie = (lignes: SaisieGeoData["lignes"]): SaisieGeoData =>
  ({ ...saisieGeoData([source]), couche: "c1", unite: { code: "01", nom: "Commune témoin" }, lignes });
const reprise = (d: DiagnosticTerritorial, s: SaisieGeoData) => reprendre(d, s, lus, source, couche, "2026-12-25");

describe("STU-369, reprise d'indicateurs GeoData", () => {
  it("ne coche ni ne qualifie rien, et propose la source seulement quand elle est la seule", () => {
    expect(saisieGeoData([source])).toMatchObject({ source: "v1", unite: null, lignes: {} });
    expect(saisieGeoData([source, { id: "v2", revision: "e2" }]).source).toBe("");
  });

  it("reprend une valeur nulle comme zéro mesuré, avec sa source, sa période et sa lecture", () => {
    const d = reprise(diagnosticVide(), saisie({ a: { nature: "effectif", periode: "" } }));
    expect(d.territoires).toEqual([{ id: "t1", nom: "Commune témoin", role: "unite-statistique", decoupage: "Communes" }]);
    expect(d.indicateurs).toEqual([{
      id: "i1", definition: "Indicateur a", territoire: "t1", periode: "2024", nature: "effectif",
      valeur: { etat: "observee", valeur: 0, unite: "u", source, periode: "2024" }, geodata: { couche: "c1", indicateur: "a", code: "01", lu: "2026-12-25" },
    }]);
    expect(DiagnosticTerritorialSchema.parse(d)).toEqual(d);
    expect(controlerDiagnostic(d, [], ["v1"])).toEqual([]);
  });

  it("ne reprend rien tant qu'une nature ou une période non publiée manque", () => {
    const s = saisie({ b: { nature: "", periode: "" }, d: { nature: "taux", periode: " " } });
    expect(manques(s, lignesReprises(s, lus, diagnosticVide()))).toEqual([{ indicateur: "b", champ: "nature" }, { indicateur: "d", champ: "periode" }]);
    expect(reprise(diagnosticVide(), s)).toEqual(diagnosticVide());
    const complete = saisie({ b: { nature: "effectif", periode: "" }, d: { nature: "taux", periode: "2023" } });
    expect(reprise(diagnosticVide(), complete).indicateurs.map((i) => i.periode)).toEqual(["2024", "2023"]);
  });

  it("n'accepte jamais une valeur absente, même cochée", () => {
    const s = saisie({ c: { nature: "effectif", periode: "" } });
    expect(lignesReprises(s, lus, diagnosticVide())).toEqual([]);
    expect(reprise(diagnosticVide(), s)).toEqual(diagnosticVide());
  });

  it("réemploie le territoire de l'unité et ne reprend pas deux fois le même indicateur", () => {
    const un = reprise(diagnosticVide(), saisie({ a: { nature: "effectif", periode: "" } }));
    expect(dejaRepris(un, "v1", "c1", "01", "a")).toBe(true);
    const deux = reprise(un, saisie({ a: { nature: "part", periode: "" }, b: { nature: "effectif", periode: "" } }));
    expect(deux.territoires).toHaveLength(1);
    expect(deux.indicateurs.map((i) => [i.id, i.definition, i.territoire])).toEqual([["i1", "Indicateur a", "t1"], ["i2", "Indicateur b", "t1"]]);
  });

  it("ne confond pas deux unités de même nom : le second territoire porte son code", () => {
    const ligne = { a: { nature: "effectif", periode: "" } } as const;
    const premier = reprise(diagnosticVide(), saisie(ligne));
    const autre = { code: "02", nom: "Commune témoin" };
    expect(territoireDeUnite(premier, autre, couche.titre)).toBeUndefined();
    expect(nomNouveauTerritoire(premier, autre)).toBe("Commune témoin (02)");
    const deux = reprise(premier, { ...saisie(ligne), unite: autre });
    expect(deux.territoires.map((t) => [t.id, t.nom])).toEqual([["t1", "Commune témoin"], ["t2", "Commune témoin (02)"]]);
    expect(deux.indicateurs.map((i) => [i.territoire, i.geodata?.code])).toEqual([["t1", "01"], ["t2", "02"]]);
    // Chaque unité retrouve ensuite le sien.
    expect([territoireDeUnite(deux, { code: "01", nom: "Commune témoin" }, couche.titre)?.id, territoireDeUnite(deux, autre, couche.titre)?.id]).toEqual(["t1", "t2"]);
  });

  it("garde une ligne cochée visible quand la recherche change", () => {
    expect(filtrerIndicateurs(lus, "INDICATEUR B", { a: { nature: "", periode: "" } }).map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("refuse entière une réponse illisible", () => {
    const ligne = { id: "a", titre: "A", unite: "u", periode: null, valeur: null, motifAbsence: null };
    expect(() => lireValeurs({ indicateurs: [ligne] })).toThrow();
    expect(() => lireValeurs({ indicateurs: [{ ...ligne, valeur: 1, motifAbsence: "non-publiee" }] })).toThrow();
    expect(lireValeurs({ publieeLe: null, indicateurs: [{ ...ligne, valeur: 0 }] }).indicateurs[0]!.valeur).toBe(0);
    expect(() => lireUnites({ couches: [{}], unites: [] })).toThrow();
  });
});
