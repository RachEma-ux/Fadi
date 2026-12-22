import { describe, expect, it } from "vitest";
import { COUCHE_EN_LECTURE, LIBELLE_VERSION_INDISPONIBLE, NOM_INDISPONIBLE, libelleVersion, nomCouche } from "./libelles-couche";

describe("libellés d'une couche et de sa version", () => {
  it("donne le titre et le libellé lus", () => {
    expect(nomCouche("RGPH 2024 — communes", "gdcou_1", true)).toBe("RGPH 2024 — communes");
    expect(libelleVersion("2024", "gdver_1")).toBe("2024");
  });
  it("n'affiche jamais l'identifiant technique", () => {
    for (const [titre, lue] of [[undefined, true], ["", true], ["  ", true], ["gdcou_1", true]] as const) {
      expect(nomCouche(titre, "gdcou_1", lue)).toBe(NOM_INDISPONIBLE);
    }
    expect(nomCouche(undefined, "gdcou_1", false)).toBe(COUCHE_EN_LECTURE);
    for (const libelle of [undefined, null, "", "gdver_1"]) expect(libelleVersion(libelle, "gdver_1")).toBe(LIBELLE_VERSION_INDISPONIBLE);
  });
});
