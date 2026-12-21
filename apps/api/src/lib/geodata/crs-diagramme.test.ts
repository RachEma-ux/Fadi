import { describe, expect, it } from "vitest";
import { crsDiagramme } from "./crs-diagramme.js";

describe("GDE · repère d'une source de diagramme", () => {
  it("ramène les chaînes de l'import au code du contrat", () => {
    expect(crsDiagramme("WGS 84 (CRS84)")).toBe("OGC:CRS84");
    expect(crsDiagramme("WGS 84 (CRS84, RFC 7946)")).toBe("OGC:CRS84");
    expect(crsDiagramme("CRS84")).toBe("OGC:CRS84");
    // Raster importé (raster.ts) et GeoPackage (geodata-reference.ts) : sans ce passage, tout diagramme qui les compose,
    // même masqués, était refusé (404) à l'enregistrement.
    expect(crsDiagramme("EPSG:4326 (GeoTIFF)")).toBe("EPSG:4326");
    expect(crsDiagramme("EPSG:4326 (GeoPackage, table communes)")).toBe("EPSG:4326");
    expect(crsDiagramme("EPSG:3857")).toBe("EPSG:3857");
  });
  it("ne devine rien : un repère non reconnu est refusé", () => {
    for (const crs of ["EPSG:26191", "EPSG:26191 (GeoTIFF)", "EPSG:43260", "EPSG:4326 (a) (b)", "", null, 4326]) expect(crsDiagramme(crs)).toBeNull();
  });
});
