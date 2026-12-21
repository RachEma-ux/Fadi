import { describe, expect, it } from "vitest";
import { plansDesTriangles } from "./profondeur-axonometrie";

const horizontal = (taille: number, z: number, indices: readonly number[]) => ({
  positions: [-taille, -taille, z, taille, -taille, z, 0, taille, z], indices,
});

describe("GDE-L06-R4 · Plans de profondeur", () => {
  it("donne la même équation aux faces coplanaires de tailles et de sens différents", () => {
    const a = horizontal(4, 2, [0, 1, 2]);
    const b = horizontal(3.1, 2, [2, 1, 0]);
    const plans = plansDesTriangles([a, b]);
    expect([...plans]).toEqual(Array.from({ length: 6 }, () => [0, 0, 1, 2]).flat());
  });

  it("conserve les plans distincts et l’ordre des triangles sur le témoin de 2 km", () => {
    const devant = horizontal(2000, 2, [0, 1, 2]);
    const derriere = horizontal(2000, 1.995, [0, 1, 2]);
    const plans = plansDesTriangles([derriere, devant]);
    expect([...plans.slice(0, 4)]).toEqual([0, 0, 1, Math.fround(1.995)]);
    expect([...plans.slice(12, 16)]).toEqual([0, 0, 1, 2]);
  });

  it("réserve la place d’un triangle dégénéré au bon rang", () => {
    const pointsConfondus = horizontal(0, 2, [0, 1, 2]);
    const valide = horizontal(4, 1, [0, 1, 2]);
    expect([...plansDesTriangles([pointsConfondus, valide])]).toEqual([
      ...new Array<number>(12).fill(0), ...Array.from({ length: 3 }, () => [0, 0, 1, 1]).flat(),
    ]);
  });
});
