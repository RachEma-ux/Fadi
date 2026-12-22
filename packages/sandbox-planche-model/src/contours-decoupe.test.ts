import { describe, expect, it } from "vitest";
import { analyserDecoupe, dxfContours, echelleProposeeDecoupe, svgContours, tailleDecoupeMm, type Point2 } from "./contours-decoupe.js";

const anneau = (...p: [number, number][]): Point2[] => [...p, p[0]!].map(([x, y]) => ({ x, y }));
const carre = (x: number, y: number, c: number) => anneau([x, y], [x + c, y], [x + c, y + c], [x, y + c]);
// Emprise du site : carré de 200 m centré sur l'origine du dessin.
const emprise = [{ x: -100, y: -100 }, { x: 100, y: -100 }, { x: 100, y: 100 }, { x: -100, y: 100 }];

describe("analyserDecoupe", () => {
  it("ramène à l'origine, classe extérieurs et trous, mesure la bande entre un trou et son bord", () => {
    const r = analyserDecoupe([[carre(10, 20, 30), carre(12, 22, 5)]], emprise);
    if (!r.ok) throw new Error(r.motif);
    expect(r.empriseM).toEqual([30, 30]);
    expect(r.contours[0]!.points[0]).toEqual({ x: 0, y: 0 });
    expect([r.exterieurs, r.interieurs]).toEqual([1, 1]);
    expect(r.bandeM).toBeCloseTo(2);
    expect(r.contacts).toEqual({ traitsCommuns: 0, ponctuels: 0, chevauchements: 0 });
    expect(r.plusPetitCoteM).toBe(5);
  });

  it("refuse un anneau ouvert ou dégénéré avec son nombre, sans le réparer", () => {
    const ouvert = carre(0, 0, 1).slice(0, -1);
    const plat = anneau([0, 0], [1, 0], [2, 0]);
    expect(analyserDecoupe([[carre(0, 0, 1)], [ouvert], [plat]], emprise)).toEqual({ ok: false, motif: "ouverts", ouverts: 2, total: 3 });
    expect(analyserDecoupe([], emprise)).toEqual({ ok: false, motif: "vide" });
  });

  it("compte un trait commun (coupé deux fois) et un chevauchement, sans rien fusionner", () => {
    const r = analyserDecoupe([[carre(0, 0, 10)], [carre(10, 0, 10)], [carre(30, 0, 10)], [carre(35, 5, 10)]], emprise);
    if (!r.ok) throw new Error(r.motif);
    expect(r.contacts).toEqual({ traitsCommuns: 1, ponctuels: 0, chevauchements: 1 });
    expect(r.exterieurs).toBe(4);
    expect(r.segmentsCommuns.length).toBeGreaterThan(0);
    // Bande la plus fine hors contacts : entre le deuxième et le troisième carré.
    expect(r.bandeM).toBeCloseTo(10);
  });

  it("un polygone contenu dans un autre est un chevauchement", () => {
    const r = analyserDecoupe([[carre(0, 0, 10)], [carre(2, 2, 2)]], emprise);
    expect(r.ok && r.contacts).toEqual({ traitsCommuns: 0, ponctuels: 0, chevauchements: 1 });
  });

  it("aperçu : seule la portion partagée est un trait commun, un contact par un coin n'en est pas un", () => {
    const r = analyserDecoupe([[carre(0, 0, 10)], [carre(10, 0, 10)]], emprise);
    expect(r.ok && r.segmentsCommuns).toEqual([[{ x: 10, y: 0 }, { x: 10, y: 10 }]]);
    const coin = analyserDecoupe([[carre(0, 0, 10)], [carre(10, 10, 10)]], emprise);
    expect(coin.ok && [coin.contacts, coin.segmentsCommuns]).toEqual([{ traitsCommuns: 0, ponctuels: 1, chevauchements: 0 }, []]);
  });

  it("un polygone placé dans le trou d'un autre n'est pas un chevauchement, et sa bande est mesurée", () => {
    const cour = [carre(0, 0, 100), carre(30, 30, 40)];
    const libre = analyserDecoupe([cour, [carre(30.25, 30.25, 39.5)]], emprise);
    expect(libre.ok && libre.contacts).toEqual({ traitsCommuns: 0, ponctuels: 0, chevauchements: 0 });
    expect(libre.ok && libre.bandeM).toBeCloseTo(0.25);
    const plein = analyserDecoupe([cour, [carre(30, 30, 40)]], emprise);
    expect(plein.ok && plein.contacts).toEqual({ traitsCommuns: 1, ponctuels: 0, chevauchements: 0 });
    const deborde = analyserDecoupe([cour, [carre(20, 40, 20)]], emprise);
    expect(deborde.ok && deborde.contacts).toEqual({ traitsCommuns: 0, ponctuels: 0, chevauchements: 1 });
  });

  it("deux polygones identiques, ou superposés avec un côté commun, se chevauchent", () => {
    for (const autre of [carre(0, 0, 100), anneau([0, 0], [50, 0], [50, 100], [0, 100]), anneau([0, 0], [0, 100], [50, 100], [50, 0])]) {
      const r = analyserDecoupe([[carre(0, 0, 100)], [autre]], emprise);
      expect(r.ok && r.contacts).toEqual({ traitsCommuns: 0, ponctuels: 0, chevauchements: 1 });
    }
  });

  it("compte les bords créés par l'emprise du site", () => {
    // Polygone coupé par le côté est de l'emprise (x = 100) : un segment sur la limite.
    const r = analyserDecoupe([[anneau([80, 0], [100, 0], [100, 20], [80, 20])]], emprise);
    expect(r.ok && r.bordsCoupes).toBe(1);
    expect(r.ok && r.segmentsBords).toHaveLength(1);
  });

  it("au-delà du budget, bandes et contacts sont non évalués", () => {
    const r = analyserDecoupe([[carre(0, 0, 1)], [carre(5, 5, 1)]], emprise, 10);
    expect(r.ok && [r.bandeM, r.contacts]).toEqual([null, null]);
  });
});

