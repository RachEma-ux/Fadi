import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_OBSERVATIONS } from "@parcours/domain-model";
import { bilanOuverture } from "./ouverture-site";

const carre = [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][];
const { elevation: _e, ...vides } = DEFAULT_SITE_OBSERVATIONS;
const site = (suite: object = {}) => ({
  parcelle: { vertices: carre.map(([x, y]) => [x + 100, y + 200]), vertexIds: [], crs: "EPSG:26191", units: "m", officialArea: null, parcelNumber: "", commune: "", sourceFile: "" },
  observations: { ...vides, nord: null, altitudeReference: null }, altimetrie: null, position: { longitude: 1, latitude: 2, source: "", hypothese: false }, ...suite,
}) as never;
const projet = (observations: object = {}, lon = 1) => ({
  parcel: { crs: "EPSG:26191", local: carre.map(([x, y]) => [x - 5, y - 5]), vertexCount: 4 }, geo: { center: { lon, lat: 2 } }, observations: { ...DEFAULT_SITE_OBSERVATIONS, ...observations },
}) as never;

describe("bilanOuverture : ce qu'ouvrir un site changerait", () => {
  it("nomme chaque saisie du projet que le site laisserait vide", () => {
    const b = bilanOuverture(site(), projet({ note: "saisie", elevation: { at: "x", points: [[1, 2, 3]], range: 0, source: "s" } }, 9));
    expect(b).toEqual({ parcelle: "remplacee", videes: ["Observation ou hypothèse de contexte", "Altimétrie"], change: true });
  });
  it("même parcelle : rien n'est vidé, et rien ne change si le site n'apporte rien", () => {
    expect(bilanOuverture(site(), projet({ note: "saisie" }))).toEqual({ parcelle: "identique", videes: [], change: false });
    expect(bilanOuverture(site({ observations: { ...vides, note: "du site", nord: null, altitudeReference: null } }), projet({ note: "saisie" })).change).toBe(true);
  });
  it("un même contour posé ailleurs est une autre parcelle ; un site sans parcelle garde celle du projet", () => {
    expect(bilanOuverture(site(), projet({}, 1.001)).parcelle).toBe("remplacee");
    expect(bilanOuverture(site({ parcelle: null, position: null }), projet())).toEqual({ parcelle: "absente", videes: [], change: false });
  });
});
