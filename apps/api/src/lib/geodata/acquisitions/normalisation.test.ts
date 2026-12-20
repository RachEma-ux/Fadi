import { describe, expect, it, vi } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { normaliser, preparerDerives, type Parametres } from "./normalisation.js";

const p: Parametres = { crs: "EPSG:4326", axes: "xy", identifiant: "id", unites: { distance: "km", superficie: "ha" } };
const page = (...features: unknown[]) => ({ type: "FeatureCollection", features });
const point = (id: string, coordinates: number[], props = {}) =>
  ({ type: "Feature", geometry: { type: "Point", coordinates }, properties: { id, ...props } });

describe("G04 — dérivés de données synthétiques", () => {
  it("convertit les seules unités déclarées, conserve absence, null et zéro, laisse les originaux intacts", () => {
    const entree = page(point("a", [-6, 35], { distance: 1.5, superficie: 2 }), point("b", [0, 0], { distance: 0, superficie: null }),
      point("c", [1, 2]));
    const avant = structuredClone(entree);
    const r = normaliser([entree], p);
    expect(r.unites).toEqual({ distance: "m", superficie: "m2" });
    expect(r.collection.features.map(f => f.properties)).toEqual([
      { id: "a", distance: 1500, superficie: 20000 }, { id: "b", distance: 0, superficie: null }, { id: "c" }]);
    expect(entree).toEqual(avant);
  });

  it("inverse uniquement les axes explicitement déclarés et transforme le Web Mercator", () => {
    const e = page(point("a", [35, -6]));
    expect(normaliser([e], { ...p, axes: "yx" }).collection.features[0]!.geometry.coordinates).toEqual([-6, 35]);
    const r = normaliser([page(point("a", [111319.49079327357, 0]))], { ...p, crs: "EPSG:3857" });
    expect((r.collection.features[0]!.geometry.coordinates as number[])[0]).toBeCloseTo(1, 10);
    expect(() => normaliser([{ ...e, crs: { properties: { name: "EPSG:3857" } } }], p)).toThrow("contradictoire");
    expect(() => normaliser([e], { ...p, crs: "OGC:CRS84", axes: "yx" })).toThrow("axes");
  });

  it("conserve le trou d'un polygone, isole anneau ouvert, altitude et valeur non numérique", () => {
    const contour = [[0,0],[2,0],[2,2],[0,2],[0,0]];
    const trou = [[0.5,0.5],[0.5,1],[1,1],[1,0.5],[0.5,0.5]];
    const polygone = { type: "Feature", properties: { id: "zone" }, geometry: { type: "Polygon", coordinates: [contour, trou] } };
    const r = normaliser([page(polygone, { ...polygone, geometry: { type: "Polygon", coordinates: [contour.slice(1)] } },
      point("x", [1, 2, 3]), point("y", [1, 2], { distance: "" }))], p);
    expect(r.collection.features[0]!.geometry.coordinates).toEqual([contour, trou]);
    expect(r.quarantaine.map(x => x.indice)).toEqual([2,3,4]);
  });

  it("dédoublonne entre pages et écarte toutes les occurrences d'une même clé en conflit", () => {
    const a = point("a", [1, 1]);
    const b = point("b", [0, 0]);
    const r = normaliser([page(a,b), page(b,a,point("a", [1, 2]))], p);
    expect(r.doublons).toBe(1);
    expect(r.collection.features).toEqual([b]);
    expect(r.quarantaine.map(x => x.indice)).toEqual([1,4,5]);
  });

  it("aucune lecture sans droit de tuilage", async () => {
    const query = vi.fn();
    await expect(preparerDerives({ query }, { source: "essai", originaux: ["acquisitions/" + "a".repeat(64)],
      parametres: p, tuiles: [{ z: 1, x: 0, y: 1 }], verifier: async () =>
        lireDroits({ calcul: "autorise", stockage: "autorise", commercial: "autorise", consultation: "autorise" }),
    })).rejects.toThrow("Droits");
    expect(query).not.toHaveBeenCalled();
  });
});
