import { describe, expect, it } from "vitest";
import { limiteGeoData } from "./limites-requetes.js";

describe("X-257 — limite de requêtes par chemin GeoData", () => {
  it("toutes les tuiles d'une carte ont la limite des tuiles", () => {
    for (const chemin of ["/tuiles/couche-a/12/2048/1361", "/etiquettes/couche-a/12/2048/1361", "/raster/couche-r/9/266/180.png",
      "/raster/couche-r/9/266/180", "/tuiles/couche-a/12/2048/1361.pbf", "/tuiles/couche-a/12/2048/1361.mvt", "/etiquettes/couche-a/12/2048/1361.pbf", "/terrain/tuiles/ver-1/ombrage/14/8530/5795.png", "/terrain/courbes/ver-1/14/8530/5795.pbf", "/terrain/tuiles/ver-1/ombrage/14/8530/5795", "/terrain/courbes/ver-1/14/8530/5795"])
      expect(limiteGeoData("GET", chemin), chemin).toBe("tuiles");
  });
  it("une écriture compte dans la limite de l'API, même sur un chemin de tuile ou du relais ; HEAD est une lecture", () => {
    for (const chemin of ["/tuiles/couche-a/12/2048/1361", "/etiquettes/couche-a/12/2048/1361", "/raster/couche-r/9/266/180.png",
      "/terrain/tuiles/ver-1/ombrage/14/8530/5795", "/terrain/courbes/ver-1/14/8530/5795", "/fonds-relais/fournisseur/plan/3/4/2"]) {
      for (const methode of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) expect(limiteGeoData(methode, chemin), `${methode} ${chemin}`).toBe("api");
      expect(limiteGeoData("HEAD", chemin), chemin).toBe(limiteGeoData("GET", chemin));
    }
  });
  it("un chemin qui ressemble à une tuile sans en être une garde la limite de l'API", () => {
    for (const chemin of ["/tuiles/", "/tuiles/couche-a", "/tuiles/couche-a/12/2048", "/tuiles/couche-a/12/2048/1361/plus", "/tuiles/a/b/12/2048/1361", "/tuiles/couche-a/z/x/y",
      "/raster/couche-r/9/266/180.svg", "/etiquettes/couche-a/12/2048/1361/", "/x/tuiles/couche-a/1/1/1"]) expect(limiteGeoData("GET", chemin), chemin).toBe("api");
  });
  it("le relais des fonds garde sa limite propre", () => {
    expect(limiteGeoData("GET", "/fonds-relais/fournisseur/plan/3/4/2")).toBe("relais");
  });
  it("les lectures et les écritures gardent la limite de l'API", () => {
    for (const chemin of ["/catalogue", "/terrain/jeux", "/terrain/point", "/terrain/profil", "/terrain/plage", "/raster/couche-r",
      "/etiquettes/couche-a", "/terrain/tuiles/ver-1/ombrage", "/diagrammes", "/couches/c/vue", "/champs/c", "/exports"])
      expect(limiteGeoData("GET", chemin), chemin).toBe("api");
  });
});
