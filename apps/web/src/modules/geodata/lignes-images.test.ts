import { describe, expect, it } from "vitest";
import { sensLigne } from "./lignes-images";

describe("GEO-108 · sens d'une ligne dessinée en image", () => {
  it("de droite à gauche pour une ligne en arabe, dans le sens de la feuille si elle porte aussi des lettres latines", () => {
    expect(sensLigne("خريطة المدينة (2026)")).toBe("rtl");
    expect(sensLigne("Import : طرق.geojson")).toBe("ltr");
    expect(sensLigne("東京")).toBe("ltr");
  });
});
