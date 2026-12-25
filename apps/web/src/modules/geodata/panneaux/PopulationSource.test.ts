import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireDroits, type JeuPopulation, type RapprochementPopulation } from "@parcours/geodata-model";
import { ComparaisonNiveaux, EstimationPoint, JeuxPopulation, UnitesPopulation } from "./PopulationSource";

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
    expect(html(createElement(ComparaisonNiveaux, { r: { etat: "refuse", motif: "niveau-manquant" } }))).toContain("quatre niveaux");
  });
  it("distingue zéro, absence et estimation", () => {
    const u = { niveau: "communes" as const, code: "1", nom: "Témoin", ancetres: [], population: 0, motifAbsence: null, periode: "T", unite: "personnes", definition: "Population légale", versionId: "v" };
    const r = html(createElement(UnitesPopulation, { unites: [u, { ...u, code: "2", population: null, motifAbsence: "non-publiee" }], tronque: true }));
    // Le nombre reste hors de translate="no" pour être converti en anglais ; unité et période sont des données.
    expect(r).toContain("<span>0</span> <span translate=\"no\">personnes, T</span>");
    expect(r).toContain("Valeur non publiée par le producteur");
    expect(r).toContain("Liste incomplète");
    const e = { etat: "publie" as const, valeur: null, unite: "habitants/cellule", pasDegres: [], precision: null };
    expect(html(createElement(EstimationPoint, { e }))).toContain("Aucune donnée dans cette cellule");
    expect(html(createElement(EstimationPoint, { e: { ...e, valeur: 3.5 } }))).toContain("ne remplace pas la population légale");
  });
});
