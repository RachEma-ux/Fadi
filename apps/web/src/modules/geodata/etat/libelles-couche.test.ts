import { describe, expect, it } from "vitest";
import { COUCHE_EN_LECTURE, COUCHE_MASQUEE, LIBELLE_VERSION_INDISPONIBLE, NOM_INDISPONIBLE, libelleVersion, nomCouche } from "./libelles-couche";

describe("libellés d'une couche et de sa version", () => {
  it("donne le titre et le libellé lus", () => {
    expect(nomCouche("RGPH 2024 — communes", "gdcou_1", true)).toBe("RGPH 2024 — communes");
    expect(libelleVersion("2024", "gdver_1")).toBe("2024");
  });
  it("une couche masquée garde le nom déjà lu, sinon « Couche masquée » (jamais relue, jamais indisponible)", () => {
    expect(nomCouche("RGPH 2024 — communes", "gdcou_1", true, true)).toBe("RGPH 2024 — communes");
    expect(nomCouche(undefined, "gdcou_1", true, true)).toBe(COUCHE_MASQUEE);
    expect(nomCouche("gdcou_1", "gdcou_1", true, true)).toBe(COUCHE_MASQUEE);
  });
  it("n'affiche jamais l'identifiant technique", () => {
    for (const [titre, lue] of [[undefined, true], ["", true], ["  ", true], ["gdcou_1", true]] as const) {
      expect(nomCouche(titre, "gdcou_1", lue)).toBe(NOM_INDISPONIBLE);
    }
    expect(nomCouche(undefined, "gdcou_1", false)).toBe(COUCHE_EN_LECTURE);
    for (const libelle of [undefined, null, "", "gdver_1"]) expect(libelleVersion(libelle, "gdver_1")).toBe(LIBELLE_VERSION_INDISPONIBLE);
  });
});

describe("résumé de la section « Source et version »", () => {
  it("donne le producteur et l'année lue, sans inventer d'année", async () => {
    const { resumeSource } = await import("./libelles-couche");
    expect(resumeSource("HCP", "RGPH 2024 — population légale", "RGPH 2024")).toBe("2024 · HCP");
    expect(resumeSource("", "Copernicus DEM GLO-90", "lu le 2026-10-25")).toBe("2026 · Copernicus DEM GLO-90");
    expect(resumeSource("OpenStreetMap", "Voirie", "extrait")).toBe("OpenStreetMap");
    expect(resumeSource(null, null, null)).toBe(NOM_INDISPONIBLE);
  });
});
