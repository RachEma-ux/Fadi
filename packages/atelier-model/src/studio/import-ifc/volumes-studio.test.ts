import { describe, expect, it } from "vitest";
import type { StudioCommand } from "../composition/types.js";
import { applyStudioCommands, newStudioDocument, type StudioDocument } from "../document-2d.js";
import { exportStudioIfc } from "../ifc.js";
import { studioVecteurSolide, type StudioSolid } from "../objets-3d/solides.js";
import { lireIfcStudio } from "./import-ifc.js";

const META = { studyName: "Étude fictive", variantName: "Variante", timestamp: "2026-12-31T00:00:00" };
const appliquer = (doc: StudioDocument, commandes: readonly StudioCommand[]) => applyStudioCommands(doc, [...commandes]);
const neuf = () => newStudioDocument("neuf");
const lire = (ifc: string) => lireIfcStudio(ifc, { document: neuf() });
const L = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 3 }, { x: 0, y: 3 }];
const placement = (rotation = 0, basculement?: { x: number; y: number }) => ({ origin: { x: 12.5, y: -3.25, z: 1.2 }, rotation, ...(basculement ? { basculement } : {}) });
const SOLIDES: StudioSolid[] = [
  { id: "boite", type: "box", placement: placement(), width: 2, depth: 0.4, height: 3 },
  { id: "boite-tournee", type: "box", placement: placement(0.7), width: 2, depth: 0.4, height: 3 },
  { id: "boite-basculee", type: "box", placement: placement(0.7, { x: 0.3, y: 1.9 }), width: 2, depth: 0.4, height: 3 },
  { id: "prisme", type: "prism", placement: placement(5.9), profile: L, height: 2.7 },
  { id: "prisme-oblique", type: "prism", placement: placement(1), profile: L, height: 2.7, direction: { x: 1, y: 0.5, z: 2 } },
  { id: "prisme-vers-le-bas", type: "prism", placement: placement(), profile: L, height: 2.7, direction: { x: 0, y: 0, z: -1 } },
  { id: "prisme-bascule", type: "prism", placement: placement(4, { x: 5, y: 0 }), profile: L, height: 2.7, direction: { x: 0.2, y: 0, z: 1 } },
];
const document = (solides: readonly StudioSolid[] = SOLIDES) =>
  appliquer(neuf(), solides.map((s) => ({ toolId: s.type === "box" ? "studio.solide.boite" : "studio.solide.prisme", params: s }) as StudioCommand));

/** Mêmes champs, nombres au nanomètre près (précision d'écriture du fichier). */
function semblable(a: unknown, b: unknown, chemin = ""): void {
  if (typeof a === "number") { expect(Math.abs(a - (b as number)), chemin).toBeLessThan(2e-9); return; }
  if (a === null || typeof a !== "object") { expect(b, chemin).toEqual(a); return; }
  expect(Object.keys(b as object).sort(), chemin).toEqual(Object.keys(a).sort());
  for (const [k, v] of Object.entries(a)) semblable(v, (b as Record<string, unknown>)[k], `${chemin}.${k}`);
}

