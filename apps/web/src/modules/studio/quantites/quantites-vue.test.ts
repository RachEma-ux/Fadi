import { describe, expect, it } from "vitest";
import { formaterQuantite } from "./quantites-vue";

describe("Mise en forme des quantités", () => {
  it("le formateur gardé par langue écrit comme toLocaleString, langues alternées", () => {
    for (const v of [0, -0, 1.2345, 1234.5678, -0.0004, 1e9, 1 / 3])
      for (const l of ["fr-FR", "en-GB", "fr-FR"]) expect(formaterQuantite(v, l)).toBe(v.toLocaleString(l, { maximumFractionDigits: 3 }));
    expect(formaterQuantite(1234.5678, "en-GB")).toBe("1,234.568");
  });
});
