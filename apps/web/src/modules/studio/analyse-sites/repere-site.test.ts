import { expect, it } from "vitest";
import { aireSite, controlerContour, geometrieDuContour, versSite, zoneSite, type PointSite } from "./repere-site";

const carre = (d: number, cx = 0, cy = 0): PointSite[] => [[-d, -d], [d, -d], [d, d], [-d, d]].map(([x, y]) => ({ x: cx + x!, y: cy + y! }));
const polygone = (...anneaux: [number, number][][]) => ({ type: "Polygon", coordinates: anneaux.map(a => [...a, a[0]!]) });
const zone = zoneSite(polygone([[10, 40], [10.002, 40], [10.002, 40.002], [10, 40.002]]))!;

it("place le repère au centre de la zone d'étude, en mètres", () => {
  expect(zone.repere.lon).toBeCloseTo(10.001, 9);
  expect(zone.repere.lat).toBeCloseTo(40.001, 9);
  // Un degré de latitude à 40° : 111 035 m ; de longitude : 85 394 m (tables de l'ellipsoïde WGS 84).
  expect(zone.repere.metresLat).toBeCloseTo(111_035, -1);
  expect(zone.repere.metresLon).toBeCloseTo(85_394, -1);
  expect(zone.largeur).toBeCloseTo(170.8, 0);
});

it("revient au même point, au pas de GeoData", () => {
  const { coordinates: [anneau] } = geometrieDuContour(carre(20), zone.repere);
  expect(anneau).toHaveLength(5);
  expect(anneau![4]).toEqual(anneau![0]);
  carre(20).forEach((p, i) => {
    const relu = versSite(zone.repere, anneau![i]!);
    expect(Math.hypot(relu.x - p.x, relu.y - p.y)).toBeLessThan(0.0079);
  });
});

it("refuse un contour incomplet, croisé ou hors de la zone", () => {
  expect(aireSite(carre(20))).toBe(1600);
  expect(controlerContour(carre(20), zone)).toBeNull();
  expect(controlerContour(carre(20).slice(0, 2), zone)).toBe("points");
  const [a, b, c, d] = carre(20);
  expect(controlerContour([a!, c!, b!, d!], zone)).toBe("croise");
  expect(controlerContour([a!, b!, a!], zone)).toBe("croise");
  expect(controlerContour(carre(20, 80), zone)).toBe("dehors");
  // Le contour de la zone elle-même est admis : il en suit le bord.
  expect(controlerContour(zone.anneaux[0]!, zone)).toBeNull();
});

it("tient compte d'un trou et d'un creux de la zone", () => {
  const trouee = zoneSite(polygone([[10, 40], [10.002, 40], [10.002, 40.002], [10, 40.002]],
    [[10.0009, 40.0009], [10.0009, 40.0011], [10.0011, 40.0011], [10.0011, 40.0009]]))!;
  expect(controlerContour(carre(40), trouee)).toBe("dehors");
  expect(controlerContour(carre(5), trouee)).toBe("dehors");
  expect(controlerContour(carre(10, 50), trouee)).toBeNull();
  // En U : les quatre sommets sont dedans, un côté traverse le creux.
  const u = zoneSite(polygone([[10, 40], [10.003, 40], [10.003, 40.003], [10.002, 40.003], [10.002, 40.001], [10.001, 40.001], [10.001, 40.003], [10, 40.003]]))!;
  const pont = [{ x: -100, y: 50 }, { x: 100, y: 50 }, { x: 100, y: 60 }, { x: -100, y: 60 }];
  expect(controlerContour(pont, u)).toBe("dehors");
});

it("ne dessine ni une ligne, ni une zone trop étendue pour un seul plan", () => {
  expect(zoneSite({ type: "LineString", coordinates: [[0, 0], [1, 1]] })).toBeNull();
  expect(zoneSite(polygone([[10, 40], [13, 40], [13, 41], [10, 41]]))).toBeNull();
  expect(zoneSite(undefined)).toBeNull();
});
