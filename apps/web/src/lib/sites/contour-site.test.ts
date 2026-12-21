// Contour du site privé repris par le menu « Sites » (P.118 bis) : un KMZ importé dans GeoData puis enregistré comme site
// commun doit garder son contour (zone indicative WGS 84), sans devenir une parcelle cadastrale.
import { describe, expect, it } from "vitest";
import { contourGeoJson, positionSite, validerContenuSite, type ContenuSite } from "@parcours/domain-model";
import { fusionnerEtatModule, zoneDepuisSitePrive } from "./contour-site";

const ANNEAU = [[6.6301, 46.5201], [6.6309, 46.5201], [6.6309, 46.5206], [6.6301, 46.5206], [6.6301, 46.5201]] as const;
const KMZ = { origine: "kml" as const, geometrie: { repere: "geographic" as const, type: "Polygon" as const, coordinates: [ANNEAU] } };
const VIDE: ContenuSite = {
  fiche: { nom: "P.118 bis", nature: null, lieu: "" },
  parcelle: null,
  observations: { frontageEdge: null, approachStatus: "hypothesis", priority: "balanced", frontContext: "unknown", backContext: "unknown", source: "", note: "", geographic: null, observedAt: null, nord: null, altitudeReference: null },
  altimetrie: null,
  zone: null,
};

describe("Menu Sites — contour du site privé (P.118 bis)", () => {
  it("un site enregistré depuis GeoData avec un KMZ actif garde son contour, en zone indicative importée, jamais en parcelle", () => {
    const centre = { geographic: { longitude: 6.6305, latitude: 46.52035, source: "Centre de la carte GeoData" } };
    const c = fusionnerEtatModule(VIDE, { observations: centre, zone: zoneDepuisSitePrive(KMZ) });
    expect(c.zone).toEqual({ anneau: ANNEAU.map(([x, y]) => [x, y]), provenance: "import" });
    expect(c.parcelle).toBeNull();
    expect(validerContenuSite(c).ok).toBe(true);
    expect(contourGeoJson(c, null)?.properties.nature).toBe("zone-indicative");
    expect(positionSite(c, null)?.hypothese).toBe(true);
  });

  it("sans site privé actif, le contour déjà enregistré n'est pas effacé", () => {
    const avec = { ...VIDE, zone: { anneau: ANNEAU.map(([x, y]) => [x, y] as const), provenance: "import" as const } };
    expect(fusionnerEtatModule(avec, {}).zone).toBe(avec.zone);
  });

  it("origines et géométries : dessin repris, point ou plusieurs polygones non repris (rien d'inventé), trou écarté", () => {
    expect(zoneDepuisSitePrive({ ...KMZ, origine: "dessin" })?.provenance).toBe("dessin");
    expect(zoneDepuisSitePrive({ origine: "emplacement", geometrie: { type: "Point", coordinates: [6.63, 46.52] } })).toBeNull();
    expect(zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "MultiPolygon", coordinates: [[ANNEAU], [ANNEAU]] } })).toBeNull();
    expect(zoneDepuisSitePrive({ origine: "kml", geometrie: { type: "MultiPolygon", coordinates: [[ANNEAU]] } })?.anneau).toHaveLength(5);
    const trou = [[6.6303, 46.5203], [6.6304, 46.5203], [6.6304, 46.5204], [6.6303, 46.5203]] as const;
    expect(zoneDepuisSitePrive({ ...KMZ, geometrie: { ...KMZ.geometrie, coordinates: [ANNEAU, trou] } })?.anneau).toHaveLength(5);
    expect(zoneDepuisSitePrive(null)).toBeNull();
  });

  it("un contour au-delà de la borne d'une zone (2000 sommets) n'est pas tronqué : non repris", () => {
    const long = Array.from({ length: 2001 }, (_, i) => [6.63 + Math.cos(i / 318) * 1e-3, 46.52 + Math.sin(i / 318) * 1e-3] as const);
    expect(zoneDepuisSitePrive({ ...KMZ, geometrie: { ...KMZ.geometrie, coordinates: [[...long, long[0]!]] } })).toBeNull();
  });
});
