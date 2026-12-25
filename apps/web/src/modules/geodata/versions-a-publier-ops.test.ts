import { describe, expect, it } from "vitest";
import { contourDe, libelleBlocage, lireEmpriseFichier, traceContour } from "./versions-a-publier-ops";

const carre = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };
const objet = (geometry: unknown) => ({ type: "Feature", properties: {}, geometry });

describe("versions à publier", () => {
  it("lit un seul contour, nu, en objet ou en collection ; refuse le reste avec son motif", () => {
    for (const g of [carre, objet(carre), { type: "FeatureCollection", features: [objet(carre)] }]) expect(lireEmpriseFichier(JSON.stringify(g))).toEqual({ ok: true, contour: carre });
    const message = (t: string) => { const r = lireEmpriseFichier(t); return r.ok ? null : r.message; };
    expect(message("{")).toMatch(/GeoJSON lisible/);
    expect(message(JSON.stringify({ type: "FeatureCollection", features: [objet(carre), objet(carre)] }))).toMatch(/un seul contour/);
    expect(message(JSON.stringify({ type: "FeatureCollection", features: [] }))).toMatch(/un seul contour/);
    expect(message(JSON.stringify(objet({ type: "Point", coordinates: [0, 0] })))).toMatch(/polygone/);
  });
  it("dessine le contour dans son cadre, ou rien", () => {
    expect(traceContour(contourDe(carre)!, 100, 60)).toMatch(/^M30\.0 50\.0L70\.0 50\.0L70\.0 10\.0L30\.0 10\.0L30\.0 50\.0Z$/);
    expect(traceContour({ type: "Polygon", coordinates: [[[0, 0], [0, 1], [0, 0]]] }, 100, 60)).toBeNull();
    expect(traceContour({ type: "Polygon", coordinates: [] }, 100, 60)).toBeNull();
  });
  it("un blocage inconnu reste signalé", () => {
    expect(libelleBlocage("nouveau")).toBe("Un contrôle du serveur empêche la publication.");
  });
});
