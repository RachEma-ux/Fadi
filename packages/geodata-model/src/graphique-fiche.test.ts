import { describe, expect, it } from "vitest";
import { estTrancheAge, formeGraphiqueFiche, maximumColonnes, milieuxGraphique, type TableauGraphiable } from "./graphique-fiche.js";

const c = (valeur: number | null) => ({ valeur });
const ages = ["0-4 ans", "5-9 ans", "10-14 ans", "15-19 ans", "20-24 ans", "75 ans ou plus"];

// Commune rurale : colonnes Ensemble puis Rural, chacune en Ensemble / Masculin / Féminin, valeurs identiques.
const pyramideRurale: TableauGraphiable = {
  colonnes: [
    { milieu: "ensemble", sexe: "ensemble" }, { milieu: "ensemble", sexe: "masculin" }, { milieu: "ensemble", sexe: "feminin" },
    { milieu: "rural", sexe: "ensemble" }, { milieu: "rural", sexe: "masculin" }, { milieu: "rural", sexe: "feminin" },
  ],
  lignes: ages.map((modalite, i) => ({ modalite, cellules: [c(7 + i), c(8 + i), c(6 + i), c(7 + i), c(8 + i), c(6 + i)] })),
};

describe("graphique d'un tableau de la fiche", () => {
  it("tranches d'âge publiées reconnues, autres modalités non", () => {
    expect(["0-4 ans", "75 ans ou plus", "moins de 15 ans", "10 – 14 ans", "1 an"].every(estTrancheAge)).toBe(true);
    expect(["Masculin", "Célibataire", "2024", null].some(estTrancheAge)).toBe(false);
  });

  it("tranches d'âge × Masculin / Féminin : pyramide ; Ensemble identique au Rural proposé une seule fois", () => {
    expect(milieuxGraphique(pyramideRurale)).toEqual(["ensemble"]);
    expect(formeGraphiqueFiche(pyramideRurale, "ensemble")).toEqual({ type: "pyramide", milieu: "ensemble", masculin: 1, feminin: 2 });
    expect(formeGraphiqueFiche(pyramideRurale, "rural")).toEqual({ type: "pyramide", milieu: "rural", masculin: 4, feminin: 5 });
    expect(maximumColonnes(pyramideRurale, [1, 2])).toBe(13);
  });

  it("milieux aux valeurs différentes : tous proposés ; milieu sans aucune valeur écarté", () => {
    const t: TableauGraphiable = {
      colonnes: [{ milieu: "ensemble", sexe: "ensemble" }, { milieu: "urbain", sexe: "ensemble" }, { milieu: "rural", sexe: "ensemble" }],
      lignes: [{ modalite: "Masculin", cellules: [c(50), c(49), null] }, { modalite: "Féminin", cellules: [c(50), c(51), c(null)] }],
    };
    expect(milieuxGraphique(t)).toEqual(["ensemble", "urbain"]);
  });

  it("autres modalités (sexe, état matrimonial) : barres sur les colonnes du milieu ; trop peu de tranches : barres", () => {
    const etat: TableauGraphiable = {
      colonnes: [{ milieu: "ensemble", sexe: "ensemble" }, { milieu: "ensemble", sexe: "masculin" }, { milieu: "ensemble", sexe: "feminin" }],
      lignes: [{ modalite: "Célibataire", cellules: [c(30.8), c(39.1), c(22.1)] }, { modalite: "Veuf.ve", cellules: [c(7.2), c(1.1), c(13.6)] }],
    };
    expect(formeGraphiqueFiche(etat, "ensemble")).toEqual({ type: "barres", milieu: "ensemble", series: [0, 1, 2] });
    const peu = { ...pyramideRurale, lignes: pyramideRurale.lignes.slice(0, 3) };
    expect(formeGraphiqueFiche(peu, "ensemble")?.type).toBe("barres");
  });

  it("aucun graphique : une seule modalité, milieu absent ou aucune valeur (une absence n'est jamais zéro)", () => {
    expect(formeGraphiqueFiche({ ...pyramideRurale, lignes: pyramideRurale.lignes.slice(0, 1) }, "ensemble")).toBeNull();
    expect(formeGraphiqueFiche(pyramideRurale, "urbain")).toBeNull();
    const vide: TableauGraphiable = { colonnes: [{ milieu: "ensemble", sexe: "ensemble" }], lignes: [{ modalite: "A", cellules: [c(null)] }, { modalite: "B", cellules: [null] }] };
    expect(formeGraphiqueFiche(vide, "ensemble")).toBeNull();
    expect(milieuxGraphique(vide)).toEqual([]);
  });
});
