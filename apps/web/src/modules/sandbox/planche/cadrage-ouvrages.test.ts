import { describe, expect, it } from "vitest";
import { PROCHE_MINIMAL, cadrageSerre, planProche, pointsOuvrages, zoneLibre } from "./cadrage-ouvrages";

const p = (x: number, y: number, z: number) => ({ x, y, z });
const repere = { droite: p(1, 0, 0), haut: p(0, 0, 1), avant: p(0, 1, 0) };

describe("ouvrages d'un dessin", () => {
  it("la parcelle, à plat, ne compte pas quand un mur est dessiné", () => {
    const parcelle = [{ a: p(-50, -50, 0), b: p(50, -50, 0) }, { a: p(50, -50, 0), b: p(50, 50, 0) }];
    expect(pointsOuvrages([...parcelle, { a: p(1, 2, 0), b: p(1, 2, 3) }])).toEqual([p(1, 2, 0), p(1, 2, 3)]);
    expect(pointsOuvrages(parcelle)).toEqual([]);
  });
});

describe("cadrage au plus serré", () => {
  const cube = [0, 10].flatMap((x) => [0, 10].flatMap((y) => [0, 10].map((z) => p(x, y, z))));
  it("tous les points tiennent, et l'un d'eux touche le bord", () => {
    const t = { gauche: 0.3, droite: 0.5, haut: 0.4, bas: 0.2 };
    const { oeil, profondeur } = cadrageSerre(cube, repere, t)!;
    const jeux = cube.flatMap((q) => {
      const w = q.y - oeil.y;
      return [t.droite - (q.x - oeil.x) / w, t.gauche + (q.x - oeil.x) / w, t.haut - (q.z - oeil.z) / w, t.bas + (q.z - oeil.z) / w];
    });
    expect(Math.min(...jeux)).toBeCloseTo(0, 9);
    expect(profondeur).toBeCloseTo(5 - oeil.y, 9);
  });
  it("aucun point : aucun cadrage ; un point seul reste devant l'œil", () => {
    const t = { gauche: 0.3, droite: 0.3, haut: 0.3, bas: 0.3 };
    expect(cadrageSerre([], repere, t)).toBeNull();
    const { oeil } = cadrageSerre([p(1, 2, 3)], repere, t)!;
    expect([oeil.x, oeil.y, oeil.z].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 1.5, 3]);
  });
  it("zone libre décentrée par les marges", () => {
    expect(zoneLibre(0, 0, 100)[0]).toBeCloseTo(0.9);
    const [a, b] = zoneLibre(40, 0, 200);
    expect(a).toBeLessThan(b);
    expect(a + b).toBeCloseTo((2 * 160 * 0.45) / 100);
  });
});

describe("plan avant de la caméra", () => {
  const boite = { min: p(0, 0, 0), max: p(10, 10, 10) };
  it("2 cm dans le dessin, en proportion de la distance au dehors", () => {
    expect(planProche(p(5, 5, 5), boite)).toBe(PROCHE_MINIMAL);
    expect(planProche(p(5, -200, 5), boite)).toBe(1);
    expect(planProche(p(0, 0, 0), null)).toBe(PROCHE_MINIMAL);
  });
  it("à 200 m, le pas de profondeur (24 bits) passe sous un centimètre", () => {
    const pas = (d: number, proche: number) => (d * d) / (proche * 2 ** 24);
    expect(pas(200, PROCHE_MINIMAL)).toBeGreaterThan(0.1);
    expect(pas(200, planProche(p(5, -200, 5), boite))).toBeLessThan(0.01);
  });
});
