import { describe, expect, it } from "vitest";
import { contourDeRevisionSql, memeContour } from "./zone-contour.js";

describe("zone : même contour qu'une révision citée (0183)", () => {
  it("vaut pour un renommage, jamais pour un contour changé ni une révision future", () => {
    // Créée en 1, renommée en 2 et 3 : la révision 1 citée vaut encore.
    expect(memeContour({ revision: 3, revision_geometrie: 1 }, 1)).toBe(true);
    expect(memeContour({ revision: 3, revision_geometrie: 1 }, 3)).toBe(true);
    // Contour changé en 4 : les révisions 1 à 3 ne valent plus, 4 oui.
    expect(memeContour({ revision: 4, revision_geometrie: 4 }, 3)).toBe(false);
    expect(memeContour({ revision: 4, revision_geometrie: 4 }, 4)).toBe(true);
    expect(memeContour({ revision: 4, revision_geometrie: 1 }, 5)).toBe(false);
    // Révision du contour inconnue (avant reprise) : égalité stricte seulement.
    expect(memeContour({ revision: 2, revision_geometrie: null }, 1)).toBe(false);
    expect(memeContour({ revision: 2, revision_geometrie: null }, 2)).toBe(true);
  });
  it("écrit le même prédicat en SQL", () => {
    expect(contourDeRevisionSql("z", "$6")).toBe("z.revision >= $6 AND coalesce(z.revision_geometrie, z.revision) <= $6");
  });
});
