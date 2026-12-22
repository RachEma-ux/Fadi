import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, type StudioCommand, type StudioDocument } from "../document-2d.js";
import { exportStudioSvg } from "../export.js";
import { exportStudioObj, exportStudioStl, studioPiecesStep } from "../export-3d.js";
import { exportStudioGltf } from "../export-gltf.js";
import { exportStudioIfc } from "../ifc.js";
import { quantitesStudio } from "../quantites.js";
import { comparerElementsStudio } from "../comparaison.js";
import { studioFusionnerVariantes } from "../fusion-variantes.js";
import { applyToStudioHistory, createStudioHistory, undoStudioHistory } from "../history.js";
import { lireIfcStudio } from "../import-ifc/import-ifc.js";
import { studioSignedArea } from "../courbes.js";
import type { StudioPoint } from "../noyau/types.js";
import { metreStructurel, volumeStructurel } from "./structure.js";
import type { StudioSlab } from "./types.js";
import { surfaceNetteDalle } from "../noyau/vides-dalle.js";

/**
 * IP-1a, point 1 : vides d'une dalle (`StudioSlab.holes`, champ LOD-S2), compléments de la fiche (§ 1 et § 4). Dalle
 * synthétique de 6 × 5 m, vide de 1 × 2 m, épaisseur 0,2 m : données de test, pas des valeurs de projet.
 */

const P = (x: number, y: number): StudioPoint => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
const VIDE_1 = rect(1, 1, 2, 3); // 1 × 2 m
const VIDE_2 = rect(4, 1, 5, 2); // 1 × 1 m
const dalle = (holes?: StudioPoint[][], over: Partial<StudioSlab> = {}): StudioSlab =>
  ({ id: "d1", type: "slab", contour: rect(0, 0, 6, 5), thickness: 0.2, base: 0, ...(holes ? { holes } : {}), ...over });
const avec = (...cs: unknown[]): StudioDocument => applyStudioCommands(newStudioDocument("ip-1a"), cs as StudioCommand[]);
const structure = (e: StudioSlab) => ({ toolId: "studio.structure.element", params: e });
const slab = (d: StudioDocument, id = "d1") => (d.architecture ?? []).find((x) => x.id === id) as StudioSlab;

type Maillage = { vertices: { x: number; y: number; z: number }[]; triangles: [number, number, number][] };
function volumeMaillage(m: Maillage): number {
  let v = 0;
  for (const [a, b, c] of m.triangles) {
    const p = m.vertices[a]!, q = m.vertices[b]!, r = m.vertices[c]!;
    v += (p.x * (q.y * r.z - q.z * r.y) - p.y * (q.x * r.z - q.z * r.x) + p.z * (q.x * r.y - q.y * r.x)) / 6;
  }
  return v;
}
/**
 * Maillage fermé et orienté : sommets fusionnés par position, chaque arête orientée a → b se retrouve exactement une
 * fois en b → a (aucun bord libre, aucune arête partagée par plus de deux faces, orientations cohérentes).
 */
function ferme(m: Maillage): boolean {
  const cle = (i: number) => { const v = m.vertices[i]!; return `${v.x.toFixed(9)},${v.y.toFixed(9)},${v.z.toFixed(9)}`; };
  const aretes = new Map<string, number>();
  for (const t of m.triangles) for (let k = 0; k < 3; k++) {
    const a = cle(t[k]!), b = cle(t[(k + 1) % 3]!);
    if (a === b) return false;
    aretes.set(`${a}>${b}`, (aretes.get(`${a}>${b}`) ?? 0) + 1);
  }
  for (const [ab, n] of aretes) {
    const [a, b] = ab.split(">");
    if (n !== 1 || aretes.get(`${b}>${a}`) !== 1) return false;
  }
  return true;
}
/** Volume d'un STL ASCII (facettes lues telles qu'écrites). */
function volumeStl(stl: string): number {
  const facettes = [...stl.matchAll(/outer loop\s+vertex ([^\n]+)\s+vertex ([^\n]+)\s+vertex ([^\n]+)\s+endloop/g)];
  const m: Maillage = { vertices: [], triangles: [] };
  for (const f of facettes) {
    const i = m.vertices.length;
    for (const s of [f[1]!, f[2]!, f[3]!]) { const [x, y, z] = s.trim().split(/\s+/).map(Number) as [number, number, number]; m.vertices.push({ x, y, z }); }
    m.triangles.push([i, i + 1, i + 2]);
  }
  return volumeMaillage(m);
}
const META = { studyName: "IP-1a", variantName: "vides", timestamp: "2026-12-22T00:00:00Z" };

