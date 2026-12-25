import { describe, expect, it } from "vitest";
import { cleExternes, compositionAJour } from "./composition-a-jour";

describe("« Placer » sur une feuille", () => {
  it("reste actif quand seule la révision change", () => {
    expect(compositionAJour("f1:abc:-", "f1:abc:-:20")).toBe(true);
    expect(compositionAJour("f1:abc:-", "f1:abc:-:21")).toBe(true);
  });
  it("attend la composition d'un autre dessin, d'une autre feuille, ou la première", () => {
    for (const cle of ["f1:abd:-:21", "f2:abc:-:21", "f1:abc:x:21", null]) expect(compositionAJour("f1:abc:-", cle)).toBe(false);
  });
  it("attend aussi quand les traits d'une référence externe changent, sans que sa liste change", () => {
    const externes = (x: number) => [{ id: "r1", traits: [{ a: { x: 0, y: 0 }, b: { x, y: 0 } }] }];
    expect(cleExternes(externes(1))).toBe(cleExternes(externes(1)));
    expect(new Set([cleExternes(externes(1)), cleExternes(externes(2)), cleExternes([{ id: "r1", traits: null }]), cleExternes([]), cleExternes(undefined)]).size).toBe(5);
  });
});
