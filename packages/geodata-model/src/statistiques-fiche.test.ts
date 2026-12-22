import { describe, expect, it } from "vitest";
import { controlerNiveau, partDuPays } from "./statistiques-fiche.js";
import { lireValeur } from "./valeurs.js";

const pop = (valeur: number | null, date = "RGPH 2024", unite = "personnes") =>
  ({ date, unite, mesure: lireValeur(valeur, valeur === null ? "non-publiee" : null) });

describe("part du pays (données fictives)", () => {
  it("se calcule sur deux populations du même recensement", () => {
    expect(partDuPays(pop(250), pop(1000))).toEqual({ mesure: { valeur: 25, motifAbsence: null }, raison: null });
    expect(partDuPays(pop(1000), pop(1000)).mesure.valeur).toBe(100);
    expect(partDuPays(pop(0), pop(1000)).mesure.valeur).toBe(0);
  });
  it("garde le motif d'une valeur absente et refuse un total absent ou nul", () => {
    expect(partDuPays(pop(null), pop(1000))).toEqual({ mesure: { valeur: null, motifAbsence: "non-publiee" }, raison: "sans-valeur" });
    for (const pays of [null, pop(null), pop(0)]) expect(partDuPays(pop(1), pays)).toMatchObject({ mesure: { valeur: null }, raison: "sans-total" });
  });
  it("refuse un autre recensement, une autre unité et un effectif supérieur au pays", () => {
    for (const pays of [pop(1000, "RGPH 2014"), pop(1000, "RGPH 2024", "ménages"), pop(10)])
      expect(partDuPays(pop(250), pays)).toMatchObject({ mesure: { motifAbsence: "non-comparable" }, raison: "non-comparable" });
  });
});

it("contrôle d'un niveau : concordant, écart, incomplet, vide", () => {
  expect(controlerNiveau("regions", 100, { unites: 2, absences: 0, connu: 100 })).toMatchObject({ etat: "concordant", ecart: 0 });
  expect(controlerNiveau("communes", 100, { unites: 3, absences: 0, connu: 82 })).toMatchObject({ etat: "ecart", ecart: 18 });
  expect(controlerNiveau("provinces", 100, { unites: 3, absences: 0, connu: 110 })).toMatchObject({ etat: "ecart", ecart: -10 });
  // Même somme connue, mais une unité sans valeur : la concordance n'est pas établie.
  expect(controlerNiveau("communes", 100, { unites: 3, absences: 1, connu: 100 })).toMatchObject({ etat: "incomplet", sansValeur: 1 });
  expect(controlerNiveau("communes", 100, { unites: 0, absences: 0, connu: 0 })).toMatchObject({ etat: "vide" });
});
