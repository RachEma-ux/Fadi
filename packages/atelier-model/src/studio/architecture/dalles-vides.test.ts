import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, type StudioCommand, type StudioDocument } from "../document-2d.js";
import { exportStudioDxf, exportStudioSvg } from "../export.js";
import { exportStudioIfc } from "../ifc.js";
import { studioMesh3d } from "../mesh-3d.js";
import { quantitesStudio } from "../quantites.js";
import { studioPiecesStep } from "../export-3d.js";
import { prism, studioTrapezesPerces } from "../exporteurs/maillage.js";
import { studioSignedArea } from "../courbes.js";
import type { StudioPoint } from "../noyau/types.js";
import { aireNetteDalle, metreStructurel, motifVidesDalle, positionDansAnneau, transformerStructurel, validerDalle, volumeStructurel } from "./structure.js";
import type { StudioSlab } from "./types.js";

/**
 * LOD-S2 : vides d'une dalle et statut de son épaisseur, extension additive de `StudioSlab`. Géométrie synthétique
 * (carrés et forme en C de mètres entiers), pas des valeurs de projet.
 */

const P = (x: number, y: number): StudioPoint => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
const dalle = (over: Partial<StudioSlab> = {}): StudioSlab => ({ id: "d1", type: "slab", contour: rect(0, 0, 10, 10), thickness: 0.25, base: -0.25, ...over });
const refus = (f: () => unknown): string => { try { f(); } catch (e) { return (e as Error).message; } return "accepté"; };
const avec = (...cs: unknown[]): StudioDocument => applyStudioCommands(newStudioDocument("lod-s2"), cs as StudioCommand[]);
const structure = (e: StudioSlab) => ({ toolId: "studio.structure.element", params: e });

function volumeMaillage(m: { vertices: { x: number; y: number; z: number }[]; triangles: [number, number, number][] }): number {
  let v = 0;
  for (const [a, b, c] of m.triangles) {
    const p = m.vertices[a]!, q = m.vertices[b]!, r = m.vertices[c]!;
    v += (p.x * (q.y * r.z - q.z * r.y) - p.y * (q.x * r.z - q.z * r.x) + p.z * (q.x * r.y - q.y * r.x)) / 6;
  }
  return v;
}
/** Aire couverte par les faces horizontales du dessus (normale +z) et centres de ces faces. */
function dessus(m: { vertices: { x: number; y: number; z: number }[]; triangles: [number, number, number][] }, z: number) {
  let aire = 0;
  const centres: StudioPoint[] = [];
  for (const t of m.triangles) {
    const [p, q, r] = t.map((i) => m.vertices[i]!) as [{ x: number; y: number; z: number }, { x: number; y: number; z: number }, { x: number; y: number; z: number }];
    if (p.z !== z || q.z !== z || r.z !== z) continue;
    aire += studioSignedArea([p, q, r]);
    centres.push(P((p.x + q.x + r.x) / 3, (p.y + q.y + r.y) / 3));
  }
  return { aire, centres };
}

/** Deux vides qui partagent un côté, et un vide en forme de C qui loge un autre vide dans son creux (sans le toucher). */
const VIDE_A = rect(1, 1, 3, 3);
const VIDE_B = rect(3, 1, 5, 3); // touche VIDE_A le long de x = 3
const VIDE_C = [P(6, 5), P(9, 5), P(9, 6), P(7, 6), P(7, 8), P(9, 8), P(9, 9), P(6, 9)]; // C ouvert vers +x, aire 3 + 2 + 3 = 8
const VIDE_LOGE = rect(7.5, 6.5, 8.5, 7.5); // dans le creux du C
const VIDE_LOGE_CONTACT = rect(7, 6.5, 8, 7.5); // touche le dos du C le long de x = 7

