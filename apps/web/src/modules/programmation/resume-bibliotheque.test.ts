import { describe, expect, it } from "vitest";
import { resumeBibliotheque } from "./ProgrammeCase";

describe("résumé de la bibliothèque", () => {
  it("compte les cas et les variantes de l'index, « par cas » quand chacun en porte autant", () => {
    expect(resumeBibliotheque(Array.from({ length: 21 }, () => ({ scenarioCount: 3 })))).toBe("21 cas · 3 variantes par cas");
    expect(resumeBibliotheque([{ scenarioCount: 1 }])).toBe("1 cas · 1 variante par cas");
  });
  it("sinon le total des variantes ; une bibliothèque vide ne s'invente pas de variantes", () => {
    expect(resumeBibliotheque([{ scenarioCount: 2 }, { scenarioCount: 3 }])).toBe("2 cas · 5 variantes");
    expect(resumeBibliotheque([])).toBe("0 cas");
  });
});
