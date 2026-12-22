import { describe, expect, it } from "vitest";
import { fondNeuf, fondsServeurAbsolus, sansCleNonServis, type FondsNavigateur } from "./fonds-navigateur";

/** T11-4 : fonds fournis par la plateforme côté client ; la clé personnelle (#887) reste un repli. */
const nav = (extra: Partial<FondsNavigateur> = {}): FondsNavigateur => ({ fonds: [], sansCle: [{ fournisseurId: "maptiler", nom: "MapTiler" }], defaut: null, fournisseurDefaut: "maptiler", ...extra });

describe("fonds de la plateforme dans GeoData", () => {
  it("une adresse de relais devient absolue sans toucher aux jetons ; une adresse externe est gardée", () => {
    const [relais, externe, neutre] = fondsServeurAbsolus([
      { id: "serveur:osm:plan", tuiles: ["/geodata/api/fonds-relais/osm/plan/{z}/{x}/{y}"] },
      { id: "serveur:maptiler:satellite", tuiles: ["https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=k"] },
      { id: "neutre", tuiles: null },
    ], "https://fadi.example");
    expect(relais!.tuiles).toEqual(["https://fadi.example/geodata/api/fonds-relais/osm/plan/{z}/{x}/{y}"]);
    expect(externe!.tuiles).toEqual(["https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=k"]);
    expect(neutre!.tuiles).toBeNull();
    expect(fondsServeurAbsolus([{ tuiles: ["//autre.example/{z}/{x}/{y}"] }], "https://fadi.example")[0]!.tuiles).toEqual(["//autre.example/{z}/{x}/{y}"]);
  });

  it("MapTiler servi par Fadi : plus de « clé absente », et il devient le fond d'une nouvelle carte", () => {
    const servis = [{ id: "serveur:maptiler:satellite" }];
    expect(sansCleNonServis(nav(), servis)).toEqual([]);
    expect(sansCleNonServis(nav(), [])).toEqual([{ fournisseurId: "maptiler", nom: "MapTiler" }]);
    expect(fondNeuf(nav(), servis)).toBe("serveur:maptiler:satellite");
    expect(fondNeuf(nav({ defaut: "navigateur:maptiler:satellite" }), [])).toBe("navigateur:maptiler:satellite");
  });
});
