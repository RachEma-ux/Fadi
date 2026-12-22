import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, StudioValidationError, type StudioCommand, type StudioDocument } from "./document-2d.js";
import { studioApparenceResolue } from "./composition/affichage-scenes.js";
import { studioVueNiveau, STUDIO_SANS_NIVEAU } from "./vue-niveau.js";
import { studioDocumentGltf } from "./export-gltf.js";
import type { StudioSurfaceSubdivision } from "./objets-3d/subdivisions.js";

/**
 * IP-1a, point 2 : couleur d'une forme. Une apparence `{ kind: "object", id }` peut désigner une surface de subdivision
 * (forme venue de la Planche) : posée, résolue pour la vue 3D, gardée par la vue par niveau, exportée en glTF, retirée
 * avec la forme. `StudioApparence` ne change pas.
 */
const V = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as const;
const tetra = (id: string): StudioSurfaceSubdivision => ({
  id, type: "surface-subdivision", sommets: V.map(([x, y, z]) => ({ x, y, z })), faces: [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]], niveau: 1,
});
const appliquer = (d: StudioDocument, ...cs: unknown[]) => applyStudioCommands(d, cs as StudioCommand[]);
const couleur = (id: string, color = "#c0392b") => ({ toolId: "studio.apparence.definir", params: { id: "ap-" + id, type: "appearance", target: { kind: "object", id }, color, finish: "satin" } });

describe("IP-1a · couleur d'une surface de subdivision", () => {
  const avecForme = () => appliquer(newStudioDocument("ip1a"), { toolId: "studio.subdivision.creer", params: tetra("T") });

  it("posée sur la forme et résolue pour l'affichage (couleur et finition)", () => {
    const d = appliquer(avecForme(), couleur("T"));
    expect(studioApparenceResolue(d, "T", undefined)).toMatchObject({ color: "#c0392b", finish: "satin", source: "object" });
  });

  it("refusée pour une forme absente, comme avant", () => {
    expect(() => appliquer(newStudioDocument("ip1a"), couleur("absente"))).toThrow(StudioValidationError);
  });

  it("gardée par la vue par niveau (formes libres sans niveau), retirée quand les formes libres sont masquées", () => {
    const d = appliquer(avecForme(), couleur("T"));
    const vue = studioVueNiveau(d, STUDIO_SANS_NIVEAU);
    expect(vue.subdivisions?.map((s) => s.id)).toEqual(["T"]);
    expect(vue.scenes?.some((s) => s.type === "appearance" && s.target.kind === "object" && s.target.id === "T")).toBe(true);
    const masquee = studioVueNiveau(d, STUDIO_SANS_NIVEAU, { libres: "masquer" });
    expect(masquee.subdivisions ?? []).toEqual([]);
    expect(masquee.scenes ?? []).toEqual([]);
  });

  it("exportée en glTF : le maillage de la forme porte le matériau de son apparence", () => {
    const g = studioDocumentGltf(appliquer(avecForme(), couleur("T", "#2e86c1"))) as { nodes: { name: string; mesh?: number }[]; meshes: { name: string; primitives: { material: number }[] }[]; materials: { name: string; extras?: Record<string, unknown> }[] };
    const maillage = g.meshes.find((m) => m.name === "T");
    expect(maillage).toBeDefined();
    expect(g.materials[maillage!.primitives[0]!.material]).toMatchObject({ name: "Apparence T", extras: { couleur: "#2e86c1", source: "objet" } });
  });

  it("retirée avec la forme supprimée", () => {
    const d = appliquer(avecForme(), couleur("T"));
    const sans = appliquer(d, { toolId: "studio.solide.supprimer", params: { ids: ["T"] } });
    expect(sans.subdivisions ?? []).toEqual([]);
    expect((sans.scenes ?? []).filter((s) => s.type === "appearance")).toEqual([]);
  });
});
