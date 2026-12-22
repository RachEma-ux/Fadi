import { describe, expect, it } from "vitest";
import { choisirImpactVisible } from "./selection-axonometrie";

const impact = (distance: number, renderOrder: number, id: string | null) =>
  ({ distance, object: { renderOrder }, id });
const choisir = (...liste: ReturnType<typeof impact>[]) => choisirImpactVisible(liste, i => i.id);

describe("L06 — sélection sur un rayon trié", () => {
  it("donne priorité au rang pour les distances coplanaires du témoin tactile", () => {
    expect(choisir(impact(16.91653397590291, 0, "B"), impact(16.916533975902915, 1, "A"))).toBe("A");
    expect(choisir(impact(16.91653397590291, 1, "B"), impact(16.916533975902915, 0, "A"))).toBe("B");
  });
  it("conserve la proximité et ne chaîne pas les écarts tolérés", () => {
    expect(choisir(impact(17, 1, "A"), impact(17.005, 2, "B"))).toBe("A");
    const pas = 12 * Number.EPSILON;
    expect(choisir(impact(1, 0, "A"), impact(1 + pas, 1, "B"), impact(1 + 2 * pas, 2, "C"))).toBe("B");
    expect(choisir(impact(1e-8, 0, "A"), impact(1e-8 + 1e-16, 1, "B"))).toBe("A");
  });
  it("écarte les impacts périmés et garde l'ordre à rang égal", () => {
    expect(choisir(impact(1, 3, null), impact(2, 0, "A"), impact(2, 0, "B"))).toBe("A");
    expect(choisir(impact(NaN, 2, "A"), impact(0, 1, null))).toBeNull();
    expect(choisir()).toBeNull();
  });
});
