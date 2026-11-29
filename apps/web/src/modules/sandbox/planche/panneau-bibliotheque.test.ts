import { describe, expect, it } from "vitest";
import { texteMetres, texteSaisieMetres } from "./panneau-bibliotheque";

describe("Bibliothèque d'éléments — valeurs montrées et valeurs posées", () => {
  it("le panneau arrondit au millimètre, la pose garde la valeur importée", () => {
    expect(texteMetres(0.0125)).toBe("0,013");
    expect(texteSaisieMetres(0.0125)).toBe("0,0125");
    expect(texteSaisieMetres(0.2)).toBe("0,20");
    expect(texteSaisieMetres(2)).toBe("2,00");
    expect(texteSaisieMetres(1.35, ".")).toBe("1.35");
    expect(texteSaisieMetres(1e-7)).toBe("0,0000001");
  });
});
