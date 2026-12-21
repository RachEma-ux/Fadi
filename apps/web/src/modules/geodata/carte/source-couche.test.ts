import { describe, expect, it } from "vitest";
import { sourceARecreer } from "./source-couche";

describe("Source MapLibre d'une couche", () => {
  it("recrée en raster une source installée en vectoriel avant de connaître le type", () => {
    expect(sourceARecreer("vector", true, false, false)).toBe(true);
    expect(sourceARecreer("raster", true, undefined, false)).toBe(false);
  });
  it("recrée en vectoriel une source raster et suit le regroupement", () => {
    expect(sourceARecreer("raster", false, undefined, false)).toBe(true);
    expect(sourceARecreer("vector", false, false, true)).toBe(true);
    expect(sourceARecreer("vector", false, true, true)).toBe(false);
  });
  it("ne recrée rien sans source installée", () => {
    expect(sourceARecreer(undefined, true, undefined, false)).toBe(false);
    expect(sourceARecreer(undefined, false, undefined, true)).toBe(false);
  });
});
