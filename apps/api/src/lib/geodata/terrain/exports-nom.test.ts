import { expect, it } from "vitest";
import { nomFichierExport } from "./exports.js";

it("B6 : le nom du fichier dit son contenu, jamais le jeu ni le lieu", () => {
  expect(nomFichierExport("geotiff", "MNT", null)).toBe("relief-mnt-altitude.tif");
  expect(nomFichierExport("courbes-geojson", "MNS", 5)).toBe("relief-mns-courbes-5m.geojson");
  expect(nomFichierExport("courbes-dxf", "MNT", 0.5)).toBe("relief-mnt-courbes-0.5m.dxf");
});
