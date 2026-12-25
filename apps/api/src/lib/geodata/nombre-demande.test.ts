import { describe, expect, it } from "vitest";
import { nombreDemande } from "./nombre-demande.js";

describe("nombre d'un paramètre d'adresse", () => {
  it("absent, vide, fait d'espaces ou répété : jamais lu comme zéro", () => {
    for (const v of [undefined, null, "", " ", "\t", ["1", "2"], { x: "1" }, "abc"]) expect(nombreDemande(v), JSON.stringify(v)).toBeNaN();
  });
  it("zéro écrit, signe et décimales : gardés", () => {
    expect([nombreDemande("0"), nombreDemande("-7.25"), nombreDemande(" 12 ")]).toEqual([0, -7.25, 12]);
  });
});
