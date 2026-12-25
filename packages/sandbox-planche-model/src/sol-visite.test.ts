import { describe, expect, it } from "vitest";
import { contoursCellules, construireSolVisite, type FaceObstacle } from "./sol-visite.js";
import { v3, type Vec3 } from "./vecteur.js";

const rect = (x: number, y: number, l: number, p: number, z = 0): Vec3[] => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + p, z), v3(x, y + p, z)];
/** Cloison verticale sans épaisseur, dans le plan x = constante. */
const cloison = (x: number, y0: number, y1: number, haut = 3): FaceObstacle => ({
  exterieur: [v3(x, y0, 0), v3(x, y1, 0), v3(x, y1, haut), v3(x, y0, haut)], trous: [], normale: v3(1, 0, 0),
});
const oeil = 1.55;

describe("sol praticable d'un étage", () => {
  it("relie deux locaux qui se touchent, sans mur entre eux", () => {
    const s = construireSolVisite(0, oeil, [{ local: "a", boucles: [rect(0, 0, 4, 4)] }, { local: "b", boucles: [rect(4, 0, 4, 4)] }], [])!;
    expect(s.morceaux.map((m) => m.local).sort()).toEqual(["a", "b"]);
    expect(s.contacts).toHaveLength(1);
    expect(s.segmentLibre(v3(1, 2, 0), v3(7, 2, 0))).toBe(true);
  });

  it("ne relie pas deux locaux séparés par une cloison pleine", () => {
    const s = construireSolVisite(0, oeil, [{ local: "a", boucles: [rect(0, 0, 4, 4)] }, { local: "b", boucles: [rect(4, 0, 4, 4)] }], [cloison(4, 0, 4)])!;
    expect(s.contacts).toEqual([]);
    expect(s.segmentLibre(v3(1, 2, 0), v3(7, 2, 0))).toBe(false);
  });

  it("n'invente aucun sol entre deux locaux que rien ne relie", () => {
    const s = construireSolVisite(0, oeil, [{ local: "a", boucles: [rect(0, 0, 4, 4)] }, { local: "b", boucles: [rect(6, 0, 4, 4)] }], [])!;
    expect(s.contacts).toEqual([]);
    expect(s.morceau(v3(5, 2, 0))).toBeNull();
  });

  it("contourne une cloison à l'intérieur d'un local et garde l'écart au mur", () => {
    const s = construireSolVisite(0, oeil, [{ local: "a", boucles: [rect(0, 0, 8, 4)] }], [cloison(4, 0, 3)])!;
    const a = v3(1, 1, 0), b = v3(7, 1, 0);
    expect(s.segmentLibre(a, b)).toBe(false);
    const chemin = s.trajet(a, b)!;
    expect(chemin.length).toBeGreaterThan(2);
    chemin.forEach((p, i) => { if (i) expect(s.segmentLibre(chemin[i - 1]!, p)).toBe(true); });
    expect(Math.max(...chemin.map((p) => p.y))).toBeGreaterThan(3.1);
  });

  it("laisse passer au-dessus d'une plinthe et s'arrête devant un garde-corps", () => {
    const surfaces = [{ local: "a", boucles: [rect(0, 0, 8, 4)] }];
    expect(construireSolVisite(0, oeil, surfaces, [cloison(4, 0, 4, 0.15)])!.segmentLibre(v3(1, 2, 0), v3(7, 2, 0))).toBe(true);
    expect(construireSolVisite(0, oeil, surfaces, [cloison(4, 0, 4, 1)])!.segmentLibre(v3(1, 2, 0), v3(7, 2, 0))).toBe(false);
  });

  it("refuse le sol sous une face trop basse pour passer debout", () => {
    const palier = { exterieur: rect(3, 0, 2, 4, 1.2), trous: [], normale: v3(0, 0, 1) };
    const s = construireSolVisite(0, oeil, [{ local: "a", boucles: [rect(0, 0, 8, 4)] }], [palier])!;
    expect(s.morceau(v3(4, 2, 0))).toBeNull();
    expect(s.trajet(v3(1, 2, 0), v3(7, 2, 0))).toBeNull();
  });

  it("n'ouvre pas la trémie d'une dalle et rattache au local le jeu qui le borde", () => {
    const s = construireSolVisite(0, oeil, [
      { local: null, boucles: [rect(0, 0, 10, 4), rect(6, 1, 2, 2)] },
      { local: "a", boucles: [rect(0.1, 0, 3.9, 4)] },
    ], [])!;
    expect(s.morceau(v3(7, 2, 0))).toBeNull();
    expect(s.morceaux[s.morceau(v3(4.15, 2, 0))!]!.local).toBe("a");
    expect(s.morceaux[s.morceau(v3(5, 2, 0))!]!.local).toBeNull();
  });

  it("rend null sans surface", () => {
    expect(construireSolVisite(0, oeil, [], [])).toBeNull();
  });
});

describe("contours de cellules", () => {
  const g = { x0: 1, y0: 2, nx: 4, ny: 4 };
  const aire = (b: readonly { readonly x: number; readonly y: number }[]) => b.reduce((s, p, i) => s + p.x * b[(i + 1) % b.length]!.y - b[(i + 1) % b.length]!.x * p.y, 0) / 2;

  it("rend l'extérieur et le trou, sans point au milieu d'un côté", () => {
    const boucles = contoursCellules(g, (i) => i !== 5);
    expect(boucles.map((b) => b.length)).toEqual([4, 4]);
    expect(boucles.map(aire).sort((a, b) => a - b).map((a) => Math.round(a * 100))).toEqual([-1, 16]);
  });

  it("garde l'aire de deux cellules qui se touchent par un coin", () => {
    const boucles = contoursCellules(g, (i) => i === 0 || i === 5);
    expect(Math.round(boucles.reduce((s, b) => s + aire(b), 0) * 100)).toBe(2);
    expect(contoursCellules(g, () => false)).toEqual([]);
  });
});
