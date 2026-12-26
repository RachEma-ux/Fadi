import { describe, expect, it } from "vitest";
import { lireEmplacementGeoData } from "./emplacements-geodata";

describe("emplacement GeoData lu par la Planche", () => {
  const recu = { id: "gdempl_1", lieu: "Essai", latitude: 30, longitude: -12, altitude: null, nord: 12 };
  it("reprend la position et le nord saisi", () => {
    expect(lireEmplacementGeoData(recu)).toEqual({ id: "gdempl_1", emplacement: { lieu: "Essai", latitude: 30, longitude: -12, nord: 12 } });
  });
  it("un nord non précisé garde l'axe du dessin, sans lui donner de statut", () => {
    const e = lireEmplacementGeoData({ ...recu, nord: null })!.emplacement;
    expect(e.nord).toBe(0);
    expect(e).not.toHaveProperty("nordStatut");
  });
  it("l'altitude garde sa source et son statut ; non précisés, ils restent absents", () => {
    expect(lireEmplacementGeoData({ ...recu, altitude: 42, altitudeSource: "Levé d'essai", altitudeStatut: "estimee" })!.emplacement).toMatchObject({ altitude: 42, altitudeSource: "Levé d'essai", altitudeStatut: "estimee" });
    const nue = lireEmplacementGeoData({ ...recu, altitude: 42, altitudeSource: null, altitudeStatut: null })!.emplacement;
    expect(nue).not.toHaveProperty("altitudeSource");
    expect(nue).not.toHaveProperty("altitudeStatut");
  });
  it("sans altitude, ni source ni statut", () => {
    const e = lireEmplacementGeoData({ ...recu, altitudeSource: "Levé d'essai", altitudeStatut: "declaree" })!.emplacement;
    expect(e).not.toHaveProperty("altitudeSource");
    expect(e).not.toHaveProperty("altitudeStatut");
  });
  it("un nord illisible est refusé", () => {
    expect(lireEmplacementGeoData({ ...recu, nord: "est" })).toBeNull();
  });
});
