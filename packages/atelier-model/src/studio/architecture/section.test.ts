import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, type StudioCommand, type StudioDocument } from "../document-2d.js";
import { studioPiecesStep } from "../export-3d.js";
import { exportStudioIfc } from "../ifc.js";
import { studioMesh3d } from "../mesh-3d.js";
import { studioEchelle, studioRotation, studioSymetrie } from "../transformations.js";
import { motifContourSection, STUDIO_LIMITES_SECTION } from "./section.js";
import { empriseStructurelle, metreStructurel, transformerStructurel, validerPoteau, validerPoutre, volumeStructurel } from "./structure.js";
import type { StudioBeam, StudioColumn, StudioSection } from "./types.js";

/** Sections d'un poteau et d'une poutre (STW-1097). Dimensions synthétiques : ni valeurs de projet, ni règles. */
const P = (x: number, y: number) => ({ x, y });
const L = [P(0, 0), P(0.4, 0), P(0.4, 0.1), P(0.1, 0.1), P(0.1, 0.3), P(0, 0.3)];
const poteau = (width: number, depth: number, section?: StudioSection): StudioColumn => ({ id: "p", type: "column", position: P(2, 3), rotation: 0, width, depth, height: 3, base: 1, ...(section ? { section } : {}) });
const poutre = (width: number, height: number, section?: StudioSection): StudioBeam => ({ id: "b", type: "beam", start: P(0, 0), end: P(3, 4), width, height, base: 2, ...(section ? { section } : {}) });
const doc = (...e: (StudioColumn | StudioBeam)[]): StudioDocument => applyStudioCommands(newStudioDocument("sections"), e.map((params) => ({ toolId: "studio.structure.element", params }) as StudioCommand));
const refus = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return "accepté"; };
/** Volume d'un maillage fermé, positif si ses faces regardent dehors. */
const volume = (m: { vertices: { x: number; y: number; z: number }[]; triangles: [number, number, number][] }) => m.triangles.reduce((v, t) => {
  const [p, q, r] = t.map((i) => m.vertices[i]!) as [typeof m.vertices[0], typeof m.vertices[0], typeof m.vertices[0]];
  return v + (p.x * (q.y * r.z - q.z * r.y) - p.y * (q.x * r.z - q.z * r.x) + p.z * (q.x * r.y - q.y * r.x)) / 6;
}, 0);
const bornes = (v: number[]) => [Math.min(...v), Math.max(...v)];
const I: StudioSection = { type: "i", web: 0.02, flange: 0.04 }, CONTOUR: StudioSection = { type: "contour", points: L };
const facettes = STUDIO_LIMITES_SECTION.cotesRond, rapportRond = (facettes / 2) * Math.sin((2 * Math.PI) / facettes) / Math.PI;

