import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, studioMesh3d, type StudioCommand } from "@parcours/atelier-model";
import { decompte3d, decompteDessin } from "./decompte-3d";

const rectangle = (id: string, extrusion?: { base: number; height: number }): StudioCommand =>
  ({ toolId: "studio.dessin.rectangle", params: { id, type: "rectangle", origin: { x: 0, y: 0 }, width: 2, height: 1, ...(extrusion ? { extrusion } : {}) } });
const mur = (id: string, y: number): StudioCommand =>
  ({ toolId: "studio.architecture.mur", params: { id, type: "wall", axis: [{ x: 0, y }, { x: 5, y }], thickness: 0.2, height: 3, base: 0, justification: "center" } });

describe("décompte de la vue 3D", () => {
  it("compte les murs, qui ne sont pas des objets extrudés, et accorde chaque nature", () => {
    const doc = applyStudioCommands(newStudioDocument("d"), [mur("m1", 0), mur("m2", 4), rectangle("r1", { base: 0, height: 3 }), rectangle("r2")]);
    const mesh = studioMesh3d(doc);
    expect(mesh.solids).toHaveLength(1);
    expect(decompte3d(mesh)).toEqual(["1 volume extrudé", "2 murs", "1 objet dessiné à plat"]);
  });

  it("compte formes, dalles, poteaux et ouvertures du maillage", () => {
    const vide = studioMesh3d(newStudioDocument("d"));
    const a = (type: "slab" | "column" | "opening", id: string) => ({ id, type, vertices: [], triangles: [], edges: [] });
    const mesh = { ...vide, architecture: [a("slab", "d1"), a("column", "p1"), a("column", "p2"), a("opening", "b1")], subdivisions: [{}, {}] as never };
    expect(decompte3d(mesh)).toEqual(["1 ouverture", "1 dalle", "2 poteaux", "2 formes"]);
  });

  it("dit qu’il n’y a rien plutôt que des zéros", () => {
    expect(decompte3d(studioMesh3d(newStudioDocument("d")))).toEqual(["Aucun objet visible"]);
  });

  it("en-tête des propriétés : tout le dessin, les locaux à part des ouvrages", () => {
    const local: StudioCommand = { toolId: "studio.dessin.polyligne", params: { id: "l1", type: "polyline", points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }], closed: true, local: { numero: "01", nom: "Séjour", usage: null, vides: [], base: 0, surfaceSource: null, hauteur: null, origineHauteur: null } } };
    const doc = applyStudioCommands(newStudioDocument("d"), [mur("m1", 0), mur("m2", 4), local, rectangle("r1", { base: 0, height: 3 })]);
    expect(decompteDessin(doc)).toEqual(["2 murs", "1 local", "1 objet tracé"]);
    expect(decompteDessin(newStudioDocument("d"))).toEqual(["Aucun objet"]);
  });
});
