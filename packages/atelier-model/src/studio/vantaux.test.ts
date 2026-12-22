/** Vantaux d'une ouverture : saisie, dessin en plan, exports et aller-retour IFC ; rien n'est dessiné sans déclaration. */
import { describe, expect, it } from "vitest";
import { applyStudioCommands } from "./composition/commandes.js";
import { newStudioDocument } from "./composition/document.js";
import type { StudioCommand, StudioDocument } from "./composition/types.js";
import { exportStudioDxf, exportStudioSvg } from "./export.js";
import { exportStudioSheetSvg } from "./feuille.js";
import { exportStudioIfc } from "./ifc.js";
import { lireIfcStudio } from "./import-ifc/import-ifc.js";
import { studioPlanArchitecture } from "./architecture/plan.js";
import type { StudioOpening, StudioOpeningSwing } from "./architecture/types.js";

const FEUILLE = { format: "A3", orientation: "paysage", scale: 50, architecture: true } as const;
const META = { studyName: "Témoin", variantName: "Variante", timestamp: "2026-12-22T00:00:00Z", key: "vantaux" };
const DECLARES: StudioOpeningSwing[] = [
  { leaves: 1, hinge: "start", side: "left" }, { leaves: 1, hinge: "end", side: "left" },
  { leaves: 1, hinge: "start", side: "right" }, { leaves: 1, hinge: "end", side: "right" },
  { leaves: 2, side: "left" }, { leaves: 2, side: "right" },
];
/** Mur de 0,20 m centré sur y = 0, une porte de 0,90 m entre x = 1 et x = 1,90. */
const porte = (swing?: unknown, kind: string | null = "porte"): StudioDocument => applyStudioCommands(newStudioDocument("d"), [
  { toolId: "studio.architecture.mur", params: { id: "m", type: "wall", axis: [{ x: 0, y: 0 }, { x: 5, y: 0 }], thickness: 0.2, height: 3, base: 0, justification: "center" } },
  { toolId: "studio.architecture.ouverture", params: { id: "o", type: "opening", hostId: "m", position: 1, width: 0.9, height: 2.1, sill: 0, ...(kind ? { kind } : {}), ...(swing === undefined ? {} : { swing }) } },
] as StudioCommand[]);
const ouverture = (d: StudioDocument) => d.architecture!.find((x): x is StudioOpening => x.type === "opening")!;
const plan = (d: StudioDocument) => studioPlanArchitecture(d.architecture).ouvertures[0]!;
const net = (v: number) => Math.round(v * 1e6) / 1e6 + 0;

