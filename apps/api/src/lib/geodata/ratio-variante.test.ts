import { describe, expect, it } from "vitest";
import { qualifierRatioVariante, type AiresVariante } from "./ratio-variante.js";

const aires = (a: Partial<AiresVariante> = {}): AiresVariante => ({
  denominateur: 96, couverte: 68, refuses: 0, perimetre: 200, horsPerimetre: 0, empriseDeclaree: true, renseignee: 150, ...a,
});

describe("emprise-couche-sur-variante/1", () => {
  it("rapporte la mesure à la variante et la couverture au périmètre d'étude", () => {
    expect(qualifierRatioVariante(aires())).toEqual({
      etat: "mesure", numerateurM2: 68, denominateurM2: 96, nonClasseM2: 28, pourcentage: 100 * (68 / 96), couverture: 0.75,
    });
  });
  it("laisse la couverture nulle sans emprise déclarée, et la donne à 0 quand l'emprise déclarée ne touche pas le périmètre", () => {
    expect(qualifierRatioVariante(aires({ empriseDeclaree: false, renseignee: null }))).toMatchObject({ etat: "mesure", couverture: null });
    expect(qualifierRatioVariante(aires({ renseignee: 0 }))).toMatchObject({ etat: "mesure", couverture: 0 });
  });
  it("refuse une variante qui sort du périmètre, mais pas le bruit numérique d'une limite commune", () => {
    expect(qualifierRatioVariante(aires({ horsPerimetre: 0.5 }))).toEqual({ etat: "indisponible", motif: "hors_perimetre" });
    expect(qualifierRatioVariante(aires({ horsPerimetre: 1e-8 }))).toMatchObject({ etat: "mesure" });
  });
  it("tient pour complète une emprise qui couvre tout le périmètre au bruit près, jamais une lacune réelle", () => {
    expect(qualifierRatioVariante(aires({ renseignee: 200 - 1e-8 }))).toMatchObject({ couverture: 1 });
    expect(qualifierRatioVariante(aires({ renseignee: 200 + 1e-8 }))).toMatchObject({ couverture: 1 });
    expect(qualifierRatioVariante(aires({ renseignee: 199.9 }))).toMatchObject({ couverture: 0.9995 });
  });
  it.each([null, NaN, -1, 201])("refuse une emprise déclarée non mesurable : %s", renseignee => {
    expect(qualifierRatioVariante(aires({ renseignee }))).toEqual({ etat: "indisponible", motif: "incoherence" });
  });
  it("refuse un périmètre, une variante ou un objet non mesurable", () => {
    expect(qualifierRatioVariante(aires({ perimetre: null }))).toEqual({ etat: "indisponible", motif: "perimetre" });
    expect(qualifierRatioVariante(aires({ denominateur: null }))).toMatchObject({ motif: "denominateur" });
    expect(qualifierRatioVariante(aires({ horsPerimetre: null }))).toMatchObject({ motif: "incoherence" });
    expect(qualifierRatioVariante(aires({ refuses: 1 }))).toMatchObject({ motif: "geometries", refuses: 1 });
  });
});
