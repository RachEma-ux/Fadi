import { describe, expect, it } from "vitest";
import { diagrammeZone } from "./diagramme-zone.js";
import { composerFondSvg, projectionFond, type CalqueFond } from "./fond-diagramme-svg.js";

// Témoin synthétique : zone rectangulaire de 0,01° autour de (6,6 ; 46,5).
const anneau: [number, number][] = [[6.6, 46.5], [6.61, 46.5], [6.61, 46.505], [6.6, 46.505], [6.6, 46.5]];
const zone = { id: "z1", revision: 1, geometrie: { type: "Polygon", coordinates: [anneau] } };
const P = projectionFond([6.6, 46.5, 6.61, 46.505])!;

describe("GDE-L04b : fond SVG sans WebGL", () => {
  it("même projection que le plan de zone : le fond se superpose au contour", () => {
    const plan = diagrammeZone(zone)!;
    const points = [...plan.chemins[0]!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    anneau.forEach(([lon, lat], i) => {
      const [x, y] = P.projeter(lon, lat);
      expect(x).toBeCloseTo(points[i]![0]!, 3);
      expect(y).toBeCloseTo(points[i]![1]!, 3);
    });
  });

  it("fenêtre lue = le carré entier du plan (0 à 220)", () => {
    const [o, s, e, n] = P.vue;
    expect(P.projeter(o, n).map((v) => +v.toFixed(6))).toEqual([0, 0]);
    expect(P.projeter(e, s).map((v) => +v.toFixed(6))).toEqual([220, 220]);
    expect(o).toBeLessThan(6.6);
    expect(n).toBeGreaterThan(46.505);
    expect(P.degreParUnite).toBeGreaterThan(0);
  });

  it("hors du domaine du plan de zone : aucune projection", () => {
    expect(projectionFond([-170, 0, 170, 10])).toBeNull();
    expect(projectionFond([0, 80, 1, 86])).toBeNull();
    expect(projectionFond([1, 0, 1, 1])).toBeNull();
  });

  it("calques dans l'ordre, couleurs résolues, filtre respecté ; raster et volume déclarés, sans tracé", () => {
    const calques: CalqueFond[] = [
      { etat: "dessine", coucheId: "parcelles", titre: "Parcelles", opacite: 0.8, admis: new Set(["a"]), couleur: (c) => (c === "a" ? "#112233" : "#445566"),
        objets: [
          { code: "a", geometrie: { type: "Polygon", coordinates: [anneau] } },
          { code: "b", geometrie: { type: "Polygon", coordinates: [anneau] } },
        ] },
      { etat: "raster", coucheId: "ortho", titre: "Orthophoto" },
      { etat: "dessine", coucheId: "routes", titre: "Routes", opacite: 2, admis: null, couleur: () => "#2563eb",
        objets: [
          { code: "r1", geometrie: { type: "MultiLineString", coordinates: [[[6.6, 46.501], [6.61, 46.501]]] } },
          { code: "p1", geometrie: { type: "Point", coordinates: [6.605, 46.5025] } },
          { code: "x", geometrie: { type: "LineString", coordinates: [[6.6, 46.5]] } },
        ] },
      { etat: "volume", coucheId: "batiments", titre: "Bâtiments" },
    ];
    const f = composerFondSvg(P, calques);
    expect(f.groupes.map((g) => g.id)).toEqual(["calque-parcelles", "calque-routes"]);
    expect(f.groupes[0]!.elements).toHaveLength(1);
    expect(f.groupes[0]!.elements[0]).toMatchObject({ genre: "surface", couleur: "#112233" });
    expect((f.groupes[0]!.elements[0] as { d: string }).d).toMatch(/^M10 [\d.]+L210 [\d.]+.*Z$/);
    expect(f.groupes[1]!.opacite).toBe(1);
    expect(f.groupes[1]!.elements.map((e) => e.genre)).toEqual(["ligne", "point"]);
    expect(f.nonEvalues).toEqual([
      { coucheId: "ortho", titre: "Orthophoto", motif: "raster" },
      { coucheId: "batiments", titre: "Bâtiments", motif: "volume" },
    ]);
  });

  it("calque refusé par le serveur : aucun groupe, déclaré non évalué à sa place", () => {
    const f = composerFondSvg(P, [
      { etat: "refuse", coucheId: "privee", titre: "privee" },
      { etat: "dessine", coucheId: "vide", titre: "Vide", opacite: 1, admis: null, couleur: () => "#000000", objets: [] },
    ]);
    expect(f.groupes.map((g) => g.id)).toEqual(["calque-vide"]);
    expect(f.nonEvalues).toEqual([{ coucheId: "privee", titre: "privee", motif: "refuse" }]);
  });

  it("aucun objet dans la fenêtre : groupe vide, rien d'inventé", () => {
    const f = composerFondSvg(P, [{ etat: "dessine", coucheId: "vide", titre: "Vide", opacite: 1, admis: null, couleur: () => "#000000", objets: [] }]);
    expect(f.groupes).toEqual([{ id: "calque-vide", coucheId: "vide", titre: "Vide", opacite: 1, elements: [] }]);
    expect(f.nonEvalues).toEqual([]);
  });
});
