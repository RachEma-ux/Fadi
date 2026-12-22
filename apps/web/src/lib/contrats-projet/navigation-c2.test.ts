import { describe, expect, it } from "vitest";
import * as sandbox from "@parcours/sandbox-planche-model";
import { commandeNavigationC2, destinationC2 } from "./navigation-c2";

// Toutes les touches de la table C2, plus des touches sans effet (dont des voisines trompeuses).
const TOUCHES = ["Home", "End", "ArrowRight", "ArrowDown", "PageDown", " ", "ArrowLeft", "ArrowUp", "PageUp",
  "Enter", "Tab", "Escape", "a", "", "Spacebar", "home", "arrowright", "F5"];

const voisin = (index: number, nombre: number) => (sens: -1 | 1) => {
  const cible = index + sens;
  return cible >= 0 && cible < nombre ? cible : null;
};

describe("navigation C2 du récit, copie locale (AX18, AX19)", () => {
  it("traduit les touches comme la table du Sandbox", () => {
    expect(["Home", "End", "ArrowRight", "ArrowDown", "PageDown", " ", "ArrowLeft", "ArrowUp", "PageUp", "Enter", "a"].map(commandeNavigationC2))
      .toEqual(["debut", "fin", "suivant", "suivant", "suivant", "suivant", "precedent", "precedent", "precedent", null, null]);
    for (const t of TOUCHES) expect(commandeNavigationC2(t), JSON.stringify(t)).toBe(sandbox.commandeNavigationC2(t));
  });

  it("donne la même destination que la table du Sandbox, pour toute touche, position et longueur", () => {
    for (let nombre = 1; nombre <= 4; nombre++)
      for (let index = 0; index < nombre; index++)
        for (const t of TOUCHES)
          expect(destinationC2(t, 0, nombre - 1, voisin(index, nombre)), `${JSON.stringify(t)} ${index}/${nombre}`)
            .toBe(sandbox.destinationC2(t, 0, nombre - 1, voisin(index, nombre)));
  });
});