describe("sections ronde, en I et à contour saisi", () => {
  it("métré exact, maillage fermé orienté vers dehors, encombrement tenu, pour un poteau comme pour une poutre", () => {
    const cas: [number, number, StudioSection | undefined, number, number][] = [
      [0.3, 0.5, undefined, 0.15, 1], [0.4, 0.4, { type: "round" }, Math.PI * 0.04, rapportRond], [0.2, 0.5, I, 2 * 0.2 * 0.04 + 0.42 * 0.02, 1], [0.4, 0.3, CONTOUR, 0.06, 1],
    ];
    for (const [l, h, s, aire, k] of cas) {
      for (const e of [poteau(l, h, s), poutre(l, h, s)]) {
        const m = metreStructurel(e), g = volumeStructurel(e), longueur = e.type === "beam" ? 5 : 3;
        expect(m.section).toBeCloseTo(aire, 12);
        expect(m.volume).toBeCloseTo(aire * longueur, 12);
        expect(volume(g)).toBeCloseTo(aire * longueur * k, 9);
        const [zMin, zMax] = bornes(g.vertices.map((v) => v.z));
        expect([zMin, zMax!]).toEqual([expect.closeTo(e.base, 12), expect.closeTo(e.base + (e.type === "beam" ? h : 3), 12)]);
      }
      const x = bornes(empriseStructurelle(poteau(l, h, s)).map((p) => p.x)), y = bornes(empriseStructurelle(poteau(l, h, s)).map((p) => p.y));
      expect(x[1]! - x[0]!).toBeCloseTo(l, 12); expect(y[1]! - y[0]!).toBeCloseTo(h, 12);
      expect((x[0]! + x[1]!) / 2).toBeCloseTo(2, 12); expect((y[0]! + y[1]!) / 2).toBeCloseTo(3, 12);
    }
  });

  it("contour d'une poutre : x à droite et y vers le haut, vus depuis le début de l'axe", () => {
    // Axe vers +x : la droite est vers -y. L'aile basse du L déborde à droite.
    const g = volumeStructurel({ ...poutre(0.4, 0.3, CONTOUR), end: P(5, 0) });
    const bas = g.vertices.filter((v) => v.z < 2.05).map((v) => v.y), haut = g.vertices.filter((v) => v.z > 2.25).map((v) => v.y);
    expect(bornes(bas).map((v) => +v.toFixed(9))).toEqual([-0.2, 0.2]);
    expect(bornes(haut).map((v) => +v.toFixed(9))).toEqual([0.1, 0.2]);
  });

  it("un cylindre ne dessine que ses deux cercles", () => {
    expect(volumeStructurel(poteau(0.4, 0.4, { type: "round" })).edges).toHaveLength(2 * facettes);
    expect(volumeStructurel(poteau(0.4, 0.3, CONTOUR)).edges).toHaveLength(18);
  });

  it("copie, rotation, symétrie, échelle : le volume est l'image exacte de l'original et l'élément reste admis", () => {
    const t = [studioRotation(P(1, 1), 0.7), studioSymetrie(P(0, 0), P(1, 2)), studioEchelle(P(0, 0), 2, true), studioEchelle(P(0, 0), 2, false)];
    for (const s of [{ type: "round" } as const, I, CONTOUR]) for (const [k, x] of t.entries()) {
      const c = transformerStructurel(poteau(s.type === "i" ? 0.2 : 0.4, s.type === "contour" ? 0.3 : s.type === "i" ? 0.5 : 0.4, s), x, "c");
      const b = transformerStructurel(poutre(s.type === "i" ? 0.2 : 0.4, s.type === "contour" ? 0.3 : s.type === "i" ? 0.5 : 0.4, s), x, "b2");
      expect(validerPoteau(c, "p")).toEqual(c); expect(validerPoutre(b, "p")).toEqual(b);
      expect(volume(volumeStructurel(c))).toBeGreaterThan(0); expect(volume(volumeStructurel(b))).toBeGreaterThan(0);
      if (k === 3) continue;
      const image = (e: StudioColumn | StudioBeam) => volumeStructurel(e).vertices.map((v) => ({ ...x.point(v), z: x.volumes ? v.z * x.facteur : v.z }));
      for (const [avant, apres] of [[poteau(c.width / x.facteur, c.depth / x.facteur, s), c], [poutre(b.width / x.facteur, b.height / x.facteur, s), b]] as const) {
        const cible = volumeStructurel(apres).vertices;
        for (const v of image(avant)) expect(Math.min(...cible.map((w) => Math.hypot(v.x - w.x, v.y - w.y, v.z - w.z)))).toBeLessThan(s.type === "round" ? 0.05 : 1e-9);
      }
    }
    // Échelle en plan seule : la poutre s'allonge, un rond garde son diamètre.
    expect(transformerStructurel(poutre(0.4, 0.4, { type: "round" }), t[3]!)).toMatchObject({ width: 0.4, height: 0.4, end: P(6, 8) });
  });

  it("refus : contour croisé, trop fin, répété ; dimensions qui ne sont pas l'encombrement ; I impossible ; forme inconnue", () => {
    expect(motifContourSection(L)).toBeNull();
    expect(motifContourSection([...L].reverse())).toBeNull();
    expect(motifContourSection([P(0, 0), P(1, 1), P(1, 0), P(0, 1)])).toMatch(/se croisent/);
    expect(motifContourSection([P(0, 0), P(1, 0), P(1, 0.00005), P(0, 0.00005)])).toMatch(/trop fin/);
    // Un T dont l'âme est plus fine que la borne, et une pointe repliée sur son côté.
    expect(motifContourSection([P(0, 0), P(1, 0), P(1, 1), P(0.50005, 1), P(0.50005, 0.5), P(0.5, 0.5), P(0.5, 1), P(0, 1)])).toMatch(/trop fin/);
    expect(motifContourSection([P(0, 0), P(1, 0), P(0.5, 0.00005)])).toMatch(/trop fin/);
    expect(motifContourSection([P(0, 0), P(1, 0), P(2, 0)])).toMatch(/trop fin/);
    expect(motifContourSection([P(0, 0), P(1, 0), P(1, 1), P(0, 0)])).toMatch(/confondus/);
    expect(motifContourSection([P(0, 0), P(1, 0)])).toMatch(/trois points/);
    expect(refus(() => doc(poteau(0.5, 0.3, CONTOUR)))).toMatch(/encombrement/);
    expect(refus(() => doc(poteau(0.4, 0.3, { type: "round" })))).toMatch(/diamètre/);
    expect(refus(() => doc(poteau(0.02, 0.5, I)))).toMatch(/âme/);
    expect(refus(() => doc(poutre(0.2, 0.08, I)))).toMatch(/ailes/);
    expect(refus(() => doc(poteau(0.4, 0.4, { type: "tube" } as never)))).toMatch(/section/);
    expect(refus(() => doc(poteau(0.4, 0.4, { type: "round", rayon: 1 } as never)))).not.toBe("accepté");
  });

  it("IFC : profil exact de chaque section ; un rectangle s'écrit comme avant", () => {
    const ifc = (e: StudioColumn | StudioBeam) => exportStudioIfc(doc(e), { studyName: "Étude", variantName: "Variante", timestamp: "2026-10-26T00:00:00" });
    expect(ifc(poteau(0.4, 0.4, { type: "round" }))).toMatch(/IFCCIRCLEPROFILEDEF\(\.AREA\.,\$,#\d+,0\.2\)/);
    expect(ifc(poteau(0.2, 0.5, I))).toMatch(/IFCISHAPEPROFILEDEF\(\.AREA\.,\$,#\d+,0\.2,0\.5,0\.02,0\.04,\$,\$,\$\)/);
    expect(ifc(poutre(0.2, 0.5, I))).toMatch(/IFCDIRECTION\(\(0\.,1\.\)\)/);
    expect(ifc(poutre(0.4, 0.3, CONTOUR))).toContain("IFCARBITRARYCLOSEDPROFILEDEF");
    const simple = ifc(poteau(0.3, 0.5));
    expect(simple).toContain("IFCRECTANGLEPROFILEDEF"); expect(simple).not.toContain("SectionType");
  });

  it("document, vue 3D et STEP portent la même section ; la poutre s'écrit d'un bout à l'autre de son axe", () => {
    const d = doc(poteau(0.4, 0.4, { type: "round" }), poutre(0.4, 0.3, CONTOUR));
    expect(validateStudioDocument(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(studioMesh3d(d).architecture!.map((m) => +volume(m).toFixed(9))).toEqual([+(Math.PI * 0.12 * rapportRond).toFixed(9), 0.3]);
    const { pieces, bilan } = studioPiecesStep(d);
    expect(pieces).toHaveLength(2);
    expect(pieces[1]!.solides[0]).toHaveProperty("lissage");
    expect(bilan.remarques?.join()).toMatch(/prisme a 64 cotes/);
  });
});
