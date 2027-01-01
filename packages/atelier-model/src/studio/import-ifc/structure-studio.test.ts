/** Poteaux et poutres écrits par Studio, relus d'un IFC : identiques, ou non natifs avec leur motif. */
import { expect, it } from "vitest";
import type { StudioSection, StudioStructuralElement } from "../architecture/types.js";
import { applyStudioCommands } from "../composition/commandes.js";
import { newStudioDocument } from "../composition/document.js";
import type { StudioCommand } from "../composition/types.js";
import { exportStudioIfc } from "../ifc.js";
import { lireIfcStudio, type StudioIfcOptions } from "./import-ifc.js";

const META = { studyName: "Sections", variantName: "V", timestamp: "2026-12-25T00:00:00Z", key: "sections" };
const contour = (...p: [number, number][]): StudioSection => ({ type: "contour", points: p.map(([x, y]) => ({ x, y })) });
const EQUERRE = contour([0, 0], [0.4, 0], [0.4, 0.1], [0.1, 0.1], [0.1, 0.3], [0, 0.3]);
/** Même équerre, saisie dans l'autre sens et loin de l'origine. */
const HORAIRE = contour([2, 1.3], [2.1, 1.3], [2.1, 1.1], [2.4, 1.1], [2.4, 1], [2, 1]);
const SECTIONS: [string, StudioSection | undefined, number, number][] = [
  ["rectangle", undefined, 0.3, 0.5], ["rond", { type: "round" }, 0.35, 0.35], ["I", { type: "i", web: 0.0071, flange: 0.0107 }, 0.15, 0.3], ["contour", EQUERRE, 0.4, 0.3],
  ["contour en sens horaire", HORAIRE, 2.4 - 2, 1.3 - 1],
];
const rad = (d: number) => (d * Math.PI) / 180;
const poser = (...elements: object[]) => applyStudioCommands(newStudioDocument("d"), elements.map((params) => ({ toolId: "studio.structure.element", params }) as StudioCommand));
const poteau = (id: string, [, section, width, depth]: (typeof SECTIONS)[number], degres = 0) => ({ id, type: "column", position: { x: 1.25, y: -3.4 }, rotation: rad(degres), width, depth, height: 2.8, base: 0.15, ...(section ? { section } : {}) });
const poutre = (id: string, [, section, width, height]: (typeof SECTIONS)[number], fin = { x: 6, y: 0.5 }) => ({ id, type: "beam", start: { x: 1, y: 0.5 }, end: fin, width, height, base: 2.6, ...(section ? { section } : {}) });
/** Le niveau du fichier devient un calque, comme pour un mur ou une dalle : l'élément lui-même se compare sans lui. */
const relire = (ifc: string, o: StudioIfcOptions = {}) => {
  const r = lireIfcStudio(ifc, o), relu = applyStudioCommands(newStudioDocument("r"), r.commandes);
  return { r, elements: ((relu.architecture ?? []) as StudioStructuralElement[]).map(({ layerId: _l, ...e }) => e) };
};

it.each(SECTIONS)("poteau et poutre, section « %s » : exportés puis relus, identiques ; réexportés, même fichier", (...s) => {
  const d = poser(poteau("p", s), poutre("b", s)), ifc = exportStudioIfc(d, META), { r, elements } = relire(ifc);
  expect(r.rapport).toMatchObject({ nonNatifsTotal: 0, entites: { poteaux: 1, poutres: 1, total: 2 } });
  expect(elements).toEqual(d.architecture);
  expect(exportStudioIfc(poser(...elements), META)).toBe(ifc);
});

it("orientations usuelles et axe oblique : retrouvés sans dérive", () => {
  const d = poser(...[30, 45, 90, 180, 270, 359.5].map((a) => poteau(`p${a}`, SECTIONS[3]!, a)), poutre("b", SECTIONS[4]!, { x: 4, y: 4.5 }), poutre("c", SECTIONS[2]!, { x: 1, y: -7 }));
  // L'export écrit un angle au milliardième de radian : il revient à cette précision, sans autre arrondi.
  const nano = (v: number) => Math.round(v * 1e9) / 1e9;
  const attendus = (d.architecture as StudioStructuralElement[]).map((e) => (e.type === "column" ? { ...e, rotation: nano(e.rotation) } : e));
  expect(relire(exportStudioIfc(d, META)).elements).toEqual(attendus);
});

