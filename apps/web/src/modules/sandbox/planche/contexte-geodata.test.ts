import { describe, expect, it } from "vitest";
import { coucheBati, coucheContexte, empriseGeoJson, lireContexte } from "./contexte-geodata";

const EMPRISE = [6.62, 46.51, 6.64, 46.53] as const;
const droits = { consultation: "autorise", export: "autorise", tuiles: "autorise" };
const couche = (x: Record<string, unknown> = {}, v: Record<string, unknown> = {}) => ({
  id: "c1", titre: "Voirie", typeGeometrie: "ligne", raster: null, proprietesExposees: ["code", "highway", "largeur_m", "motif_largeur"],
  emprise: JSON.stringify({ type: "Polygon", coordinates: [[[6.6, 46.5], [6.7, 46.5], [6.7, 46.6], [6.6, 46.6], [6.6, 46.5]]] }),
  version: { id: "v1", libelle: "base", licence: "ODbL 1.0", attribution: "© OSM", droits, source: { titre: "OpenStreetMap" }, qualification: { etat: "qualifiee" }, ...v }, ...x,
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

describe("F09.9 · couches de bâti proposées", () => {
  const bati = (v: Record<string, unknown> = {}, x: Record<string, unknown> = {}) =>
    couche({ id: "b1", titre: "Bâti", typeGeometrie: "polygone", proprietesExposees: ["code", "building", "height", "building:levels"], ...x }, { id: "vb1", qualification: { etat: "qualifiee" }, ...v });
  it("retient une couche surfacique qualifiée, consultable et exportable, qui recoupe l'emprise", () => {
    expect(coucheBati(bati(), EMPRISE)).toMatchObject({ coucheId: "b1", versionId: "vb1", titre: "Bâti", licence: "ODbL 1.0", attribution: "© OSM" });
  });
  it("écarte une version provisoire ou sans qualification, une couche linéaire, un export refusé", () => {
    expect(coucheBati(bati({ qualification: { etat: "provisoire", motif: "relevé partiel", decision: "D-GD-1" } }), EMPRISE)).toBeNull();
    expect(coucheBati(bati({ qualification: undefined }), EMPRISE)).toBeNull();
    expect(coucheBati(couche({}, { qualification: { etat: "qualifiee" } }), EMPRISE)).toBeNull();
    expect(coucheBati(bati({ droits: { ...droits, export: "refuse" } }), EMPRISE)).toBeNull();
    expect(coucheContexte(bati(), EMPRISE)).toBeNull();
  });
  it("écarte une couche de polygones qualifiée qui ne se déclare pas bâtie (commune, parcelle)", () => {
    expect(coucheBati(bati({}, { titre: "Communes", proprietesExposees: ["code", "population"] }), EMPRISE)).toBeNull();
    expect(coucheBati(bati({}, { proprietesExposees: null }), EMPRISE)).toBeNull();
    expect(coucheBati(bati({}, { proprietesExposees: ["height", "building:levels"] }), EMPRISE)).toBeNull();
  });
  it("relit les propriétés scalaires exposées, sans rien convertir", () => {
    const r = lireContexte({ coucheId: "b1", versionId: "vb1", objets: [
      { code: "way/1", geometrie: null, proprietes: { height: "12.5", "building:levels": "4", n: 3, liste: [1], objet: {}, vide: null } },
      { code: "way/2", geometrie: null, proprietes: [1] },
    ] }, EMPRISE);
    expect(r.objets).toEqual([
      { code: "way/1", nom: null, geometrie: null, proprietes: { height: "12.5", "building:levels": "4", n: 3 } },
      { code: "way/2", nom: null, geometrie: null },
    ]);
  });
});

describe("F09.9 · voirie attestée (avis E-27 Claude)", () => {
  it("écarte « Canaux d'eau » : couche linéaire qualifiée qui n'expose pas highway", () => {
    expect(coucheContexte(couche({ id: "osm-mar-canaux", titre: "Canaux d'eau", proprietesExposees: ["code", "waterway"] }), EMPRISE)).toBeNull();
  });
  it("écarte une voirie provisoire ou sans déclaration de propriétés", () => {
    expect(coucheContexte(couche({}, { qualification: { etat: "provisoire", motif: "relevé partiel", decision: "D-GD-1" } }), EMPRISE)).toBeNull();
    expect(coucheContexte(couche({ proprietesExposees: null }), EMPRISE)).toBeNull();
  });
});
