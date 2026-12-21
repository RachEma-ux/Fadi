import { describe, expect, it } from "vitest";
import { depuisDessin, versDessin } from "./plan-tangent-wgs84.js";

describe("plan tangent WGS 84 (déplacé de terrain-site, V03)", () => {
  const origine = { latitude: 46.52, longitude: 6.63, nord: 17 };

  it("l'origine tombe sur (0, 0)", () => {
    const p = versDessin(origine, origine.longitude, origine.latitude);
    expect(Math.abs(p.x)).toBeLessThan(1e-9);
    expect(Math.abs(p.y)).toBeLessThan(1e-9);
  });

  it("versDessin inverse depuisDessin", () => {
    for (const [x, y] of [[120, -45], [-300, 250], [0, 1000]] as const) {
      const [lon, lat] = depuisDessin(origine, x, y);
      const p = versDessin(origine, lon, lat);
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
    }
  });

  it("sans rotation, le nord vrai est l'axe +y", () => {
    const [lon, lat] = depuisDessin({ ...origine, nord: 0 }, 0, 100);
    expect(lon).toBeCloseTo(origine.longitude, 12);
    expect(lat).toBeGreaterThan(origine.latitude);
  });
});
