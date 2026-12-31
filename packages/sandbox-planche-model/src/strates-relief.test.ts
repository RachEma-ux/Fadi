import { describe, expect, it } from "vitest";
import { nombreStrates, stratesDuRelief, type ContourStrate } from "./strates-relief.js";

const grille = (n: number, pas: number, z: (x: number, y: number) => number, tour = 0) => Array.from({ length: n }, (_, i) =>
  Array.from({ length: n }, (_, j) => { const x = j * pas, y = i * pas; return { x: 500 + x * Math.cos(tour) - y * Math.sin(tour), y: -90 + x * Math.sin(tour) + y * Math.cos(tour), z: z(x, y) }; }));
const aire = (c: ContourStrate) => c.points.reduce((s, a, i) => { const b = c.points[(i + 1) % c.points.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2;
const aires = (l: readonly ContourStrate[]) => l.reduce((s, c) => s + aire(c), 0);
const lire = (g: Parameters<typeof stratesDuRelief>[0], e: number) => { const r = stratesDuRelief(g, e); if (!r.ok) throw new Error(r.motif); return r; };

describe("strates d'un relief (GWS-274)", () => {
  it("une pente régulière donne des bandes de surface exacte, de la plus large à la plus étroite", () => {
    const r = lire(grille(11, 1, (x) => x), 2);
    expect(r.strates).toHaveLength(5);
    expect(r.strates.map((s) => aires(s.contours))).toEqual([100, 80, 60, 40, 20].map((v) => expect.closeTo(v, 9)));
    expect(r.strates.every((s) => s.contours.length === 1 && s.contours[0]!.points.length === 4)).toBe(true);
    expect(r.empriseM).toEqual([expect.closeTo(10, 9), expect.closeTo(10, 9)]);
  });
  it("la première strate couvre toute l'emprise, l'empilement enveloppe le terrain", () => {
    const z = (x: number, y: number) => 100 + 3 * Math.sin(x / 2) + 2 * Math.cos(y / 3);
    const r = lire(grille(21, 1, z), 0.7);
    expect(aires(r.strates[0]!.contours)).toBeCloseTo(400, 9);
    expect(r.strates.length * 0.7).toBeGreaterThanOrEqual(r.hauteurReliefM);
    r.strates.reduce((avant, s) => { const a = aires(s.contours); expect(a).toBeLessThanOrEqual(avant + 1e-9); expect(a).toBeGreaterThan(0); return a; }, Infinity);
  });
  it("une cuvette donne un trou, deux sommets donnent deux morceaux", () => {
    const cuvette = lire(grille(21, 1, (x, y) => Math.hypot(x - 10, y - 10)), 4);
    expect(cuvette.strates[1]!.contours.map((c) => c.classe).sort()).toEqual(["exterieure", "interieure"]);
    const buttes = lire(grille(31, 1, (x, y) => Math.max(5 - Math.hypot(x - 7, y - 15), 5 - Math.hypot(x - 23, y - 15), 0)), 2);
    expect(buttes.strates[2]!.contours.map((c) => c.classe)).toEqual(["exterieure", "exterieure"]);
  });
  it("deux morceaux qui se touchent par un nœud restent séparés et fermés", () => {
    const r = lire(grille(3, 1, (x, y) => (x === y ? 1 : 0)), 1);
    expect(r.strates).toHaveLength(1);
    const selle = lire([[2, 0, 0], [0, 1, 0], [0, 0, 2]].map((l, i) => l.map((z, j) => ({ x: j, y: i, z }))), 1);
    expect(selle.strates[1]!.contours.every((c) => c.classe === "exterieure" && c.points.length >= 3)).toBe(true);
  });
  it("terrains à paliers : chaque strate a la surface du terrain qui atteint sa base, mesurée triangle par triangle", () => {
    // Tirage reproductible ; altitudes en nombres de 32 bits lues entre quatre points, comme celles d'un relief servi.
    let graine = 65;
    const hasard = () => { graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0; return graine / 2 ** 32; };
    const auDessus = (tri: readonly { x: number; y: number; z: number }[], base: number) => {
      const garde = tri.flatMap((p, k) => {
        const q = tri[(k + 1) % 3]!, dp = p.z - base, dq = q.z - base, t = dp / (dp - dq);
        const coupe = { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
        return [...(dp >= 0 ? [p] : []), ...((dp >= 0) !== (dq >= 0) ? [coupe] : [])];
      });
      return Math.abs(garde.reduce((s, a, i) => { const b = garde[(i + 1) % garde.length]!; return s + a.x * b.y - b.x * a.y; }, 0) / 2);
    };
    let controlees = 0;
    for (const [palier, maille, epaisseur] of [[1, 10, 1], [0.5, 5, 0.5], [0.1, 5, 0.5], [1, 3, 1]] as const) for (let essai = 0; essai < 25; essai++) {
      const n = 10, socle = 400 + Math.floor(hasard() * 100);
      const source = Array.from({ length: n }, () => Array.from({ length: n }, () => Math.fround(socle + Math.floor((hasard() * 5) / palier) * palier)));
      const lue = (x: number, y: number) => {
        const u = Math.min(x / maille, n - 1.001), v = Math.min(y / maille, n - 1.001), i = Math.floor(v), j = Math.floor(u), a = u - j, b = v - i;
        return source[i]![j]! * (1 - a) * (1 - b) + source[i]![j + 1]! * a * (1 - b) + source[i + 1]![j]! * (1 - a) * b + source[i + 1]![j + 1]! * a * b;
      };
      const g = grille(13, ((n - 1) * maille) / 12, lue, 0.3), r = lire(g, epaisseur);
      const triangles = g.slice(1).flatMap((l, i) => l.slice(1).flatMap((_, j) => [[g[i]![j]!, g[i]![j + 1]!, g[i + 1]![j + 1]!], [g[i]![j]!, g[i + 1]![j + 1]!, g[i + 1]![j]!]]));
      r.strates.forEach((s, k) => {
        expect(aires(s.contours), `palier ${palier}, essai ${essai}, strate ${s.numero}`).toBeCloseTo(triangles.reduce((t, tri) => t + auDessus(tri, r.basM + k * epaisseur), 0), 4);
        controlees++;
      });
    }
    expect(controlees).toBeGreaterThan(400);
  });
  it("le nord tourné ne change ni les surfaces ni l'emprise", () => {
    const z = (x: number, y: number) => x * 0.4 + y * 0.1;
    const droit = lire(grille(9, 2, z), 1), tourne = lire(grille(9, 2, z, 0.6), 1);
    expect(tourne.empriseM[0]).toBeCloseTo(droit.empriseM[0], 6);
    droit.strates.forEach((s, i) => expect(aires(tourne.strates[i]!.contours)).toBeCloseTo(aires(s.contours), 5));
  });
  it("un terrain plat fait une seule strate ; un relief multiple exact de l'épaisseur n'en ajoute pas", () => {
    expect(lire(grille(3, 1, () => 7), 1).strates).toHaveLength(1);
    expect(nombreStrates(10, 2)).toBe(5);
    expect(nombreStrates(10.01, 2)).toBe(6);
  });
  it("refuse avec son motif : lacune comptée, épaisseur absente, trop de strates, grille incomplète", () => {
    const g = grille(3, 1, (x) => x);
    expect(stratesDuRelief(g.map((l, i) => l.map((p, j) => (i === 1 && j === 1 ? null : p))), 1)).toEqual({ ok: false, motif: "lacunes", manquants: 1, total: 9 });
    expect(stratesDuRelief(g, NaN)).toEqual({ ok: false, motif: "epaisseur" });
    expect(stratesDuRelief(g, 0.001)).toEqual({ ok: false, motif: "nombre", nombre: 2000, max: 200 });
    expect(stratesDuRelief([g[0]!], 1)).toEqual({ ok: false, motif: "grille" });
  });
});
