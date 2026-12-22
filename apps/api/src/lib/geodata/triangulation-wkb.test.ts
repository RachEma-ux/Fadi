import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { airePolygone, lirePolygonesWkb, triangulerPolygone, triangulerWkb, type Polygone } from "./triangulation-wkb.js";

type P = [number, number];
const ferme = (a: P[]): P[] => [...a, a[0]!];
/** WKB d'un Polygon ou MultiPolygon 2D (ordre NDR par défaut). */
function wkb(polygones: P[][][], { le = true, multi = polygones.length > 1, type }: { le?: boolean; multi?: boolean; type?: number } = {}): string {
  const parties: Buffer[] = [];
  const u32 = (n: number) => { const b = Buffer.alloc(4); le ? b.writeUInt32LE(n) : b.writeUInt32BE(n); return b; };
  const f64 = (n: number) => { const b = Buffer.alloc(8); le ? b.writeDoubleLE(n) : b.writeDoubleBE(n); return b; };
  const polygone = (anneaux: P[][]) => {
    parties.push(Buffer.from([le ? 1 : 0]), u32(type ?? 3), u32(anneaux.length));
    for (const a of anneaux) { parties.push(u32(a.length)); for (const [x, y] of a) parties.push(f64(x), f64(y)); }
  };
  if (multi) { parties.push(Buffer.from([le ? 1 : 0]), u32(6), u32(polygones.length)); polygones.forEach(polygone); }
  else polygone(polygones[0]!);
  return Buffer.concat(parties).toString("hex");
}

/** Aire totale des triangles d'une surface. */
function aireTriangles(s: { positions: number[]; triangles: number[] }): number {
  let a = 0;
  for (let i = 0; i < s.triangles.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map(k => s.triangles[i + k]! * 2).map(j => [s.positions[j]!, s.positions[j + 1]!] as const);
    a += Math.abs((q![0] - p![0]) * (r![1] - p![1]) - (r![0] - p![0]) * (q![1] - p![1])) / 2;
  }
  return a;
}

const carre: P[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
const enL: P[] = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
const trou: P[] = [[3, 3], [3, 7], [7, 7], [7, 3]];

describe("GDE-L11 · triangulation des surfaces L02 sans GEOS (règle 7)", () => {
  it("lit un Polygon NDR et XDR, et refuse la 3D, un autre type et un WKB tronqué", () => {
    for (const le of [true, false]) assert.deepEqual(lirePolygonesWkb(wkb([[ferme(carre)]], { le })), [{ exterieur: ferme(carre), trous: [] }]);
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]], { type: 1003 })), null, "Polygon Z (ISO)");
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]], { type: 0x80000003 })), null, "Polygon Z (EWKB)");
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]], { type: 2 })), null, "LineString");
    assert.equal(lirePolygonesWkb(wkb([[ferme(carre)]]).slice(0, -2)), null, "tronqué");
  });

  it("garde l'aire d'un carré, d'une forme concave, d'un polygone troué et d'un MultiPolygon", () => {
    const cas: [string, P[][][], number][] = [
      ["carré", [[ferme(carre)]], 100],
      ["en L (concave)", [[ferme(enL)]], 500],
      ["troué", [[ferme(carre), ferme(trou)]], 84],
      ["deux parties", [[ferme(carre)], [ferme(enL.map(([x, y]) => [x + 100, y] as P))]], 600],
    ];
    for (const [nom, polygones, aire] of cas) {
      const s = triangulerWkb(wkb(polygones));
      assert.ok(s, nom);
      assert.ok(Math.abs(aireTriangles(s) - aire) < 1e-9, `${nom} : ${aireTriangles(s)} ≠ ${aire}`);
      assert.equal(s.triangles.length % 3, 0);
      assert.ok(s.triangles.every(i => i >= 0 && i < s.positions.length / 2), `${nom} : indices`);
    }
  });

  it("ne pose aucun triangle dans un trou ni hors du contour", () => {
    const p: Polygone = { exterieur: ferme(carre), trous: [ferme(trou)] };
    const s = triangulerPolygone(p)!;
    for (let i = 0; i < s.triangles.length; i += 3) {
      const pts = [0, 1, 2].map(k => [s.positions[s.triangles[i + k]! * 2]!, s.positions[s.triangles[i + k]! * 2 + 1]!]);
      const g = [(pts[0]![0]! + pts[1]![0]! + pts[2]![0]!) / 3, (pts[0]![1]! + pts[1]![1]! + pts[2]![1]!) / 3];
      assert.ok(g[0]! > 0 && g[0]! < 10 && g[1]! > 0 && g[1]! < 10, "dans le contour");
      assert.ok(!(g[0]! > 3 && g[0]! < 7 && g[1]! > 3 && g[1]! < 7), "hors du trou");
    }
    assert.equal(airePolygone(p), 84);
  });

  it("refuse un contour croisé (nœud papillon) et un contour dégénéré", () => {
    assert.equal(triangulerPolygone({ exterieur: ferme([[0, 0], [10, 10], [10, 0], [0, 10]]), trous: [] }), null);
    assert.equal(triangulerPolygone({ exterieur: ferme([[0, 0], [5, 0], [10, 0]]), trous: [] }), null);
  });
});
