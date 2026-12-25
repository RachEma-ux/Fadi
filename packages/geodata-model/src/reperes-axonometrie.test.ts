import { describe, expect, it } from "vitest";
import type { AnnotationPlan } from "./annotations-plan.js";
import type { CalqueAxonometrie } from "./axonometrie-diagramme.js";
import { placerReperes, projeterLaea } from "./reperes-axonometrie.js";

const repere = (coucheId: string, position: [number, number]) => ({ id: coucheId, coucheId, position }) as unknown as AnnotationPlan;
const calque = (coucheId: string, mode: string, positions: number[]) =>
  ({ coucheId, elevation: { mode }, objets: [{ positions: Float64Array.from(positions), indices: Uint32Array.from([0, 1, 2]) }] }) as unknown as CalqueAxonometrie;

describe("repères de l'axonométrie", () => {
  it("projette comme le repère local : centre à zéro, est et nord positifs, aire conservée", () => {
    expect(projeterLaea([-7, 33], [-7, 33]).map((v) => Math.abs(v) < 1e-6)).toEqual([true, true]);
    const d = 1e-4, [x] = projeterLaea([-7 + d, 33], [-7, 33]), [, y] = projeterLaea([-7, 33 + d], [-7, 33]);
    // Rayons de courbure WGS 84 à 33° : grande normale × cos φ, et méridienne.
    const w = 1 - 0.00669437999014 * Math.sin(33 * Math.PI / 180) ** 2, r = d * Math.PI / 180;
    expect(x).toBeCloseTo(6378137 / Math.sqrt(w) * Math.cos(33 * Math.PI / 180) * r, 4);
    expect(y).toBeCloseTo(6378137 * (1 - 0.00669437999014) / w ** 1.5 * r, 4);
  });

  it("pose à plat sur un calque planimétrique, à l'altitude de sa surface sinon", () => {
    // Plan incliné : z = 10 + x / 100.
    const incline = calque("relief", "source", [-100, -100, 9, 100, -100, 11, 0, 100, 10]);
    const { places, absents } = placerReperes([calque("plat", "planimetrique", []), incline], [-7, 33], [repere("plat", [-7, 33]), repere("relief", [-7 + 1e-4, 33])]);
    expect(absents).toEqual([]);
    expect(places[0]!.position[2]).toBe(0);
    expect(places[1]!.position[2]).toBeCloseTo(10 + places[1]!.position[0] / 100, 6);
  });

  it("ne place pas à peu près : hors des surfaces, calque absent ou centre inconnu", () => {
    const relief = calque("relief", "source", [-1, -1, 5, 1, -1, 5, 0, 1, 5]), loin = repere("relief", [-7 + 1e-3, 33]), masque = repere("masque", [-7, 33]);
    expect(placerReperes([relief], [-7, 33], [loin, masque])).toEqual({ places: [], absents: [loin, masque] });
    expect(placerReperes([calque("plat", "planimetrique", [])], undefined, [repere("plat", [-7, 33])]).places).toEqual([]);
  });
});
