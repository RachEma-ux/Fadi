import { describe, expect, it } from "vitest";
import { limiteGeoData } from "./limites-requetes.js";

describe("X-257 — limite de requêtes par chemin GeoData", () => {
  it("toutes les tuiles d'une carte ont la limite des tuiles", () => {
    for (const chemin of ["/tuiles/couche-a/12/2048/1361", "/etiquettes/couche-a/12/2048/1361", "/raster/couche-r/9/266/180.png",
      "/raster/couche-r/9/266/180", "/terrain/tuiles/ver-1/ombrage/14/8530/5795", "/terrain/courbes/ver-1/14/8530/5795"])
      expect(limiteGeoData(chemin), chemin).toBe("tuiles");
  });
  it("le relais des fonds garde sa limite propre", () => {
    expect(limiteGeoData("/fonds-relais/fournisseur/plan/3/4/2")).toBe("relais");
  });
  it("les lectures et les écritures gardent la limite de l'API", () => {
    for (const chemin of ["/catalogue", "/terrain/jeux", "/terrain/point", "/terrain/profil", "/terrain/plage", "/raster/couche-r",
      "/etiquettes/couche-a", "/terrain/tuiles/ver-1/ombrage", "/diagrammes", "/couches/c/vue", "/champs/c", "/exports"])
      expect(limiteGeoData(chemin), chemin).toBe("api");
  });
});
