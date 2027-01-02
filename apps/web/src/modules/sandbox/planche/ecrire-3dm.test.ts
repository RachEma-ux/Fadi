import { expect, it, vi } from "vitest";
import rhino3dm from "rhino3dm";
import type { TraceDecoupe } from "@parcours/sandbox-planche-model";

vi.mock("rhino3dm/rhino3dm.wasm?url", () => ({ default: "" }));
const { ecrire3dmAvec } = await import("./ecrire-3dm");

it("3DM : écrit puis relu par la bibliothèque, en millimètres, calques, noms, fermeture et source gardés", async () => {
  const carre = [{ x: 0.1, y: 0.1 }, { x: 40.1, y: 0.1 }, { x: 40.1, y: 40.1 }, { x: 0.1, y: 40.1 }];
  const traces: TraceDecoupe[] = [
    { classe: "exterieure", ferme: true, points: carre, strate: 1 },
    { classe: "gravure", ferme: false, points: [{ x: 5, y: 0 }, { x: 5, y: 40 }], strate: 1 },
  ];
  const R = await rhino3dm(), octets = ecrire3dmAvec(R, traces, "Source : © Essai");
  expect(new TextDecoder().decode(octets.slice(0, 22))).toBe("3D Geometry File Forma");
  const lu = R.File3dm.fromByteArray(octets)!;
  expect(lu.settings.modelUnitSystem).toBe(R.UnitSystem.Millimeters);
  expect(lu.notes.notes).toBe("Source : © Essai");
  const objets = [...lu.objects].map((o) => {
    const g = o.geometry!, b = g.getBoundingBox(true);
    return { nom: o.attributes.name, calque: lu.layers.get(o.attributes.layerIndex)?.name, ferme: (g as unknown as { isClosed: boolean }).isClosed, x: [b.Min.X, b.Max.X], y: [b.Min.Y, b.Max.Y] };
  });
  expect(objets).toEqual([
    { nom: "Strate 1", calque: "DECOUPE_EXTERIEURE", ferme: true, x: [0.1, 40.1], y: [0.1, 40.1] },
    { nom: "Strate 1", calque: "GRAVURE", ferme: false, x: [5, 5], y: [0, 40] }]);
});
