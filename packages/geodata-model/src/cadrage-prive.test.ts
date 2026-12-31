import { describe, expect, it } from "vitest";
import { cameraArrondie, centreArrondi } from "./cadrage-prive.js";

const taille = { largeur: 1280, hauteur: 900 };
describe("cadrage d'un export avec un site privé actif", () => {
  it("deux vues voisines donnent la même feuille : le centre exact n'est pas retrouvé", () => {
    const a = centreArrondi([12.340012, 5.670034], 1000), b = centreArrondi([12.340102, 5.670084], 1000);
    expect(a).toEqual(b);
    expect(a).not.toEqual([12.340012, 5.670034]);
  });
  it("le décalage reste sous un vingtième du petit côté sur chaque axe", () => {
    for (const [lon, lat] of [[12.340012, 5.670034], [-71.23456, 46.81234], [151.2093, -33.8688]] as const) {
      const [x, y] = centreArrondi([lon, lat], 2000);
      expect(Math.abs(y - lat) * 111_320).toBeLessThanOrEqual(100.001);
      expect(Math.abs(x - lon) * 111_320 * Math.cos((y * Math.PI) / 180)).toBeLessThanOrEqual(100.001);
      const c = cameraArrondie({ lon, lat, zoom: 15.37 }, taille), monde = 512 * 2 ** 15;
      expect(Math.abs((c.lon - lon) / 360) * monde).toBeLessThanOrEqual(45.001);
    }
  });
  it("le zoom ne donne plus l'étendue du site, et la vue ne rétrécit jamais", () => {
    expect(cameraArrondie({ lon: 12.34, lat: 5.67, zoom: 15.37 }, taille).zoom).toBe(15);
    expect(cameraArrondie({ lon: 12.34, lat: 5.67, zoom: 15.12 }, taille)).toEqual(cameraArrondie({ lon: 12.34, lat: 5.67, zoom: 15.37 }, taille));
    expect(cameraArrondie({ lon: 12.34, lat: 5.67, zoom: 15.5 }, taille).zoom).toBe(15.5);
  });
  it("une caméra déjà arrondie ne bouge plus, et les bords du monde restent finis", () => {
    const c = cameraArrondie({ lon: -71.23456, lat: 46.81234, zoom: 14.9 }, taille), d = cameraArrondie(c, taille);
    expect(d.lon).toBeCloseTo(c.lon, 7); expect(d.lat).toBeCloseTo(c.lat, 7);
    for (const v of [...centreArrondi([180, 85], 5_000_000), ...Object.values(cameraArrondie({ lon: -180, lat: -85.05, zoom: 0 }, taille))]) expect(Number.isFinite(v)).toBe(true);
  });
});