describe("IP-1a · métré d'une dalle percée (fiche § 4.3)", () => {
  it("6 × 5 m, vide 1 × 2 m, 0,2 m : surface nette 28 m², volume 5,6 m³, périmètre du contour 22 m", () => {
    const m = metreStructurel(dalle([VIDE_1]));
    expect(m.surface).toBeCloseTo(28, 12);
    expect(m.volume).toBeCloseTo(5.6, 12);
    expect(m.perimetre).toBeCloseTo(22, 12);
    // Le métré Studio (tableau et CSV) reprend les mêmes valeurs, sans règle cachée.
    const q = quantitesStudio(avec(structure(dalle([VIDE_1])))).objets.find((o) => o.objetId === "d1")!;
    expect(q.nature).toBe("dalle");
    const v = Object.fromEntries(q.valeurs.map((x) => [x.grandeur, x.valeur]));
    expect(v["surface"]).toBeCloseTo(28, 12);
    expect(v["volume"]).toBeCloseTo(5.6, 12);
    expect(v["perimetre"]).toBeCloseTo(22, 12);
    expect(v["hauteur"]).toBeCloseTo(0.2, 12);
  });
});

describe("IP-1a · dalle à 0, 1 et 2 vides : volume et maillage fermé (fiche § 4.1)", () => {
  for (const [n, holes, attendu] of [[0, undefined, 6], [1, [VIDE_1], 5.6], [2, [VIDE_1, VIDE_2], 5.4]] as const) {
    it(`${n} vide(s) : volume ${attendu} m³, maillage fermé et orienté, mêmes valeurs en OBJ, STL et STEP`, () => {
      const e = dalle(holes ? [...holes] : undefined);
      const g = volumeStructurel(e) as Maillage;
      expect(ferme(g)).toBe(true);
      expect(volumeMaillage(g)).toBeCloseTo(attendu, 9);
      expect(metreStructurel(e).volume).toBeCloseTo(attendu, 12);
      const d = avec(structure(e));
      // STL : facettes écrites, même volume.
      expect(volumeStl(exportStudioStl(d))).toBeCloseTo(attendu, 6);
      // OBJ : une entrée nommée par la dalle.
      expect(exportStudioObj(d)).toMatch(/^o d1$/m);
      // glTF : un maillage pour la dalle, tampon non vide.
      const gltf = JSON.parse(exportStudioGltf(d)) as { meshes: unknown[]; buffers: { byteLength: number }[] };
      expect(gltf.meshes.length).toBeGreaterThanOrEqual(1);
      expect(gltf.buffers[0]!.byteLength).toBeGreaterThan(0);
      // STEP : pièces de la seule surface nette (prismes juxtaposés), volume exact.
      const piece = studioPiecesStep(d).pieces.find((p) => p.nom === "d1")!;
      const vol = piece.solides.reduce((s, x) => s + ("extrusion" in x ? Math.abs(studioSignedArea(x.extrusion.profil)) * x.extrusion.hauteur : 0), 0);
      expect(vol).toBeCloseTo(attendu, 9);
      // Rapport d'export STEP : une dalle percée est annoncée comme une seule dalle, au volume net exact.
      const bilan = studioPiecesStep(d).bilan;
      if (n === 0) expect(bilan).not.toHaveProperty("remarques");
      else expect(bilan.remarques).toEqual([`dalle d1 : une seule dalle, ecrite en ${piece.solides.length} prismes juxtaposes de sa surface nette (${n} vide(s) deduit(s)), volume net exact`]);
    });
  }
});