describe("LOD-S2 · documents antérieurs inchangés (témoin de relecture)", () => {
  it("une dalle sans vides ni statut se relit telle quelle : mêmes clés, même maillage, même métré", () => {
    const d = dalle({ thickness: 0.2, base: 3 });
    const lue = validerDalle(d, "d");
    expect(Object.keys(lue).sort()).toEqual(["base", "contour", "id", "thickness", "type"]);
    expect(volumeStructurel(lue)).toEqual(prism(lue.contour, 3, 3.2, false));
    expect(metreStructurel(lue)).toEqual({ hauteur: 0.2, surface: 100, perimetre: 40, volume: 100 * 0.2 });
    const doc = avec(structure(d));
    expect(validateStudioDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    expect(exportStudioSvg(doc)).not.toContain("data-vide");
    const ifc = exportStudioIfc(doc, { studyName: "E", variantName: "V", timestamp: "2026-12-22T00:00:00Z" });
    expect(ifc).toContain("IFCARBITRARYCLOSEDPROFILEDEF");
    expect(ifc).not.toContain("IFCARBITRARYPROFILEDEFWITHVOIDS");
    expect(ifc).toMatch(/'Thickness'/);
    expect(ifc).toMatch(/'Volume'/);
  });
});

describe("LOD-S2 · vides d'une dalle", () => {
  it("deux vides qui se touchent ne sont comptés qu'une fois et ne cassent pas le solide", () => {
    const d = validerDalle(dalle({ holes: [VIDE_A, VIDE_B] }), "d");
    expect(aireNetteDalle(d)).toBe(100 - 4 - 4);
    const morceaux = studioTrapezesPerces(d.contour, d.holes!);
    expect(morceaux.reduce((s, m) => s + studioSignedArea(m), 0)).toBeCloseTo(92, 9);
    const m = volumeStructurel(d);
    expect(volumeMaillage(m)).toBeCloseTo(92 * 0.25, 9);
    const { aire, centres } = dessus(m, 0);
    expect(aire).toBeCloseTo(92, 9);
    for (const c of centres) {
      expect(positionDansAnneau(c, d.contour)).toBe("dedans");
      for (const v of d.holes!) expect(positionDansAnneau(c, v)).toBe("dehors");
    }
  });

  it("un vide logé dans le creux d'un vide en C, avec ou sans contact, garde l'aire nette et le solide", () => {
    for (const loge of [VIDE_LOGE, VIDE_LOGE_CONTACT]) {
      const d = validerDalle(dalle({ holes: [VIDE_C, loge] }), "d");
      expect(aireNetteDalle(d)).toBeCloseTo(100 - 8 - 1, 12);
      const m = volumeStructurel(d);
      expect(volumeMaillage(m)).toBeCloseTo(91 * 0.25, 9);
      const { aire, centres } = dessus(m, 0);
      expect(aire).toBeCloseTo(91, 9);
      for (const c of centres) for (const v of d.holes!) expect(positionDansAnneau(c, v)).toBe("dehors");
    }
  });

  it("refuse, avec son motif, un vide qui recouvre, contient, double un autre vide ou sort du contour", () => {
    expect(motifVidesDalle(rect(0, 0, 10, 10), [rect(1, 1, 3, 3), rect(2, 2, 4, 4)])).toEqual({ indice: 1, raison: "vide qui recouvre le vide 0" });
    expect(motifVidesDalle(rect(0, 0, 10, 10), [rect(1, 1, 5, 5), rect(2, 2, 3, 3)])?.raison).toBe("vide qui recouvre le vide 0");
    expect(motifVidesDalle(rect(0, 0, 10, 10), [rect(1, 1, 3, 3), rect(1, 1, 3, 3)])?.raison).toBe("vide qui recouvre le vide 0");
    // Recouvrement sans croisement propre : un côté passe par les sommets de l'autre vide.
    expect(motifVidesDalle(rect(0, 0, 10, 10), [rect(1, 1, 3, 3), rect(1, 2, 3, 4)])?.raison).toBe("vide qui recouvre le vide 0");
    expect(motifVidesDalle(rect(0, 0, 10, 10), [rect(0, 1, 2, 3)])?.raison).toBe("vide hors du contour de la dalle ou au contact de son bord");
    expect(motifVidesDalle(rect(0, 0, 10, 10), [rect(8, 8, 12, 12)])?.raison).toBe("vide hors du contour de la dalle ou au contact de son bord");
    expect(refus(() => validerDalle(dalle({ holes: [VIDE_A, rect(2, 2, 4, 4)] }), "d"))).toMatch(/d\.holes\[1\].*vide qui recouvre le vide 0/);
    expect(refus(() => validerDalle(dalle({ holes: [[P(1, 1), P(2, 2), P(1, 2), P(2, 1)]] }), "d"))).toMatch(/d\.holes\[0\].*vide fermé simple attendu/);
    expect(refus(() => validerDalle({ ...dalle(), holes: "x" }, "d"))).not.toBe("accepté");
  });

  it("une symétrie retourne aussi les vides ; une translation les emporte", () => {
    const d = validerDalle(dalle({ holes: [VIDE_A] }), "d");
    const t = transformerStructurel(d, { point: (p: StudioPoint) => P(-p.x, p.y), angle: (a: number) => a, facteur: 1, volumes: false, miroir: true } as never, "d2");
    expect(t.holes![0]).toEqual([...VIDE_A].map((p) => P(-p.x, p.y)).reverse());
    expect(validerDalle(t, "t").holes).toHaveLength(1);
  });
});

describe("LOD-S2 · épaisseur de représentation", () => {
  const d = dalle({ holes: [VIDE_A, VIDE_B], statutEpaisseur: "representation" });
  const doc = avec(structure(d));

  it("est dessinée, mais aucune hauteur ni aucun volume n'en est dérivé", () => {
    expect(validerDalle(d, "d").statutEpaisseur).toBe("representation");
    expect(refus(() => validerDalle({ ...d, statutEpaisseur: "bet" }, "d"))).toMatch(/statut d'épaisseur/);
    expect(metreStructurel(d)).toEqual({ hauteur: null, surface: 92, perimetre: 40, volume: null });
    const q = quantitesStudio(doc).objets.find((o) => o.objetId === "d1")!;
    expect(q.valeurs.find((v) => v.grandeur === "volume")).toMatchObject({ valeur: null, motif: "epaisseur-representation" });
    expect(q.valeurs.find((v) => v.grandeur === "hauteur")).toMatchObject({ valeur: null, motif: "epaisseur-representation" });
    expect(q.valeurs.find((v) => v.grandeur === "surface")?.valeur).toBe(92);
    const solide = studioMesh3d(doc).architecture?.find((s) => s.id === "d1");
    expect(solide && volumeMaillage(solide)).toBeCloseTo(92 * 0.25, 9);
  });

  it("IFC : profil percé, épaisseur écrite comme représentation, sans épaisseur ni volume", () => {
    const ifc = exportStudioIfc(doc, { studyName: "E", variantName: "V", timestamp: "2026-12-22T00:00:00Z" });
    // Les deux vides partagent un côté : le profil les écrit réunis (IP-1b), « Voids » garde le nombre déclaré.
    expect(ifc).toMatch(/IFCARBITRARYPROFILEDEFWITHVOIDS\(\.AREA\.,\$,#\d+,\(#\d+\)\)/);
    expect(ifc).toMatch(/'RepresentationThickness'/);
    expect(ifc).toMatch(/'ThicknessStatus'/);
    expect(ifc).toMatch(/'Voids',\$,IFCINTEGER\(2\)/);
    expect(ifc).not.toMatch(/'Thickness'/);
    expect(ifc).not.toMatch(/'Volume'/);
  });

  it("SVG et DXF dessinent les vides ; STEP réunit des prismes de la seule surface nette", () => {
    const svg = exportStudioSvg(doc);
    expect(svg.match(/data-vide=""/g)).toHaveLength(2);
    const dxf = exportStudioDxf(doc);
    expect(dxf.match(/POLYLINE/g)!.length).toBe(3);
    const piece = studioPiecesStep(doc).pieces.find((p) => p.nom.includes("d1"))!;
    const aire = piece.solides.reduce((s, x) => s + ("extrusion" in x ? Math.abs(studioSignedArea(x.extrusion.profil)) : 0), 0);
    expect(aire).toBeCloseTo(92, 9);
  });
});
