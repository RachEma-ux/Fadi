import { describe, expect, it } from "vitest";
import { commandeNavigationC2, destinationC2 } from "./navigation-c2.js";

describe("navigation C2 commune (ASP-L13a)", () => {
  it("traduit les touches du lecteur en commandes", () => {
    expect(["Home", "End", "ArrowRight", "ArrowDown", "PageDown", " ", "ArrowLeft", "ArrowUp", "PageUp", "Enter", "a"].map(commandeNavigationC2))
      .toEqual(["debut", "fin", "suivant", "suivant", "suivant", "suivant", "precedent", "precedent", "precedent", null, null]);
  });
  it("exprime la destination dans l'unité de l'appelant (index de carte)", () => {
    const voisin = (index: number, nombre: number) => (sens: -1 | 1) => {
      const cible = index + sens;
      return cible >= 0 && cible < nombre ? cible : null;
    };
    expect(destinationC2("ArrowRight", 0, 2, voisin(0, 3))).toBe(1);
    expect(destinationC2("ArrowRight", 0, 2, voisin(2, 3))).toBeNull();
    expect(destinationC2("PageUp", 0, 2, voisin(0, 3))).toBeNull();
    expect(destinationC2("End", 0, 2, voisin(0, 3))).toBe(2);
    expect(destinationC2("Home", 0, 2, voisin(2, 3))).toBe(0);
    expect(destinationC2("Tab", 0, 2, voisin(0, 3))).toBeNull();
  });
});