describe("vantaux d’une ouverture", () => {
  it("un vantail part de sa charnière, sur la face du mur du côté où il s’ouvre ; deux vantaux se partagent la largeur", () => {
    const traces = DECLARES.map((s) => plan(porte(s)).vantaux!.map((v) => [v.charniere.x, v.charniere.y, v.ouvert.x, v.ouvert.y, v.ferme.x].map(net)));
    expect(traces).toEqual([
      [[1, 0.1, 1, 1, 1.9]], [[1.9, 0.1, 1.9, 1, 1]], [[1, -0.1, 1, -1, 1.9]], [[1.9, -0.1, 1.9, -1, 1]],
      [[1, 0.1, 1, 0.55, 1.45], [1.9, 0.1, 1.9, 0.55, 1.45]], [[1, -0.1, 1, -0.55, 1.45], [1.9, -0.1, 1.9, -0.55, 1.45]],
    ]);
  });

  it("sans déclaration, rien n’est dessiné ni écrit", () => {
    const d = porte();
    expect(plan(d)).not.toHaveProperty("vantaux");
    expect(exportStudioSvg(d)).not.toContain("data-vantail");
    expect(exportStudioDxf(d)).not.toContain("\nARC\n");
    expect(exportStudioIfc(d, META)).not.toMatch(/Swing|SWING/);
  });

  it("refuse une déclaration incomplète ou contradictoire", () => {
    for (const s of [{}, null, { leaves: 1, side: "left" }, { leaves: 1, hinge: "start" }, { leaves: 2, hinge: "start", side: "left" }, { leaves: 3, side: "left" }, { leaves: 2, side: "haut" }]) expect(() => porte(s), JSON.stringify(s)).toThrow();
  });

  it("DXF : l’arc tourne dans le sens trigonométrique du bout fermé au bout ouvert, ou l’inverse, selon le sens déclaré", () => {
    const angles = DECLARES.slice(0, 4).map((s) => {
      const l = exportStudioDxf(porte(s)).split(/\r?\n/).map((x) => x.trim()), i = l.indexOf("ARC"), v = (code: string) => { let k = i + 1; while (l[k] !== code) k += 2; return Number(l[k + 1]); };
      return [v("40"), v("50"), v("51")].map(net);
    });
    expect(angles).toEqual([[0.9, 0, 90], [0.9, 90, 180], [0.9, 270, 0], [0.9, 180, 270]]);
  });

  it("SVG et feuille : le cadre contient le vantail ouvert", () => {
    const svg = exportStudioSvg(porte(DECLARES[0]));
    expect(svg.match(/data-vantail=""/g)).toHaveLength(1);
    expect(svg).toMatch(/M 1 -0\.1 L 1 -1 A 0\.9 0\.9 0 0 1 1\.9 -0\.1/);
    const [, y] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(" ").map(Number);
    expect(y).toBeLessThanOrEqual(-1);
    const sans = exportStudioSheetSvg(porte(), FEUILLE), avec = exportStudioSheetSvg(porte(DECLARES[4]), FEUILLE);
    expect(avec.length).toBeGreaterThan(sans.length);
  });

  it("une symétrie échange le côté, une copie ou une rotation le garde ; la charnière reste au même bord du mur", () => {
    const d = porte(DECLARES[0]);
    const miroir = applyStudioCommands(d, [{ toolId: "studio.dessin.symetrie", params: { ids: ["m"], axisStart: { x: 0, y: 0 }, axisEnd: { x: 1, y: 0 }, keepSource: false } }] as unknown as StudioCommand[]);
    expect(ouverture(miroir).swing).toEqual({ leaves: 1, hinge: "start", side: "right" });
    expect(plan(miroir).vantaux![0]!.ouvert.y).toBeCloseTo(-1, 9);
  });

  it.each(DECLARES.map((s) => [`${s.leaves} ${s.leaves === 1 ? s.hinge : ""} ${s.side}`, s] as const))("IFC : aller-retour identique (%s)", (_nom, s) => {
    for (const kind of ["porte", "fenetre", "baie", null]) {
      const ifc = exportStudioIfc(porte(s, kind), META), r = lireIfcStudio(ifc);
      expect(ouverture(applyStudioCommands(newStudioDocument("copie"), r.commandes)), String(kind)).toEqual(ouverture(porte(s, kind)));
    }
  });

  it("IFC : type d’ouverture de la norme, lu vers le côté où la porte s’ouvre ; un type contredit est refusé", () => {
    const type = (s: StudioOpeningSwing) => /\.NOTDEFINED\.,\.([A-Z_]+)\.,\$\);/.exec(exportStudioIfc(porte(s), META).split("\n").find((l) => l.includes("=IFCDOOR("))!)![1];
    expect(DECLARES.map(type)).toEqual(["SINGLE_SWING_LEFT", "SINGLE_SWING_RIGHT", "SINGLE_SWING_RIGHT", "SINGLE_SWING_LEFT", "DOUBLE_PANEL_SINGLE_SWING", "DOUBLE_PANEL_SINGLE_SWING"]);
    const faux = exportStudioIfc(porte(DECLARES[0]), META).replace(".SINGLE_SWING_LEFT.", ".SINGLE_SWING_RIGHT.");
    expect(lireIfcStudio(faux).commandes.some((c) => c.toolId === "studio.architecture.ouverture")).toBe(false);
  });
});
