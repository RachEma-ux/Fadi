import { describe, expect, it } from "vitest";
import { CLASSES_PRECISION_POSITION, LIBELLES_PRECISION_POSITION, lirePrecisionPosition } from "./precision-position.js";

describe("précision de position d'un objet (GWS-480)", () => {
  it("sans déclaration : non évaluée, jamais zéro ni « exacte »", () => {
    for (const p of [{}, { precision_position: "" }, { precision_position: null }, { precision_position: "  " }, { precision_position_m: null }, { precision_position_m: "" },
      { precision_position_m: -3 }, { precision_position_m: "abc" }, { precision: "Grille de 90 m" }]) {
      expect(lirePrecisionPosition(p)).toEqual({ etat: "non-evaluee" });
    }
  });
  it("classe reconnue, quelle que soit la casse ; chaque classe a son libellé", () => {
    for (const c of CLASSES_PRECISION_POSITION) {
      expect(lirePrecisionPosition({ precision_position: ` ${c.toUpperCase()} ` })).toEqual({ etat: "declaree", classe: c, texte: null, ecartM: null });
      expect(LIBELLES_PRECISION_POSITION[c]).toBeTruthy();
    }
  });
  it("déclaration inconnue : rendue telle quelle, jamais rangée dans une classe", () => {
    expect(lirePrecisionPosition({ precision_position: "au quartier" })).toEqual({ etat: "declaree", classe: null, texte: "au quartier", ecartM: null });
  });
  it("écart en mètres, nombre ou texte, zéro compris quand il est déclaré", () => {
    expect(lirePrecisionPosition({ precision_position: "exacte", precision_position_m: "2,5" })).toEqual({ etat: "declaree", classe: "exacte", texte: null, ecartM: 2.5 });
    expect(lirePrecisionPosition({ precision_position_m: 0 })).toEqual({ etat: "declaree", classe: null, texte: null, ecartM: 0 });
  });
});
