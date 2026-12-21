import { describe, expect, it } from "vitest";
import { coucheContexte, empriseGeoJson, lireContexte } from "./contexte-geodata";

const EMPRISE = [6.62, 46.51, 6.64, 46.53] as const;
const droits = { consultation: "autorise", export: "autorise", tuiles: "autorise" };
const couche = (x: Record<string, unknown> = {}, v: Record<string, unknown> = {}) => ({
  id: "c1", titre: "Voirie", typeGeometrie: "ligne", raster: null,
  emprise: JSON.stringify({ type: "Polygon", coordinates: [[[6.6, 46.5], [6.7, 46.5], [6.7, 46.6], [6.6, 46.6], [6.6, 46.5]]] }),
  version: { id: "v1", libelle: "base", licence: "ODbL 1.0", attribution: "© OSM", droits, source: { titre: "OpenStreetMap" }, ...v }, ...x,
});

describe("F09.9 · couches proposées pour le contexte", () => {
  it("retient une couche linéaire vectorielle qui recoupe l'emprise, avec consultation et export autorisés", () => {
    expect(coucheContexte(couche(), EMPRISE)).toEqual({ coucheId: "c1", versionId: "v1", titre: "Voirie", source: "OpenStreetMap", libelle: "base", licence: "ODbL 1.0", attribution: "© OSM" });
  });
  it("écarte les autres : polygones, raster, hors emprise, export ou consultation non autorisés, emprise absente", () => {
    expect(coucheContexte(couche({ typeGeometrie: "polygone" }), EMPRISE)).toBeNull();
    expect(coucheContexte(couche({ raster: "MNT" }), EMPRISE)).toBeNull();
    expect(coucheContexte(couche({ emprise: JSON.stringify({ type: "Point", coordinates: [7, 47] }) }), EMPRISE)).toBeNull();
    expect(coucheContexte(couche({}, { droits: { ...droits, export: "inconnu" } }), EMPRISE)).toBeNull();
    expect(coucheContexte(couche({}, { droits: { ...droits, consultation: "refuse" } }), EMPRISE)).toBeNull();
    expect(coucheContexte(couche({ emprise: null }), EMPRISE)).toBeNull();
    expect(coucheContexte(null, EMPRISE)).toBeNull();
  });
  it("emprise d'une géométrie GeoJSON, sinon null", () => {
    expect(empriseGeoJson({ type: "LineString", coordinates: [[1, 2], [3, -1]] })).toEqual([1, -1, 3, 2]);
    expect(empriseGeoJson({ type: "Point", coordinates: [] })).toBeNull();
    expect(empriseGeoJson(null)).toBeNull();
  });
});

describe("F09.9 · réponse relue", () => {
  it("ne garde que les champs attendus ; une valeur absente reste nulle", () => {
    const r = lireContexte({ coucheId: "c1", versionId: "v1", licence: "ODbL 1.0", attribution: "", objets: [{ code: "w1", nom: "Rue", geometrie: { type: "LineString", coordinates: [] }, autre: 1 }, { nom: "sans code" }], secret: 1 }, EMPRISE);
    expect(r).toEqual({ coucheId: "c1", versionId: "v1", titre: null, source: null, libelle: null, licence: "ODbL 1.0", attribution: null, emprise: EMPRISE,
      objets: [{ code: "w1", nom: "Rue", geometrie: { type: "LineString", coordinates: [] } }] });
  });
});
