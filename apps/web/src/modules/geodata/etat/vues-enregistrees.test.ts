import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, type Composition } from "@parcours/geodata-model";
import { cadrageValide, reprendreCadrage } from "./vues-enregistrees";

describe("Vues privées", () => {
  const origine = { lon: 0, lat: 0, zoom: 0, cap: 0 };
  it("distingue quatre zéros d’un cadrage incomplet", () => {
    expect(cadrageValide(origine)).toEqual(origine);
    for (const cle of Object.keys(origine)) {
      expect(cadrageValide({ ...origine, [cle]: undefined })).toBeNull();
      expect(cadrageValide({ ...origine, [cle]: null })).toBeNull();
    }
  });
  it("refuse les nombres invalides et respecte les bornes GeoData", () => {
    for (const champ of [{ lon: -181 }, { lat: 86 }, { zoom: -1 }, { zoom: 23 }, { cap: Infinity }, { lon: "0" }]) {
      expect(cadrageValide({ ...origine, ...champ })).toBeNull();
    }
    expect(cadrageValide({ ...origine, cap: -15 })).toEqual({ ...origine, cap: 345 });
  });
  it("ne remplace ni le fond, ni les couches, styles, filtres ou versions", () => {
    const active: Composition = {
      ...COMPOSITION_INITIALE, fond: "fond-test",
      couches: [{ coucheId: "objet", versionId: "v1", visible: true, opacite: 0,
        filtre: { propriete: "type", operateur: "egal", valeur: "test" },
        style: { mode: "categories" } }],
    };
    const apres = reprendreCadrage(active, origine);
    expect(apres).toEqual({ ...active, camera: origine });
    expect(apres.couches).toBe(active.couches);
    expect(active.camera).toBe(COMPOSITION_INITIALE.camera);
  });
});
