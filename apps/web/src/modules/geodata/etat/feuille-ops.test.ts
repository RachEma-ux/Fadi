import { describe, expect, it } from "vitest";
import { bornerPart, cranALacher, cranAuToucher, cranVoisin, PARTS_FEUILLE } from "./feuille-ops";

describe("feuille glissante de la fiche (GWS-477)", () => {
  it("se pose à la hauteur la plus proche quand le geste est lent", () => {
    expect([0.31, 0.45, 0.5, 0.8, 0.9].map((p) => cranALacher(p, 0))).toEqual(["apercu", "apercu", "moitie", "moitie", "pleine"]);
  });
  it("suit le sens d'un geste vif, sans sauter une hauteur ni sortir des bornes", () => {
    expect(cranALacher(0.35, 2)).toBe("moitie");
    expect(cranALacher(0.95, -2)).toBe("moitie");
    expect(cranALacher(0.6, -2)).toBe("apercu");
    expect(cranALacher(PARTS_FEUILLE.pleine, 2)).toBe("pleine");
    expect(cranALacher(PARTS_FEUILLE.apercu, -2)).toBe("apercu");
  });
  it("toucher parcourt les trois hauteurs ; les flèches s'arrêtent aux bords", () => {
    expect([cranAuToucher("apercu"), cranAuToucher("moitie"), cranAuToucher("pleine")]).toEqual(["moitie", "pleine", "apercu"]);
    expect([cranVoisin("pleine", 1), cranVoisin("apercu", -1), cranVoisin("pleine", -1)]).toEqual(["pleine", "apercu", "moitie"]);
    expect([bornerPart(0), bornerPart(0.5), bornerPart(3)]).toEqual([0.3, 0.5, 1]);
  });
});
