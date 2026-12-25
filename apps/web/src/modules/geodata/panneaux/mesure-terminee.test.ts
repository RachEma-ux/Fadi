import { describe, expect, it } from "vitest";
import { mesureDuTrace, mesureTerminee } from "./travail";

const ligne: [number, number][] = [[-7.6, 33.5], [-7.59, 33.5]];
const triangle: [number, number][] = [[-7.6, 33.5], [-7.59, 33.5], [-7.595, 33.51]];

describe("GWS-473 : mesure terminée", () => {
  it("vraie seulement pour une distance ou une surface terminée", () => {
    expect(mesureTerminee({ outil: "distance", sommets: ligne, termine: true })).toBe(true);
    expect(mesureTerminee({ outil: "surface", sommets: triangle, termine: true })).toBe(true);
    expect(mesureTerminee({ outil: "distance", sommets: ligne })).toBe(false);
    expect(mesureTerminee({ outil: "zone", sommets: triangle, termine: true })).toBe(false);
    expect(mesureTerminee(null)).toBe(false);
  });
  it("la bulle reprend la mesure du tracé", () => {
    expect(mesureDuTrace({ outil: "distance", sommets: ligne, termine: true })).toMatch(/^Distance : /);
    expect(mesureDuTrace({ outil: "surface", sommets: triangle, termine: true })).toMatch(/^Surface : /);
  });
});
