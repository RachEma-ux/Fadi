import { describe, expect, it } from "vitest";
import { apparenceProfilPlanche, effetsAmbianceC2, PROFILS_RENDU, profilRenduEffectif } from "./profils";

describe("A13 · profils de rendu", () => {
  const sansDonnees = { analyseQualifiee: false, planDeVol: false };

  it("garde le rendu technique de chaque hôte", () => {
    expect(PROFILS_RENDU[0]).toBe("technique");
    expect(apparenceProfilPlanche("technique", true)).toBeNull();
    expect(effetsAmbianceC2("technique")).toBe(true);
  });

  it("réutilise la couche analytique qualifiée et garde sinon les options de la vue", () => {
    expect(apparenceProfilPlanche("analytique", false)).toBeNull();
    expect(apparenceProfilPlanche("analytique", true)).toEqual({ modeFace: "monochrome" });
  });

  it("réutilise le mode des matières de Planche et le rendu C2 sans post-traitement", () => {
    expect(apparenceProfilPlanche("architectural", false)).toEqual({ modeFace: "ombre", couleurParBalise: false });
    expect(effetsAmbianceC2("architectural")).toBe(false);
  });

  it("emploie le plan de vol et les effets C2 pour la cinématique", () => {
    expect(profilRenduEffectif("cinematique", sansDonnees)).toBe("technique");
    expect(profilRenduEffectif("cinematique", { ...sansDonnees, planDeVol: true })).toBe("cinematique");
    expect(apparenceProfilPlanche("cinematique", true)).toBeNull();
    expect(effetsAmbianceC2("cinematique")).toBe(true);
  });
});