describe("IP-1a · maillage conforme : aucun sommet en T", () => {
  it("vide en C qui loge un autre vide sans le toucher : maillage fermé, volume net exact", () => {
    const C = [P(1, 1), P(4, 1), P(4, 2), P(2, 2), P(2, 3), P(4, 3), P(4, 4), P(1, 4)]; // aire 3 + 1 + 3 = 7
    const loge = rect(2.5, 2.25, 3.5, 2.75); // aire 0,5
    const g = volumeStructurel(dalle([C, loge])) as Maillage;
    expect(ferme(g)).toBe(true);
    expect(volumeMaillage(g)).toBeCloseTo((30 - 7 - 0.5) * 0.2, 9);
  });
});

describe("IP-1b · vides qui se touchent : aucune paroi nulle, volume net exact", () => {
  const nette = (holes: StudioPoint[][]) => surfaceNetteDalle(rect(0, 0, 6, 5), holes);
  const cas: [string, StudioPoint[][], number, number][] = [
    ["côté entier commun", [rect(1, 1, 2, 3), rect(2, 1, 3, 3)], 4, 1],
    ["partie de côté commune", [rect(1, 1, 2, 3), rect(2, 2, 3, 4)], 4, 1],
    ["côté oblique commun", [[P(1, 1), P(3, 1), P(2, 3)], [P(3, 1), P(4, 3), P(2, 3)]], 2 + 2, 1],
    ["trois vides en suite, un quatrième à part", [rect(1, 1, 2, 2), rect(2, 1, 3, 2), rect(3, 1, 4, 2), rect(1, 3, 2, 4)], 4, 2],
  ];
  for (const [nom, holes, aire, restants] of cas) it(`${nom} : réunis, maillage fermé, STEP et IFC sans contact`, () => {
    const r = nette(holes);
    expect(r).toMatchObject({ reunis: true, motif: null });
    expect(r.anneaux).toHaveLength(1 + restants);
    const e = dalle(holes), g = volumeStructurel(e) as Maillage;
    expect(ferme(g)).toBe(true);
    expect(volumeMaillage(g)).toBeCloseTo((30 - aire) * 0.2, 9);
    expect(metreStructurel(e).volume).toBeCloseTo((30 - aire) * 0.2, 9);
    const d = avec(structure(e));
    expect(volumeStl(exportStudioStl(d))).toBeCloseTo((30 - aire) * 0.2, 6);
    expect(exportStudioIfc(d, META).match(/IFCARBITRARYPROFILEDEFWITHVOIDS\([^;]*\(([^)]*)\)\)/)![1]!.split(",")).toHaveLength(restants);
  });

  it("vides sans contact : anneaux rendus tels quels", () => {
    expect(nette([VIDE_1, VIDE_2])).toMatchObject({ reunis: false, motif: null });
  });

  it("coin commun, îlot isolé, vide superposé : jamais présentés comme une dalle simple ; volume du maillage toujours net", () => {
    const coin = [rect(1, 1, 2, 2), rect(2, 2, 3, 3)];
    expect(nette(coin).motif).toBe("coin");
    expect(volumeMaillage(volumeStructurel(dalle(coin)) as Maillage)).toBeCloseTo((30 - 2) * 0.2, 9);
    const cadre = [rect(1, 1, 4, 2), rect(1, 3, 4, 4), rect(1, 2, 2, 3), rect(3, 2, 4, 3)];
    expect(nette(cadre).motif).toBe("ilot");
    const g = volumeStructurel(dalle(cadre)) as Maillage;
    expect(ferme(g)).toBe(true);
    expect(volumeMaillage(g)).toBeCloseTo((30 - 8) * 0.2, 9);
    expect(nette([rect(1, 1, 3, 3), rect(1, 1, 3, 2)]).motif).toBe("aire");
  });

  it("vide au contact du bord : le contour le contourne, un seul anneau", () => {
    const r = nette([rect(0, 1, 1, 2)]);
    expect(r.motif).toBeNull();
    expect(r.anneaux).toHaveLength(1);
    expect(r.anneaux[0]).toHaveLength(8);
    expect(studioSignedArea(r.anneaux[0]!)).toBeCloseTo(29, 9);
  });
});

