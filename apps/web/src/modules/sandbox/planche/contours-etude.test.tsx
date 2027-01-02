import { describe, expect, it } from "vitest";
import { centreDe, longueurEchelle } from "./contours-etude";
import { lireContoursPlaces } from "./planches-client";

const CARRE = [[0, 0], [10, 0], [10, 10], [0, 10]];
const LUE = { etat: "lue", placement: "cale", nord: 12, distanceM: 40, loin: false, etude: [[CARRE]], variantes: [{ nom: "A", etat: "lue", polygones: [[CARRE]], aireM2: 100 }, { nom: null, etat: "non_conservee" }] };

describe("Contours d'une étude reçue, côté Planche", () => {
  it("lit une réponse entière et refuse une réponse incomplète", () => {
    expect(lireContoursPlaces(LUE)).toBe(LUE);
    expect(lireContoursPlaces({ etat: "indisponible", motif: "sans_variante" })).not.toBeNull();
    for (const faux of [null, { etat: "indisponible", motif: "?" }, { ...LUE, distanceM: null }, { ...LUE, etude: [] }, { ...LUE, variantes: [{ nom: "A", etat: "lue", polygones: [[[[0, "x"]]]], aireM2: 1 }] }, { ...LUE, variantes: [{ nom: "A", etat: "autre" }] }]) {
      expect(lireContoursPlaces(faux)).toBeNull();
    }
  });

  it("place le numéro au centre de surface du contour", () => {
    expect(centreDe([[0, 0], [10, 0], [10, 10], [0, 10]])).toEqual({ x: 5, y: -5 });
    const l = centreDe([[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]]);
    expect([l.x, l.y]).toEqual([11, -11]);
  });

  it("choisit une longueur d'échelle ronde, au plus le quart du cadre", () => {
    expect([7, 100, 220, 4000].map(longueurEchelle)).toEqual([1, 20, 50, 1000]);
  });
});
