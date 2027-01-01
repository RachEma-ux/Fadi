import { silhouetteMasques } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { contourMasques } from "./panneaux-l5";

const xy = (azimut: number, hauteur: number): [number, number] => {
  const r = 150 * Math.tan(((90 - Math.max(0, hauteur)) * Math.PI) / 360);
  const a = (azimut * Math.PI) / 180;
  return [170 + r * Math.sin(a), 170 - r * Math.cos(a)];
};
const lire = (d: string) => d.split("M").slice(1).map((c) => c.replace("Z", "").split("L").map((p) => p.split(",").map(Number) as [number, number]));
const aire = (p: [number, number][]) => p.reduce((s, [x, y], i) => s + (x * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * y) / 2, 0);

describe("Course solaire · contour du ciel masqué", () => {
  const point = { x: 0, y: 0, z: 0 };
  // Surplomb porteur du point, et panneau en hauteur (le ciel reste libre dessous) qui coupe le nord.
  const surplomb = { positions: [-1, 1, -1, 1, 1, -1, 0, -1, 1], triangles: [0, 1, 2] };
  const panneau = { positions: [-3, 5, 2, 4, 5, 2, 4, 5, 6, -3, 5, 6], triangles: [0, 1, 2, 0, 2, 3] };

  it.each([["surplomb", [surplomb]], ["panneau", [panneau]]])("%s : même aire que les tranches, sans bord intérieur", (_nom, maillages) => {
    const s = silhouetteMasques(point, maillages, 0);
    const tranches = s.intervalles.reduce((t, liste, k) => t + liste.reduce((u, [lo, hi]) => u + Math.abs(aire([xy(k * s.pas, lo), xy((k + 1) * s.pas, lo), xy((k + 1) * s.pas, hi), xy(k * s.pas, hi)])), 0), 0);
    const contours = lire(contourMasques(s, xy));
    expect(tranches).toBeGreaterThan(100);
    expect(Math.abs(contours.reduce((t, c) => t + aire(c), 0))).toBeCloseTo(tranches, 0);
    expect(contours).toHaveLength(1);
    const segments = contours.flatMap((c) => c.map((p, i) => [p.join(","), c[(i + 1) % c.length]!.join(",")]));
    const vus = new Set(segments.map(([a, b]) => `${a}>${b}`));
    expect(segments.filter(([a, b]) => vus.has(`${b}>${a}`))).toEqual([]);
  });

  it("ciel libre : aucun contour", () => {
    expect(contourMasques(silhouetteMasques(point, [], 0), xy)).toBe("");
  });
});
