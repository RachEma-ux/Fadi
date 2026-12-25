import { describe, expect, it } from "vitest";
import { mesurerMorphologie, mesurerPleinVide } from "./morphologie.js";

const aires = { zone: 1000, plein: 300, couverte: 1000, pleinCouvert: 300, cours: [] };

describe("Plein et vide", () => {
  it("zone entièrement couverte : plein et vide font la zone, la cour est dans le vide", () => {
    expect(mesurerPleinVide({ ...aires, cours: [40, 0.4] })).toEqual({ pleinM2: 300, partCouverte: 100, videM2: 700, partPleine: 30, partVide: 70, cours: 1, coursM2: 40 });
  });
  it("sans couverture déclarée, seul le plein est donné : une absence n'est jamais un vide", () => {
    expect(mesurerPleinVide({ ...aires, couverte: null, pleinCouvert: null })).toEqual({ pleinM2: 300, partCouverte: null, videM2: null, partPleine: null, partVide: null, cours: null, coursM2: null });
  });
  it("couverture partielle : les parts portent sur la partie couverte, dite, et une lacune ne s'arrondit pas à 100", () => {
    expect(mesurerPleinVide({ ...aires, couverte: 400, pleinCouvert: 100 })).toMatchObject({ pleinM2: 300, partCouverte: 40, videM2: 300, partPleine: 25, partVide: 75 });
    expect(mesurerPleinVide({ ...aires, couverte: 999.9 })!.partCouverte).toBeLessThan(100);
    expect(mesurerPleinVide({ ...aires, plein: 0, couverte: 0, pleinCouvert: 0 })).toMatchObject({ partCouverte: 0, videM2: null, partPleine: null });
  });
  it("zone couverte sans bâtiment : zéro mesuré, pas une absence", () => {
    expect(mesurerPleinVide({ ...aires, plein: 0, pleinCouvert: 0 })).toMatchObject({ pleinM2: 0, videM2: 1000, partPleine: 0, partVide: 100, cours: 0, coursM2: 0 });
  });
  it("aires contradictoires ou illisibles : aucune valeur", () => {
    for (const a of [{ zone: 0 }, { plein: 1200 }, { plein: Number.NaN }, { couverte: 1100 }, { pleinCouvert: 350 }, { cours: [800] }, { couverte: 200, pleinCouvert: 300 }])
      expect(mesurerPleinVide({ ...aires, ...a }), JSON.stringify(a)).toBeNull();
  });
});

describe("Morphologie", () => {
  it("les contacts relient de proche en proche ; un bâtiment isolé est un ensemble", () => {
    expect(mesurerMorphologie([100, 200, 300, 50], [[0, 1], [2, 1]])).toEqual({ batiments: 4, ensembles: 2, accoles: 3, empriseMedianeM2: 150, plusGrandEnsembleM2: 600 });
    expect(mesurerMorphologie([10, 30, 20], [])).toMatchObject({ ensembles: 3, accoles: 0, empriseMedianeM2: 20, plusGrandEnsembleM2: 30 });
  });
  it("l'ordre et la répétition des contacts ne changent rien", () => {
    const c = [[0, 1], [1, 2], [3, 4]] as [number, number][];
    expect(mesurerMorphologie([1, 2, 3, 4, 5], c)).toEqual(mesurerMorphologie([1, 2, 3, 4, 5], [...c, ...c].reverse().map(([a, b]) => [b, a])));
  });
  it("sans bâtiment, aire nulle ou rang inconnu : aucune valeur", () => {
    expect(mesurerMorphologie([], [])).toBeNull();
    expect(mesurerMorphologie([1, 0], [])).toBeNull();
    expect(mesurerMorphologie([1, 2], [[0, 2]])).toBeNull();
  });
});