describe("IP-1a · transformations, modification et annulation : les vides suivent (fiche § 1 et § 4.4)", () => {
  const depart = () => avec(structure(dalle([VIDE_1])));
  const aire = (e: StudioSlab) => metreStructurel(e).surface!;

  it("copier : la copie emporte ses vides, déplacés avec elle ; l'original est intact", () => {
    const d = applyStudioCommands(depart(), [{ toolId: "studio.dessin.copier", params: { ids: ["d1"], dx: 10, dy: 0, copies: 1, prefix: "k" } } as StudioCommand]);
    const copies = (d.architecture ?? []).filter((x) => x.id !== "d1") as StudioSlab[];
    expect(copies).toHaveLength(1);
    expect(copies[0]!.holes).toEqual([VIDE_1.map((p) => P(p.x + 10, p.y))]);
    expect(slab(d).holes).toEqual([VIDE_1]);
    expect(aire(copies[0]!)).toBeCloseTo(28, 12);
  });

  it("tourner d'un quart de tour : vides tournés, surface nette 28 m² gardée", () => {
    const d = applyStudioCommands(depart(), [{ toolId: "studio.dessin.rotation", params: { ids: ["d1"], center: { x: 0, y: 0 }, angle: Math.PI / 2 } } as StudioCommand]);
    const e = slab(d);
    expect(e.holes).toHaveLength(1);
    e.holes![0]!.forEach((p, i) => { expect(p.x).toBeCloseTo(-VIDE_1[i]!.y, 12); expect(p.y).toBeCloseTo(VIDE_1[i]!.x, 12); });
    expect(aire(e)).toBeCloseTo(28, 12);
  });

  it("miroir : vides reflétés et retournés (orientation gardée), document toujours valide", () => {
    const d = applyStudioCommands(depart(), [{ toolId: "studio.dessin.symetrie", params: { ids: ["d1"], axisStart: { x: 0, y: 0 }, axisEnd: { x: 0, y: 1 }, keepSource: false } } as StudioCommand]);
    const e = slab(d);
    expect(e.holes).toEqual([[...VIDE_1].map((p) => P(-p.x + 0, p.y)).reverse().map((p) => P(Object.is(p.x, -0) ? 0 : p.x, p.y))]);
    expect(Math.sign(studioSignedArea(e.holes![0]!))).toBe(Math.sign(studioSignedArea(VIDE_1)));
    expect(validateStudioDocument(JSON.parse(JSON.stringify(d)))).toBeTruthy();
    expect(aire(e)).toBeCloseTo(28, 12);
  });

  it("échelle × 2 en plan : vides agrandis, surface nette × 4 (112 m²), épaisseur inchangée sans « volumes aussi »", () => {
    const d = applyStudioCommands(depart(), [{ toolId: "studio.dessin.echelle", params: { ids: ["d1"], center: { x: 0, y: 0 }, factor: 2, includeVolumes: false } } as StudioCommand]);
    const e = slab(d);
    expect(e.holes).toEqual([VIDE_1.map((p) => P(p.x * 2, p.y * 2))]);
    expect(aire(e)).toBeCloseTo(112, 12);
    expect(e.thickness).toBe(0.2);
  });

  it("modifier la dalle (épaisseur) garde ses vides ; un contour qui ne contient plus le vide est refusé", () => {
    const d = applyStudioCommands(depart(), [{ toolId: "studio.architecture.modifier", params: { ...dalle([VIDE_1]), thickness: 0.3 } } as StudioCommand]);
    expect(slab(d).holes).toEqual([VIDE_1]);
    expect(metreStructurel(slab(d)).volume).toBeCloseTo(8.4, 12);
    expect(() => applyStudioCommands(d, [{ toolId: "studio.architecture.modifier", params: { ...slab(d), contour: rect(3, 0, 6, 5) } } as StudioCommand])).toThrow();
  });

  it("annuler rend la dalle et ses vides à l'identique", () => {
    const h0 = createStudioHistory(depart());
    const h1 = applyToStudioHistory(h0, [{ toolId: "studio.dessin.rotation", params: { ids: ["d1"], center: { x: 0, y: 0 }, angle: Math.PI / 2 } } as StudioCommand]);
    expect(slab(h1.present).holes).not.toEqual([VIDE_1]);
    const h2 = undoStudioHistory(h1);
    expect(JSON.stringify(h2.present)).toBe(JSON.stringify(h0.present));
  });
});