describe("taille, échelle proposée et fichiers", () => {
  it("taille en mm et échelle proposée entière, jamais appliquée", () => {
    expect(tailleDecoupeMm([200, 100], 1000)).toEqual([200, 100]);
    expect(echelleProposeeDecoupe([1200, 300], [600, 400])).toBe(2000);
  });

  it("SVG et DXF : 1:1 en mm, à l'origine, attribution présente, aucun nombre du site", () => {
    const r = analyserDecoupe([[carre(123456, 654321, 20), carre(123460, 654325, 5)]], [{ x: 123400, y: 654300 }, { x: 123500, y: 654300 }, { x: 123500, y: 654400 }, { x: 123400, y: 654400 }]);
    if (!r.ok) throw new Error(r.motif);
    const svg = svgContours(r.contours, 100, "© Producteur d'essai <test>");
    expect(svg).toContain('width="200mm" height="200mm"');
    expect(svg).toContain("Source : © Producteur d'essai &lt;test&gt;");
    expect(svg).toMatch(/id="exterieure"[\s\S]*id="interieure"/);
    const dxf = dxfContours(r.contours, 100, "© Producteur d'essai");
    expect(dxf.startsWith("999\nContours de découpe, 1:1, mm, échelle 1:100. Source : © Producteur d'essai\n")).toBe(true);
    expect(dxf).toContain("DECOUPE_EXTERIEURE");
    expect(dxf).toContain("DECOUPE_INTERIEURE");
    for (const f of [svg, dxf]) expect(f).not.toMatch(/12345|65432|Site/);
  });
});

describe("repère de la pièce", () => {
  it("nord tourné de 45° : la taille se mesure sur les côtés de l'emprise, pas sur la boîte tournée", () => {
    const t = (x: number, y: number) => ({ x: (x - y) / Math.SQRT2, y: (x + y) / Math.SQRT2 });
    const e = [t(-50, -50), t(50, -50), t(50, 50), t(-50, 50)];
    const poly = [[[t(-50, -50), t(50, -50), t(50, 50), t(-50, 50), t(-50, -50)]]];
    const r = analyserDecoupe(poly, e);
    if (!r.ok) throw new Error(r.motif);
    expect(r.empriseM[0]).toBeCloseTo(100);
    expect(r.empriseM[1]).toBeCloseTo(100);
    expect(r.bordsCoupes).toBe(4);
  });
});
