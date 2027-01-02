import { describe, expect, it } from "vitest";
import { depuisDessin, placerContours } from "./index.js";

type P = [number, number];
/** Rectangle fermé, position fictive au large. */
const rectangle = (o: number, s: number, e: number, n: number): P[] => [[o, s], [e, s], [e, n], [o, n], [o, s]];
const ETUDE = [[rectangle(-28, 30, -27.998, 30.002)]];
const A = [[rectangle(-27.9996, 30.0004, -27.9992, 30.0008)]];
const planche = (emplacement?: object) => ({ annotations: { reglages: emplacement ? { emplacement } : {} } });
const PLACE = { latitude: 30.0005, longitude: -27.9995, nord: 20, nordStatut: "declaree" } as const;

describe("contours des variantes placés dans une Planche", () => {
  it("cale sur l'emplacement et le nord déclarés, et revient au même lieu", () => {
    const r = placerContours(planche(PLACE), ETUDE, [{ nom: "A", contours: A }]);
    if (r.etat !== "lue") throw new Error(r.motif);
    expect([r.placement, r.loin]).toEqual(["cale", false]);
    expect(r.distanceM).toBeGreaterThan(50);
    const v = r.variantes[0]!;
    if (v.etat !== "lue") throw new Error(v.etat);
    expect(v.polygones[0]![0]).toHaveLength(4);
    v.polygones[0]![0]!.forEach(([x, y], i) => {
      const [lon, lat] = depuisDessin(PLACE, x, y), [LON, LAT] = A[0]![0]![i]!;
      expect(Math.abs(lon - LON)).toBeLessThan(1e-8);
      expect(Math.abs(lat - LAT)).toBeLessThan(1e-8);
    });
  });

  it("sans nord au statut choisi : centre de l'étude à l'origine, sans distance ni confirmation", () => {
    for (const e of [undefined, { latitude: 10, longitude: 10, nord: 0 }]) {
      const r = placerContours(planche(e), ETUDE, [{ nom: "A", contours: A }]);
      if (r.etat !== "lue") throw new Error(r.motif);
      expect([r.placement, r.distanceM, r.loin]).toEqual(["centre", null, false]);
      const [so, , ne] = r.etude[0]![0]!;
      expect(so![0]).toBeCloseTo(-ne![0], 3);
      expect(so![1]).toBeCloseTo(-ne![1], 3);
    }
  });

  it("dit qu'un emplacement est loin de l'étude, avec la distance", () => {
    const r = placerContours(planche({ ...PLACE, latitude: 30.05 }), ETUDE, [{ nom: "A", contours: A }]);
    if (r.etat !== "lue") throw new Error(r.motif);
    expect(r.loin).toBe(true);
    expect(r.distanceM).toBeGreaterThan(5000);
  });

  it("garde le motif d'une variante sans contour, et écarte un contour trop détaillé", () => {
    const rond: P[] = Array.from({ length: 502 }, (_, i) => [-27.999 + 1e-4 * Math.cos(i), 30.001 + 1e-4 * Math.sin(i)]);
    const r = placerContours(planche(), ETUDE, [{ nom: "A", motif: "non_conservee" }, { nom: null, contours: [[rond]] }]);
    if (r.etat !== "lue") throw new Error(r.motif);
    expect(r.variantes).toEqual([{ nom: "A", etat: "non_conservee" }, { nom: null, etat: "trop_detaillee" }]);
  });

  it("ne rend aucune coordonnée géographique", () => {
    const texte = JSON.stringify(placerContours(planche(PLACE), ETUDE, [{ nom: "A", contours: A }]));
    for (const c of ["27.99", "30.00", "latitude", "longitude"]) expect(texte).not.toContain(c);
  });

  it("refuse une étendue qui n'est plus un site", () => {
    expect(placerContours(planche(), [[rectangle(-30, 30, -27, 31)]], [])).toEqual({ etat: "indisponible", motif: "indisponible" });
  });
});