describe("IP-1a · comparaison et fusion de variantes avec vides (fiche § 1 et § 4.4)", () => {
  it("un vide ajouté est une différence ; une dalle identique ne l'est pas", () => {
    const a = avec(structure(dalle()));
    const b = avec(structure(dalle([VIDE_1])));
    expect(comparerElementsStudio(a, a).identiques).toBe(true);
    const diff = comparerElementsStudio(a, b);
    expect(diff.identiques).toBe(false);
    expect(diff.resume.architecture).toMatchObject({ modifie: 1 });
  });

  it("fusion : le vide ajouté par la source arrive dans la cible ; deux vides différents des deux côtés sont un conflit", () => {
    const base = avec(structure(dalle()));
    const source = avec(structure(dalle([VIDE_1])));
    const fusion = studioFusionnerVariantes(base, source, base);
    expect(fusion.conflits).toEqual([]);
    expect(slab(fusion.document!).holes).toEqual([VIDE_1]);
    const cible = avec(structure(dalle([VIDE_2])));
    const conflit = studioFusionnerVariantes(base, source, cible);
    expect(conflit.conflits.length).toBeGreaterThan(0);
    const garde = studioFusionnerVariantes(base, source, cible, Object.fromEntries(conflit.conflits.map((c) => [c.id, "source" as const])));
    expect(garde.nonResolus).toEqual([]);
    expect(slab(garde.document!).holes).toEqual([VIDE_1]);
  });
});

describe("IP-1a · échanges : IFC, relecture et SVG (fiche § 1 et § 4.5)", () => {
  it("IFC d'une dalle percée : profil à vides, nombre de vides, surface et volume nets", () => {
    const ifc = exportStudioIfc(avec(structure(dalle([VIDE_1]))), META);
    expect(ifc).toMatch(/IFCARBITRARYPROFILEDEFWITHVOIDS\(/);
    expect(ifc).toMatch(/'Voids',\$,IFCINTEGER\(1\)/);
    expect(ifc).toMatch(/'Area',\$,IFCAREAMEASURE\(28\.?0*\)/);
    expect(ifc).toMatch(/'Volume',\$,IFCVOLUMEMEASURE\(5\.6\d*\)/);
  });

  it("relue par Studio, une dalle percée n'est jamais une dalle pleine : conservée non native avec son motif", () => {
    const lecture = lireIfcStudio(exportStudioIfc(avec(structure(dalle([VIDE_1]))), META));
    const creees = lecture.commandes.filter((c) => c.toolId === "studio.structure.element").map((c) => c.params as StudioSlab);
    expect(creees.filter((e) => e.type === "slab" && !e.holes?.length)).toEqual([]);
    const conservee = lecture.commandes.filter((c) => c.toolId === "studio.nonnatif.conserver").map((c) => c.params as { origine: { entite: string; nom: string }; raison: string; detail?: string })
      .find((c) => c.origine.entite === "IfcSlab" && c.origine.nom === "d1");
    expect(conservee).toMatchObject({ raison: "representation-non-interpretable", detail: "IfcArbitraryProfileDefWithVoids" });
  });

  it("SVG : le vide est dessiné ; IFC et SVG d'une dalle sans vide inchangés (empreintes de la tête S2 + S3)", () => {
    expect(exportStudioSvg(avec(structure(dalle([VIDE_1])))).match(/data-vide=""/g)).toHaveLength(1);
    const pleine = avec(structure(dalle()));
    const svg = exportStudioSvg(pleine), ifc = exportStudioIfc(pleine, META);
    expect(svg).not.toMatch(/data-vide/);
    expect(ifc).not.toMatch(/WITHVOIDS|'Voids'/);
    const h = (s: string) => createHash("sha256").update(s).digest("hex");
    expect({ svg: h(svg), ifc: h(ifc) }).toEqual({ svg: "46cb004228d3721b4314587d4bf9eaae36fea8120f4f653d93ab711867ef6a7b", ifc: "2dcb6b03e6caca6b4a91c2a5a9f8714e5744036fb906f287959e4108c3ca2290" });
  });
});
