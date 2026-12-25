import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { controlerDiagnostic, DiagnosticTerritorialSchema, diagnosticVide, evaluerAgregation } from "@parcours/domain-model";
import { lireDroits, MOTIFS_REFUS_POPULATION, NIVEAUX_POPULATION, type JeuPopulation, type UnitePopulation } from "@parcours/geodata-model";
import en from "../../../../lib/i18n/en.json";
import { MESSAGES_POPULATION } from "./messages";
import { rubriquesEtude } from "./DonneesEtude";
import { PopulationEtude, ResultatPopulation } from "./PopulationEtude";
import { dejaReprise, lireRecherche, reprendrePopulation, sourceDeUnite } from "./population";

// Unités et effectifs de recette : aucune valeur réelle.
const jeu = (niveau: JeuPopulation["niveau"], id: string, x: Partial<JeuPopulation> = {}): JeuPopulation => ({
  cle: `jeu-${id}`, nature: "population-legale", niveau, etat: "publie", motif: null, usage: null, registre: null,
  source: { id, revision: "e1", titre: "Recensement de recette", fournisseur: "Producteur", version: "Édition 1", periode: "Recensement T", licence: "Licence", attribution: "Attribution", droits: lireDroits({ stockage: "autorise" }) },
  ...x,
});
const jeux = [jeu("royaume", "v0"), jeu("regions", "v1"), jeu("communes", "v3")];
const royaume = { niveau: "royaume" as const, code: "R", nom: "Royaume témoin" };
const region = { niveau: "regions" as const, code: "01", nom: "Région témoin" };
const unite = (x: Partial<UnitePopulation>): UnitePopulation => ({
  niveau: "communes", code: "0101", nom: "Commune témoin", ancetres: [region, royaume], population: 120, motifAbsence: null,
  periode: "Recensement T", unite: "personnes", definition: "Population légale", versionId: "v3", ...x,
});
const A = unite({}), B = unite({ code: "0102", nom: "Commune voisine", population: 0 });
const REG = unite({ ...region, ancetres: [royaume], population: 500, versionId: "v1" });
const reprendre = (...unites: UnitePopulation[]) => unites.reduce((d, u) => reprendrePopulation(d, u, sourceDeUnite(u, jeux)), diagnosticVide());

describe("PLA-151 : population reprise dans l'étude", () => {
  it("ajoute l'unité, celles qui la contiennent et l'indicateur observé avec sa source", () => {
    const d = reprendre(A);
    expect(DiagnosticTerritorialSchema.parse(d)).toEqual(d);
    expect(controlerDiagnostic(d, [], ["v3"])).toEqual([]);
    expect(d.territoires.map((t) => [t.nom, t.inclusDans ?? null])).toEqual([
      ["Commune témoin", "population-regions-01"], ["Région témoin", "population-royaume-R"], ["Royaume témoin", null],
    ]);
    expect(d.indicateurs).toEqual([{
      id: expect.any(String), definition: "Population légale", territoire: "population-communes-0101", periode: "Recensement T", nature: "effectif",
      valeur: { etat: "observee", valeur: 120, unite: "personnes", periode: "Recensement T", source: { id: "v3", revision: "e1", titre: "Recensement de recette" } },
    }]);
    expect(rubriquesEtude(d)[0]!.declaree).not.toBeNull();
  });

  it("une somme compte deux communes, zéro compris, mais jamais une commune et sa région, dans les deux ordres", () => {
    const somme = (...unites: UnitePopulation[]) => {
      const d = reprendre(...unites);
      return evaluerAgregation(d, { id: "a", nom: "Somme", methode: "somme", indicateurs: d.indicateurs.map((i) => i.id) });
    };
    expect(somme(A, B)).toMatchObject({ ok: true, valeur: 120 });
    expect(somme(A, REG)).toMatchObject({ ok: false, motif: "territoires-non-disjoints" });
    expect(somme(REG, A)).toMatchObject({ ok: false, motif: "territoires-non-disjoints" });
  });

  it("ne reprend ni deux fois, ni une valeur absente, ni une unité sans source publiée", () => {
    const d = reprendre(A);
    expect(dejaReprise(d, A)).toBe(true);
    expect(reprendre(A, A)).toEqual(d);
    expect(reprendre(unite({ population: null, motifAbsence: "non-publiee" }))).toEqual(diagnosticVide());
    expect(reprendre(unite({ versionId: "inconnue" }))).toEqual(diagnosticVide());
  });

  it("lit une réponse prudemment : un effectif illisible devient absent", () => {
    const r = lireRecherche({ jeux, unites: [A, { ...A, population: 1.5 }, { ...A, population: -1 }, { code: "x" }], tronque: true });
    expect(r.unites.map((u) => [u.population, u.motifAbsence])).toEqual([[120, null], [null, "non-evaluee"], [null, "non-evaluee"]]);
    expect(r.tronque).toBe(true);
    expect(r.couverture).toEqual({ sansContour: null, trouvees: [] });
    expect(lireRecherche({ jeux, unites: [], tronque: false, couverture: { sansContour: 3, trouvees: [{ code: "1", nom: "N", parent: "" }, { nom: 1 }] } }).couverture)
      .toEqual({ sansContour: 3, trouvees: [{ code: "1", nom: "N", parent: null }] });
    expect(() => lireRecherche({ error: "x" })).toThrow();
  });

  it("affiche le motif d'une absence et d'un refus, et ne propose pas l'estimation à la reprise", () => {
    const html = renderToStaticMarkup(createElement(ResultatPopulation, {
      r: {
        jeux: [...jeux, jeu(null, "v9", { nature: "estimation" }), jeu(null, "g", { cle: "GL-GHSL", nature: "estimation", etat: "refuse", motif: "qualification-requise", source: null })],
        unites: [A, unite({ code: "0103", population: null, motifAbsence: "non-appariee" })], tronque: false,
        couverture: { sansContour: 16, trouvees: [{ code: "0109", nom: "Commune sans contour", parent: null }] },
      }, diagnostic: reprendre(A), reprendre: vi.fn(), occupe: false,
    }));
    expect(html).toContain(MESSAGES_POPULATION.dejaReprise);
    expect(html).toContain("Unité non appariée");
    expect(html).toContain("data-studio-population-estimation");
    expect(html).toContain('data-studio-population-refus="GL-GHSL"');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    // Commune du nom cherché sans contour : montrée, jamais à reprendre ; nombre des communes absentes sous les résultats.
    expect(html).toContain('data-studio-population-sans-contour="0109"');
    expect(html).not.toContain('data-studio-population-reprendre="0109"');
    expect(html).toContain('data-studio-population-couverture="16"');
    const ferme = renderToStaticMarkup(createElement(PopulationEtude, { diagnostic: diagnosticVide(), reprendre: vi.fn(), occupe: false }));
    expect(ferme).not.toContain("role=");
  });

  it("chaque texte a sa traduction anglaise", () => {
    const { decoupage: _enregistre, ...affiches } = MESSAGES_POPULATION;
    for (const t of [...Object.values(affiches), ...Object.values(NIVEAUX_POPULATION), ...Object.values(MOTIFS_REFUS_POPULATION)]) expect(en, t).toHaveProperty([t]);
  });
});
