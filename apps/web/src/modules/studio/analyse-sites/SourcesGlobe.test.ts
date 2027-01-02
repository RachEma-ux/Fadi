import { describe, expect, it } from "vitest";
import { ApiError } from "../../../lib/api";
import { reprendreLectureCatalogue } from "./SourcesGlobe";

describe("Catalogue actif de Studio 05 : une lecture à l'ouverture de l'onglet", () => {
  it("réponse 4xx du serveur : pas de reprise", () => {
    for (const statut of [400, 401, 403, 404]) expect(reprendreLectureCatalogue(0, new ApiError(statut, `http_${statut}`, "refus")), String(statut)).toBe(false);
  });

  it("échec passager (réseau, 5xx, 408, 429) : une seule reprise", () => {
    for (const e of [new TypeError("Serveur injoignable (502)"), new ApiError(500, "http_500", "x"), new ApiError(408, "http_408", "x"), new ApiError(429, "http_429", "x")]) {
      expect(reprendreLectureCatalogue(0, e)).toBe(true);
      expect(reprendreLectureCatalogue(1, e)).toBe(false);
    }
  });

  it("429 qui donne un délai : aucune reprise avant ce délai", () => {
    expect(reprendreLectureCatalogue(0, new ApiError(429, "http_429", "x", null, 30))).toBe(false);
  });
});
