import { expect, it } from "vitest";
import { calculTerritorial, type MesureTerritoriale } from "./statistiques-territoriales.js";
import { lireValeur } from "./valeurs.js";

// Témoins synthétiques de calcul, sans statistique réelle.
const effectif = (n: number | null, date = "2024-01-01"): MesureTerritoriale => ({
  emprise: "temoin-A-r1", definition: "population", unite: "personnes", date,
  mesure: n === null ? lireValeur(null, "secret-statistique") : lireValeur(n, null),
});
const surface = { ...effectif(250_000), definition: "surface", unite: "m²" };

it("calcule sur une même emprise sans confondre zéro et secret", () => {
  expect(calculTerritorial("densite-km2", effectif(25), surface).valeur).toBe(100);
  expect(calculTerritorial("densite-km2", effectif(0), surface).valeur).toBe(0);
  expect(calculTerritorial("densite-km2", effectif(null), surface).motifAbsence).toBe("secret-statistique");
  expect(calculTerritorial("ratio", effectif(25), effectif(100)).valeur).toBe(0.25);
  expect(calculTerritorial("ratio", effectif(25), effectif(0)).motifAbsence).toBe("non-evaluee");
});

it("écarte les révisions, unités et périodes incompatibles", () => {
  const ancien = effectif(100, "2014-01-01");
  expect(calculTerritorial("evolution-pourcent", effectif(75), ancien).valeur).toBe(-25);
  expect(calculTerritorial("evolution-pourcent", effectif(0), ancien).valeur).toBe(-100);
  for (const ecart of [{ emprise: "temoin-A-r2" }, { unite: "ménages" }, { definition: "actifs" }, { date: ancien.date }]) {
    expect(calculTerritorial("evolution-pourcent", { ...effectif(75), ...ecart }, ancien).motifAbsence).toBe("non-comparable");
  }
  expect(calculTerritorial("ratio", effectif(1, "2024-02-31"), ancien).motifAbsence).toBe("non-evaluee");
  expect(calculTerritorial("densite-km2", ancien, surface).motifAbsence).toBe("non-comparable");
});

it("compare les millésimes sans leur attribuer un jour ni accepter une base nulle", () => {
  expect(calculTerritorial("evolution-pourcent", effectif(125, "2024"), effectif(100, "2014")).valeur).toBe(25);
  expect(calculTerritorial("evolution-pourcent", effectif(125), effectif(100, "2014")).motifAbsence).toBe("non-comparable");
  expect(calculTerritorial("evolution-pourcent", effectif(125), effectif(0, "2014-01-01")).motifAbsence).toBe("non-evaluee");
  expect(calculTerritorial("ratio", effectif(0), effectif(null)).motifAbsence).toBe("secret-statistique");
  expect(calculTerritorial("ratio", effectif(1), effectif(Number.MIN_VALUE)).motifAbsence).toBe("non-evaluee");
});

it("refuse les surfaces non positives, les unités de surface ambiguës et les effectifs négatifs", () => {
  for (const n of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(calculTerritorial("densite-km2", effectif(10), { ...surface, mesure: lireValeur(n, null) }).motifAbsence).toBe("non-evaluee");
  }
  expect(calculTerritorial("densite-km2", effectif(-1), surface).motifAbsence).toBe("non-evaluee");
  expect(calculTerritorial("densite-km2", effectif(10), { ...surface, unite: "ha" }).motifAbsence).toBe("non-comparable");
});

it("garde le millésime RGPH et la campagne CEE sans les assimiler à une année civile", () => {
  const recensement = effectif(125, "RGPH 2024");
  const campagne = effectif(25, "CEE 2023/2024");
  expect(calculTerritorial("densite-km2", recensement, { ...surface, date: recensement.date }).valeur).toBe(500);
  expect(calculTerritorial("ratio", campagne, effectif(100, campagne.date)).valeur).toBe(0.25);
  expect(calculTerritorial("evolution-pourcent", recensement, effectif(100, "RGPH 2014")).valeur).toBe(25);
  expect(calculTerritorial("evolution-pourcent", recensement, effectif(100, "2014")).motifAbsence).toBe("non-comparable");
  expect(calculTerritorial("ratio", recensement, campagne).motifAbsence).toBe("non-comparable");
  for (const date of ["", "CEE 2021/2024", "RGPH 2024 provisoire", "2024-02-30"]) {
    expect(calculTerritorial("ratio", effectif(1, date), effectif(2, date)).motifAbsence).toBe("non-evaluee");
  }
});
