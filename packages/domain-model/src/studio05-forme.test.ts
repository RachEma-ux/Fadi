import { describe, expect, it } from "vitest";
import { dessinForme, lireContourForme, longueurEchelle, type ContourForme } from "./studio05-forme.js";

const rect = (l: number, h: number): ContourForme => [[[[-l / 2, -h / 2], [l / 2, -h / 2], [l / 2, h / 2], [-l / 2, h / 2], [-l / 2, -h / 2]]]];

describe("E90 : forme de la zone d'étude publiée", () => {
  it("un contour mal formé est refusé, jamais complété", () => {
    expect(lireContourForme(rect(10, 10))).toEqual(rect(10, 10));
    for (const v of [null, [], [[]], [[[[0, 0], [1, 0], [0, 0]]]], [[[[0, 0], [1, null], [1, 1], [0, 0]]]], [[[[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0]]]]]) {
      expect(lireContourForme(v)).toBeNull();
    }
  });
  it("le dessin garde les proportions, le nord en haut, et tient dans sa boîte", () => {
    const d = dessinForme([[[[0, 0], [200, 0], [200, 100], [0, 0]]]])!;
    // 300 / 200 = 1,5 : plus petit facteur des deux ; le point au nord-est est en haut à droite.
    expect(d.trace).toBe("M10 180L310 180L310 30Z");
  });
  it("un trou est un second tracé du même chemin", () => {
    const trou: ContourForme = [[...rect(100, 100)[0]!, ...rect(20, 20)[0]!]];
    expect(dessinForme(trou)!.trace.match(/M/g)).toHaveLength(2);
  });
  it("la barre d'échelle est ronde et à l'échelle du dessin", () => {
    const d = dessinForme(rect(1500, 300))!;
    expect(d.echelle!.metres).toBe(500);
    expect(d.echelle!.part).toBeCloseTo(500 * (300 / 1500) / 320, 10);
    expect(dessinForme(rect(2, 2))!.echelle).toEqual({ metres: 1, part: 95 / 320 });
    expect(dessinForme(rect(0.5, 0.5))!.echelle).toBeNull();
    expect(longueurEchelle(500)).toBe("500\u00a0m");
    expect(longueurEchelle(2000)).toBe("2\u00a0km");
  });
  it("un contour sans étendue ne se dessine pas", () => {
    expect(dessinForme([[[[1, 1], [1, 1], [1, 1], [1, 1]]]])).toBeNull();
  });
});
