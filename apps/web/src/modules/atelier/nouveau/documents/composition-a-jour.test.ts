import { describe, expect, it } from "vitest";
import { compositionAJour } from "./composition-a-jour";

describe("« Placer » sur une feuille", () => {
  it("reste actif quand seule la révision change", () => {
    expect(compositionAJour("f1:abc:-", "f1:abc:-:20")).toBe(true);
    expect(compositionAJour("f1:abc:-", "f1:abc:-:21")).toBe(true);
  });
  it("attend la composition d'un autre dessin, d'une autre feuille, ou la première", () => {
    for (const cle of ["f1:abd:-:21", "f2:abc:-:21", "f1:abc:x:21", null]) expect(compositionAJour("f1:abc:-", cle)).toBe(false);
  });
});
