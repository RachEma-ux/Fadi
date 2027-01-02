import { describe, expect, it } from "vitest";
import { distanceEllipsoide, projectionLocale, type LonLat } from "./geodesie.js";

describe("distances et projection de plan sur l'ellipsoïde (GEO-108)", () => {
  it("retrouve la ligne de Vincenty Flinders Peak — Buninyong (54 972,271 m, GDA, ellipsoïde GRS 80)", () => {
    const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600);
    const d = distanceEllipsoide([dms(144, 25, 29.5244), dms(-37, 57, 3.7203)], [dms(143, 55, 35.3839), dms(-37, 39, 10.1561)])!;
    expect(d).toBeCloseTo(54_972.271, 2);
  });

  it("un degré de latitude à l'équateur et au pôle, arc de méridien connu (110 574 m et 111 694 m)", () => {
    expect(distanceEllipsoide([0, -0.5], [0, 0.5])!).toBeCloseTo(110_574.3, 0);
    expect(distanceEllipsoide([0, 89], [0, 90])!).toBeCloseTo(111_694, -1);
  });

  it("la distance au centre du plan est la distance géodésique, et la projection se renverse", () => {
    for (const centre of [[6.14, 46.2], [-7.6, 33.57], [170, -45], [0, 0]] as LonLat[]) {
      const p = projectionLocale(centre);
      for (const m of [[0, 0], [3000, -4000], [-50_000, 80_000], [300_000, 200_000]] as const) {
        const g = p.retrouver(m);
        const [e, n] = p.projeter(g);
        expect(Math.hypot(e - m[0], n - m[1])).toBeLessThan(0.001);
        const vraie = distanceEllipsoide(centre, g)!;
        expect(Math.abs(Math.hypot(...m) - vraie)).toBeLessThanOrEqual(1e-5 * vraie + 0.001);
      }
    }
  });
});