describe("import IFC : volumes libres écrits par Studio (G3-004)", () => {
  const ifc = exportStudioIfc(document(), META);

  it("boîtes et prismes reviennent natifs, à l'identique, basculement et direction compris", () => {
    const r = lire(ifc);
    expect(r.rapport.entites).toMatchObject({ boites: 3, prismes: 4, total: 7 });
    expect(r.rapport.nonNatifsTotal).toBe(0);
    const relu = appliquer(neuf(), r.commandes);
    for (const s of SOLIDES) { const { layerId: _calque, ...x } = relu.solides!.find((y) => y.id === s.id)!; semblable(s, x, s.id); }
    expect(lire(exportStudioIfc(relu, META)).rapport.entites).toEqual(r.rapport.entites);
  });

  it("une preuve altérée est refusée avec son motif, l'élément reste non natif", () => {
    const altere = (nom: string, valeur: string) => {
      const bloc = ifc.slice(ifc.indexOf("'boite'"));
      return ifc.replace(bloc, () => bloc.replace(new RegExp(`(IFCPROPERTYSINGLEVALUE\\('${nom}',\\$,)[^)]*\\)`), `$1${valeur})`));
    };
    for (const [nom, valeur] of [["Width", "IFCLENGTHMEASURE(2.1"], ["Height", "IFCLENGTHMEASURE(3.001"], ["OriginX", "IFCLENGTHMEASURE(12.6"], ["RotationZ", "IFCPLANEANGLEMEASURE(0.1"], ["Shape", "IFCLABEL('sphere'"]] as const) {
      const texte = altere(nom, valeur);
      expect(texte, nom).not.toBe(ifc);
      const r = lire(texte);
      expect(r.rapport.nonNatifs, nom).toEqual([{ type: "IfcBuildingElementProxy", nombre: 1 }]);
      expect(r.rapport.entites.total, nom).toBe(6);
    }
    // Un profil dont un sommet manque, puis une direction changée.
    expect(lire(ifc.replace("IFCPROPERTYSINGLEVALUE('ProfileVertices',$,IFCINTEGER(6)", "IFCPROPERTYSINGLEVALUE('ProfileVertices',$,IFCINTEGER(5)")).rapport.nonNatifsTotal).toBe(1);
    expect(lire(ifc.replace("IFCPROPERTYSINGLEVALUE('DirectionX',$,IFCREAL(1.)", "IFCPROPERTYSINGLEVALUE('DirectionX',$,IFCREAL(1.1)")).rapport.nonNatifsTotal).toBe(1);
  });

  it("sans preuve d'export, ou avec un identifiant déjà pris, rien ne revient natif", () => {
    expect(lire(ifc.replace("IFCLABEL('studio-document/1')", "IFCLABEL('autre')")).rapport.entites.total).toBe(0);
    const r = lireIfcStudio(ifc, { document: document() });
    expect(r.rapport.entites.total).toBe(0);
    expect(r.rapport.nonNatifsTotal).toBe(7);
  });

  it("un proxy sans propriétés Studio reste conservé non natif", () => {
    const r = lire(ifc.replaceAll("'Fadi_StudioFreeSolid'", "'AutreJeu'"));
    expect(r.rapport.nonNatifs).toEqual([{ type: "IfcBuildingElementProxy", nombre: 7 }]);
  });

  it("suit la transformation déclarée", () => {
    const t = { dx: 100, dy: -20, dz: 5, rotation: 1.1 };
    const r = lireIfcStudio(ifc, { document: neuf(), transformation: t });
    expect(r.rapport.nonNatifsTotal).toBe(0);
    const relu = appliquer(neuf(), r.commandes).solides!;
    for (const s of SOLIDES) {
      const x = relu.find((y) => y.id === s.id)!, c = Math.cos(t.rotation), n = Math.sin(t.rotation), o = s.placement.origin;
      expect(x.placement.origin.x).toBeCloseTo(c * o.x - n * o.y + t.dx, 7);
      expect(x.placement.origin.y).toBeCloseTo(n * o.x + c * o.y + t.dy, 7);
      expect(x.placement.origin.z).toBeCloseTo(o.z + t.dz, 7);
      const v = studioVecteurSolide(s.placement, { x: 0.3, y: 0.4, z: 0.5 }), w = studioVecteurSolide(x.placement, { x: 0.3, y: 0.4, z: 0.5 });
      expect(w.x).toBeCloseTo(c * v.x - n * v.y, 7);
      expect(w.z).toBeCloseTo(v.z, 7);
    }
  });
});

describe("import IFC : ouvertures comptées et en-tête ambigu", () => {
  const mur = { toolId: "studio.architecture.mur", params: { id: "m", type: "wall", axis: [{ x: 0, y: 0 }, { x: 6, y: 0 }], thickness: 0.2, height: 2.7, base: 0, justification: "center" } } as StudioCommand;
  const baie = (id: string, position: number) => ({ toolId: "studio.architecture.ouverture", params: { id, type: "opening", hostId: "m", position, width: 1, height: 2, sill: 0 } }) as StudioCommand;
  const ifc = exportStudioIfc(appliquer(neuf(), [mur, baie("a", 1), baie("b", 3)]), META);

  it("G3-003 : l'écart entre le compte annoncé et les ouvertures du fichier est dit ; sans écart, rien", () => {
    expect(lire(ifc).rapport.ecartOuvertures).toBeUndefined();
    expect(lire(ifc.replace("IFCPROPERTYSINGLEVALUE('Openings',$,IFCINTEGER(2)", "IFCPROPERTYSINGLEVALUE('Openings',$,IFCINTEGER(0)")).rapport.ecartOuvertures).toEqual({ annoncees: 0, lues: 2 });
    const sansUne = ifc.split("\n").filter((_, i, t) => i !== t.findIndex((x) => x.includes("=IFCOPENINGELEMENT("))).join("\n");
    expect(lire(sansUne).rapport.ecartOuvertures).toEqual({ annoncees: 2, lues: 1 });
  });

  it("F7R-010 : plusieurs schémas déclarés, refus qui les nomme ; un schéma répété ou cité ailleurs ne trompe pas", () => {
    const avec = (entete: string) => ifc.replace("FILE_SCHEMA(('IFC4X3_ADD2'));", entete);
    expect(() => lire(avec("FILE_SCHEMA(('IFC4X3_ADD2','IFC2X3'));"))).toThrow(/ambigu, plusieurs schémas déclarés : IFC4X3_ADD2, IFC2X3/);
    expect(() => lire(avec("FILE_SCHEMA(('IFC4'));\nFILE_SCHEMA(('IFC2X3'));"))).toThrow(/IFC4, IFC2X3/);
    expect(lire(avec("FILE_SCHEMA(('IFC4X3_ADD2','IFC4X3_ADD2'));")).rapport.entites.murs).toBe(1);
    expect(lire(avec("/* FILE_SCHEMA(('IFC2X3')); */ FILE_SCHEMA ( /* ici */ ('ifc4x3_add2'));")).rapport.schema).toBe("IFC4X3_ADD2");
    expect(lire(ifc.replace("'Étude fictive'", "'; FILE_SCHEMA((x));'")).rapport.schema).toBe("IFC4X3_ADD2");
  });
});