it("transformation déclarée : la section suit, l'élément reste natif", () => {
  const d = poser(poteau("p", SECTIONS[3]!, 30), poutre("b", SECTIONS[2]!));
  const { r, elements } = relire(exportStudioIfc(d, META), { transformation: { dx: 10, dy: 20, dz: 1, rotation: rad(90) } });
  expect(r.rapport.nonNatifsTotal).toBe(0);
  const [p, b] = elements as unknown as [{ position: { x: number; y: number }; rotation: number; base: number; section: unknown }, { start: { x: number; y: number }; end: { x: number; y: number }; base: number }];
  expect([p.position, p.base, p.section]).toEqual([{ x: 13.4, y: 21.25 }, 1.15, EQUERRE]);
  expect(p.rotation).toBeCloseTo(rad(120), 8);
  expect([b.start, b.end, b.base]).toEqual([{ x: 9.5, y: 21 }, { x: 9.5, y: 26 }, 3.6]);
});

it("un fichier modifié ailleurs ne revient pas sous l'identité de Studio : conservé non natif, avec son motif", () => {
  const ifc = exportStudioIfc(poser(poteau("p", SECTIONS[2]!, 30)), META);
  const cas: [RegExp, string, RegExp][] = [
    [/IFCLABEL\('i'\)/, "IFCLABEL('round')", /type de section/],
    [/'WebThickness',\$,IFCLENGTHMEASURE\(0\.0071\)/, "'WebThickness',$,IFCLENGTHMEASURE(0.008)", /WebThickness/],
    [/'Depth',\$,IFCLENGTHMEASURE\(0\.3\)/, "'Depth',$,IFCLENGTHMEASURE(0.4)", /Depth/],
    [/'RotationZ',\$,IFCPLANEANGLEMEASURE\([\d.]+\)/, "'RotationZ',$,IFCPLANEANGLEMEASURE(1.)", /orientation/],
    [/'Base',\$,IFCLENGTHMEASURE\(0\.15\)/, "'Base',$,IFCLENGTHMEASURE(0.2)", /Base/],
    [/(IFCISHAPEPROFILEDEF\(.*),\$,\$,\$\)/, "$1,0.015,$,$)", /IfcIShapeProfileDef|IFCISHAPEPROFILEDEF/i],
  ];
  for (const [re, par, motif] of cas) {
    expect(ifc).toMatch(re);
    const { r, elements } = relire(ifc.replace(re, par));
    expect([elements.length, r.rapport.nonNatifsTotal]).toEqual([0, 1]);
    expect((r.commandes.at(-1)!.params as { detail?: string }).detail).toMatch(motif);
  }
});

it("un point de contour déplacé sans changer l'encombrement est décelé", () => {
  const ifc = exportStudioIfc(poser(poteau("p", SECTIONS[3]!)), META), point = "IFCCARTESIANPOINT((-0.1,-0.05))";
  expect(ifc).toContain(point);
  const { r } = relire(ifc.replace(point, "IFCCARTESIANPOINT((-0.05,-0.05))"));
  expect((r.commandes.at(-1)!.params as { detail?: string }).detail).toMatch(/volume/);
});

it("un sommet retiré du contour, même aligné, est décelé", () => {
  const aligne = contour([0, 0], [0.2, 0], [0.4, 0], [0.4, 0.3], [0, 0.3]), ifc = exportStudioIfc(poser(poteau("p", ["", aligne, 0.4, 0.3])), META);
  expect(relire(ifc).elements).toHaveLength(1);
  expect(ifc).toContain("'SectionVertices',$,IFCINTEGER(5)");
  const { r } = relire(ifc.replace("'SectionVertices',$,IFCINTEGER(5)", "'SectionVertices',$,IFCINTEGER(6)"));
  expect((r.commandes.at(-1)!.params as { detail?: string }).detail).toMatch(/contour de la section/);
});

it("sans les jeux de Studio, un poteau et une poutre sont ceux d'un autre logiciel : conservés non natifs", () => {
  const ifc = exportStudioIfc(poser(poteau("p", SECTIONS[0]!), poutre("b", SECTIONS[1]!)), META).replaceAll(/Fadi_Studio(Column|Beam)/g, "Pset_Autre$1");
  const { r, elements } = relire(ifc);
  expect(elements).toEqual([]);
  expect(r.rapport).toMatchObject({ nonNatifsTotal: 2, nonNatifs: [{ type: "IfcBeam", nombre: 1 }, { type: "IfcColumn", nombre: 1 }] });
});
