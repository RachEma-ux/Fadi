import { describe, expect, it } from "vitest";
import { calques3dm, classerDecales, dxfStrates, gravureSuivante, svgStrates, tracesStrates, type TraceDecoupe } from "./decoupe-strates.js";
import { stratesDuRelief } from "./strates-relief.js";

const grille = (f: (x: number, y: number) => number, n = 5) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => ({ x: j, y: i, z: f(j, i) })));
const strates = (f: (x: number, y: number) => number, e: number) => { const r = stratesDuRelief(grille(f), e); if (!r.ok) throw new Error(r.motif); return r; };
const carre = (x: number, y: number, c: number) => [{ x, y }, { x: x + c, y }, { x: x + c, y: y + c }, { x, y: y + c }];

describe("planches de découpe d'un relief en strates", () => {
  it("gravure : une strate au milieu reste un contour fermé, à sa taille finie", () => {
    const r = strates((x, y) => (x === 2 && y === 2 ? 2 : 0), 1);
    const [g, ...reste] = gravureSuivante(r.strates[1]!, 100, r.empriseM);
    expect(reste).toEqual([]);
    expect(g!.ferme).toBe(true);
    for (const p of g!.points) expect(Math.abs(p.x - 20) + Math.abs(p.y - 20)).toBeLessThanOrEqual(10 + 1e-9);
  });

  it("gravure : ce qui suit le bord du relief n'est pas gravé, il est déjà coupé", () => {
    // Pente régulière vers l'est : la strate suivante touche trois bords, un seul trait nord-sud reste à graver.
    const r = strates((x) => x, 2);
    const g = gravureSuivante(r.strates[1]!, 1000, r.empriseM);
    expect(g).toHaveLength(1);
    expect(g[0]!.ferme).toBe(false);
    expect(g[0]!.points.every((p) => Math.abs(p.x - 2) < 1e-9)).toBe(true);
    expect(g[0]!.points.map((p) => p.y).sort()).toEqual([0, 4]);
  });

  it("classe les contours décalés par leur sens et écarte ceux sans surface", () => {
    expect(classerDecales([carre(0, 0, 2), [...carre(0, 0, 1)].reverse(), [{ x: 0, y: 0 }, { x: 1, y: 1 }]]).map((c) => c.classe)).toEqual(["exterieure", "interieure"]);
  });

  const traces: TraceDecoupe[] = [{ classe: "exterieure", ferme: true, points: carre(0, 0, 40) }, { classe: "gravure", ferme: false, points: [{ x: 5, y: 0 }, { x: 5, y: 40 }] }];
  const poses = tracesStrates([{ numero: 1, traces }, { numero: 2, traces: [traces[0]!] }], [100, 50], 0.2);

  it("pose une strate par plateau, à un demi-trait des bords", () => {
    expect(poses.map((t) => [t.strate, t.points[0]])).toEqual([[1, { x: 0.1, y: 0.1 }], [1, { x: 5.1, y: 0.1 }], [2, { x: 100.1, y: 0.1 }]]);
  });

  it("SVG : 1:1, un groupe par strate, gravure avant coupe, source sans balise", () => {
    const svg = svgStrates(poses, [100, 50], 500, "© <Essai>");
    expect(svg).toContain('width="200mm" height="50mm" viewBox="0 0 200 50"');
    expect(svg).toContain("2 plateaux côte à côte, 1:1, mm, échelle 1:500. Source : © &lt;Essai&gt;");
    expect(svg.match(/id="strate-\d"/g)).toEqual(['id="strate-1"', 'id="strate-2"']);
    expect(svg.indexOf('data-classe="gravure"')).toBeLessThan(svg.indexOf('data-classe="exterieure"'));
    expect(svg).toContain('d="M5.1 49.9 L5.1 9.9" fill="none"');
  });

  it("DXF : contours fermés, gravure ouverte, calques des gabarits, source en commentaire", () => {
    const dxf = dxfStrates(poses, 500, "Producteur\nligne");
    expect(dxf.startsWith("999\nRelief en strates, 2 plateaux")).toBe(true);
    expect(dxf).toContain("Producteur ligne");
    for (const c of ["DECOUPE_EXTERIEURE", "GRAVURE"]) expect(dxf).toContain(c);
    expect(dxf.match(/\n90\n4\n70\n1\n10\n/g)).toHaveLength(2);
    expect(dxf.match(/\n90\n2\n70\n0\n10\n/g)).toHaveLength(1);
  });

  it("3DM : un calque par classe présente, courbes fermées par leur premier point, strate nommée", () => {
    const c = calques3dm(poses);
    expect(c.map((x) => [x.nom, x.couleur, x.courbes.map((y) => [y.nom, y.points.length])])).toEqual([
      ["DECOUPE_EXTERIEURE", { r: 214, g: 40, b: 40, a: 255 }, [["Strate 1", 5], ["Strate 2", 5]]],
      ["GRAVURE", { r: 42, g: 138, b: 62, a: 255 }, [["Strate 1", 2]]]]);
  });
});
