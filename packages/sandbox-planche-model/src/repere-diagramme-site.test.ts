import { describe, expect, it } from "vitest";
import { deriverPositionHorizontaleDiagramme, placerPositionDiagrammeSite, type PositionSiteCE, type RepereDiagrammeSite } from "./repere-diagramme-site.js";
import type { SourceTerrainLue } from "./terrain-site.js";

const repere: RepereDiagrammeSite = { versionPlanche: "planche-42", emplacement: { longitude: -7.61, latitude: 33.55, nord: 27 },
  vertical: "EPSG:5720", zero: 48 };
const s: SourceTerrainLue = { versionId: "jeu-site-v1", referenceVerticale: { statut: "declaree", code: "EPSG:5720" } };
const origine: PositionSiteCE = { crs: "OGC:CRS84", lon: -7.61, lat: 33.55, altitude: 51.5 };

describe("05 : preuve du repère local BIM–SIG", () => {
  it("conserve l'origine et applique le zéro uniquement dans le datum confirmé", () => {
    expect(placerPositionDiagrammeSite(repere, s, origine)).toMatchObject({
      genre: "pret", repere: "dessin", unite: "m", x: 0, y: 0, z: 3.5, versionPlanche: "planche-42", versionSource: "jeu-site-v1",
    });
  });
  it("conserve l’orientation d'une géométrie dans les deux sens, sans convertir ses coordonnées en degrés sur la scène", () => {
    for (const [x, y] of [[-24.5, 83], [420, -185], [15, 0]] as const) {
      const p = deriverPositionHorizontaleDiagramme(repere, x, y);
      expect(p).toBeTruthy();
      const r = placerPositionDiagrammeSite(repere, s, p!);
      if (r.genre !== "pret") throw new Error(r.cause);
      expect(r.x).toBeCloseTo(x, 6);
      expect(r.y).toBeCloseTo(y, 6);
      expect(r.z).toBeNull();
    }
  });
  it("le nord vrai à 90° projette un déplacement vers le nord sur +X, et l'est sur -Y", () => {
    const p = { ...repere, emplacement: { ...repere.emplacement, nord: 90 } };
    const n = placerPositionDiagrammeSite(p, s, { ...origine, lat: origine.lat + 0.0001 });
    const e = placerPositionDiagrammeSite(p, s, { ...origine, lon: origine.lon + 0.0001 });
    if (n.genre !== "pret" || e.genre !== "pret") throw new Error("repère non résolu");
    expect(n.x).toBeGreaterThan(10);
    expect(n.y).toBeCloseTo(0);
    expect(e.x).toBeCloseTo(0);
    expect(e.y).toBeLessThan(-9);
  });
  it("refuse EPSG inconnu, vertical différent, zéro manquant, zone lointaine et positions non finies", () => {
    expect(placerPositionDiagrammeSite(repere, s, { ...origine, crs: "EPSG:4326" } as unknown as PositionSiteCE)).toEqual({ genre: "refus", cause: "position" });
    expect(placerPositionDiagrammeSite(repere, { ...s, referenceVerticale: { statut: "declaree", code: "EGM96" } }, origine)).toEqual({ genre: "refus", cause: "vertical" });
    expect(placerPositionDiagrammeSite({ ...repere, zero: null }, s, origine)).toEqual({ genre: "refus", cause: "vertical" });
    expect(placerPositionDiagrammeSite(repere, s, { ...origine, lon: 14.9 })).toEqual({ genre: "refus", cause: "hors-site" });
    expect(placerPositionDiagrammeSite(repere, s, { ...origine, lon: Infinity })).toEqual({ genre: "refus", cause: "position" });
  });
});
