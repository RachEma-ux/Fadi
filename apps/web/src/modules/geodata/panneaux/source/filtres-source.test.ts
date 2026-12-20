import { describe, expect, it } from "vitest";
import { basculerFiltreSource, effacerAxeSource, FILTRES_AXES_VIDES, normaliserRechercheSource, rangNatureSelectionnee } from "./filtres-source";

describe("sélection des axes Source", () => {
  it("conserve les autres axes et un producteur contenant une virgule", () => {
    let filtres = basculerFiltreSource(FILTRES_AXES_VIDES, "familles", "C01.02");
    filtres = basculerFiltreSource(filtres, "familles", "C01.01");
    filtres = basculerFiltreSource(filtres, "natures", "N07");
    filtres = basculerFiltreSource(filtres, "fournisseurs", "Atlas, Maroc");
    expect(filtres).toEqual({ familles: ["C01.01", "C01.02"], natures: ["N07"], fournisseurs: ["Atlas, Maroc"] });
    expect(effacerAxeSource(filtres, "familles")).toEqual({ familles: [], natures: ["N07"], fournisseurs: ["Atlas, Maroc"] });
    expect(basculerFiltreSource(filtres, "natures", "N07")).toEqual({ ...filtres, natures: [] });
    expect(FILTRES_AXES_VIDES).toEqual({ familles: [], natures: [], fournisseurs: [] });
  });

  it("ordonne par le meilleur rang correspondant, sans confondre rang et autre nature", () => {
    const natures = [{ code: "N04", rang: 1 }, { code: "N07", rang: 2 }];
    expect(rangNatureSelectionnee(natures, ["N07"])).toBe(2);
    expect(rangNatureSelectionnee(natures, ["N07", "N04"])).toBe(1);
    expect(rangNatureSelectionnee([{ code: null, rang: 1 }], ["inconnue"])).toBe(1);
    expect(rangNatureSelectionnee(natures, ["N01"])).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("recherche des libellés accentués sans altérer les paramètres envoyés", () => {
    expect(normaliserRechercheSource("  RÉFÉRENTIEL  ")).toBe("referentiel");
  });
});
