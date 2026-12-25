import { expect, it } from "vitest";
import { MOTIFS_REFUS_POPULATION, nomJeuPopulation, NIVEAUX_POPULATION } from "./population.js";

it("nomme chaque jeu sans confondre recensement et estimation", () => {
  expect(Object.keys(NIVEAUX_POPULATION)).toEqual(["royaume", "regions", "provinces", "communes"]);
  expect(nomJeuPopulation({ cle: "temoin", niveau: "communes" })).toBe("Commune");
  expect(nomJeuPopulation({ cle: "GL-GHSL", niveau: null })).toContain("GHSL");
  expect(nomJeuPopulation({ cle: "autre", niveau: null })).toContain("Estimation par cellule");
  for (const motif of Object.values(MOTIFS_REFUS_POPULATION)) expect(motif.trim()).not.toBe("");
});
