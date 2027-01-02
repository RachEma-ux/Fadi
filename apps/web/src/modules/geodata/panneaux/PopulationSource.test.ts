import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireDroits, type JeuPopulation, type RapprochementPopulation } from "@parcours/geodata-model";
import { ComparaisonNiveaux, CouverturePopulation, EstimationPoint, JeuxPopulation, UnitesPopulation } from "./PopulationSource";

const html = (e: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(e).replace(/[\u202f\u00a0]/g, " ");
const publie: JeuPopulation = {
  cle: "jeu-temoin", nature: "population-legale", niveau: "communes", etat: "publie", motif: null, usage: null, registre: null,
  source: { id: "v", revision: "e", titre: "T", fournisseur: "Producteur témoin", version: "Édition 1", periode: null, licence: "Licence témoin", attribution: "Attribution témoin", droits: lireDroits({}) },
};
const effectif = (n: number | null) => ({ versionId: "v", unites: 2, absences: n === null ? 1 : 0, effectif: n });
const rapprochement: RapprochementPopulation = {
  etat: "publie", periode: "T", niveaux: { royaume: effectif(100), regions: effectif(100), provinces: effectif(100), communes: effectif(82) },
  concordance: true, ecartCommunes: 18, couvertureCommunes: 0.82,
};

describe("vue Population de l'onglet Source", () => {
  it("montre la source d'un jeu publié et le motif d'un jeu refusé", () => {
    const r = html(createElement(JeuxPopulation, { jeux: [publie, { ...publie, cle: "x", etat: "refuse", motif: "usage-non-autorise", usage: "calcul", source: null }] }));
    for (const t of ["Producteur témoin", "Licence témoin", "Attribution témoin", "Droit d&#x27;usage non qualifié", "Calcul"]) expect(r).toContain(t);
    expect(r.match(/data-etat="publie"/g)).toHaveLength(1);
  });
  it("dit l'écart des communes sans le répartir, et une somme incomplète n'est pas zéro", () => {
    expect(html(createElement(ComparaisonNiveaux, { r: rapprochement }))).toContain("non réparti");
    const manque = html(createElement(ComparaisonNiveaux, { r: { ...rapprochement, concordance: null, ecartCommunes: null, niveaux: { ...rapprochement.niveaux, regions: effectif(null) } } }));
    expect(manque).toContain("Somme non évaluée");
    expect(manque).toContain("Concordance non évaluée.");
    expect(manque).toContain("Écart entre le Royaume et la somme des communes : non évalué.");
    expect(html(createElement(ComparaisonNiveaux, { r: { etat: "refuse", motif: "niveau-manquant" } }))).toContain("quatre niveaux");
  });
  it("distingue zéro, absence et estimation", () => {
    const u = { niveau: "communes" as const, code: "1", nom: "Témoin", ancetres: [], population: 0, motifAbsence: null, periode: "T", unite: "personnes", definition: "Population légale", versionId: "v" };
    const r = html(createElement(UnitesPopulation, { unites: [u, { ...u, code: "2", population: null, motifAbsence: "non-publiee" }], tronque: true }));
    // Nombre et unité hors de translate="no" pour être convertis en anglais ; la période est une donnée.
    expect(r).toContain("<span>0</span> <span>personnes</span><span translate=\"no\">, T</span>");
    expect(r).toContain("Valeur non publiée par le producteur");
    expect(r).toContain("Liste incomplète");
    const e = { etat: "publie" as const, valeur: null, unite: "habitants/cellule", pasDegres: [], precision: null };
    expect(html(createElement(EstimationPoint, { e }))).toContain("Aucune donnée dans cette cellule");
    expect(html(createElement(EstimationPoint, { e: { ...e, valeur: 3.5 } }))).toContain("ne remplace pas la population légale");
    // Estimation d'une cellule sans décimale : le modèle n'a pas cette précision.
    expect(html(createElement(EstimationPoint, { e: { ...e, valeur: 7522.51 } }))).toMatch(/<span>7\s523<\/span>/u);
  });
  it("montre la commune sans contour du nom cherché et le nombre des communes absentes, jamais une autre à sa place", () => {
    const r = html(createElement(CouverturePopulation, { c: { sansContour: 16, trouvees: [{ code: "9", nom: "Commune témoin", parent: "Province témoin" }] } }));
    expect(r).toContain('data-gd-population-sans-contour="9"');
    expect(r).toContain("Contour non disponible");
    expect(r).toContain("16 communes du recensement n&#x27;ont pas de contour publié");
    expect(html(createElement(CouverturePopulation, { c: { sansContour: 1, trouvees: [] } }))).toContain("1 commune du recensement n&#x27;a pas");
    expect(html(createElement(CouverturePopulation, { c: { sansContour: null, trouvees: [] } }))).toBe("");
  });
});
