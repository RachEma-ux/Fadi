import { describe, expect, it } from "vitest";
import { qualifierRatio } from "./ratio-spatial.js";

describe("emprise-couche-sur-perimetre/1", () => {
  it.each([null, 0, -1, NaN, Infinity])("refuse le dénominateur %s", denominateur => {
    expect(qualifierRatio({ denominateur, couverte: 0, refuses: 0 })).toEqual({ etat: "indisponible", motif: "denominateur" });
  });
  it("conserve les lacunes et la précision de calcul", () => {
    expect(qualifierRatio({ denominateur: 3, couverte: 1, refuses: 0 })).toEqual({
      etat: "mesure", numerateurM2: 1, denominateurM2: 3, nonClasseM2: 2, pourcentage: 100 * (1 / 3),
    });
  });
  it("ne redistribue pas une absence d'intersection", () => {
    expect(qualifierRatio({ denominateur: 12, couverte: 0, refuses: 0 })).toMatchObject({ pourcentage: 0, nonClasseM2: 12 });
  });
  it("refuse une mesure partielle après rejet d'une géométrie", () => {
    expect(qualifierRatio({ denominateur: 12, couverte: 5, refuses: 1 })).toMatchObject({ motif: "geometries", refuses: 1 });
  });
  it.each([NaN, Infinity, -1, 12.2])("refuse une union incohérente : %s", couverte => {
    expect(qualifierRatio({ denominateur: 12, couverte, refuses: 0 })).toMatchObject({ motif: "incoherence" });
  });
  it("autorise uniquement le bruit numérique dans la tolérance", () => {
    expect(qualifierRatio({ denominateur: 12, couverte: 12.00000001, refuses: 0 })).toMatchObject({ pourcentage: 100, nonClasseM2: 0 });
  });
});
