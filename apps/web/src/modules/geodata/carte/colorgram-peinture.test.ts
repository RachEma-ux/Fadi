import type { ExpressionSpecification } from "maplibre-gl";
import { describe, expect, it } from "vitest";
import { calqueZoneColorgram, peintureZoneColorgram } from "./colorgram-peinture";

describe("Colorgram T6 — scope de la peinture MapLibre", () => {
  it("conserve le c77b35 natif du témoin et déplace la peinture avec la zone active", () => {
    function couleur(feature: { id?: string }, active: string) {
      const [, condition, oui, non] = peintureZoneColorgram(active, "#FF0000", "#c77b35");
      expect(condition).toEqual(["==", ["get", "id"], active]);
      return feature.id === active ? oui : non;
    }
    expect([couleur({ id: "A" }, "A"), couleur({ id: "B" }, "A"), couleur({}, "A")])
      .toEqual(["#FF0000", "#c77b35", "#c77b35"]);
    expect([couleur({ id: "A" }, "B"), couleur({ id: "B" }, "B")])
      .toEqual(["#c77b35", "#FF0000"]);
  });

  it("la portée ne concerne que les trois propriétés de zone, et accepte un style natif par entité", () => {
    expect(["gd-zones-contour", "gd-zones-remplissage", "gd-zones-points", "gd-fond-neutre", "gd-fond-raster"]
      .map(calqueZoneColorgram)).toEqual([true, true, true, false, false]);
    const native: ExpressionSpecification = ["case", ["has", "nom"], "#c77b35", "#445566"];
    expect(peintureZoneColorgram("A", "#FF0000", native)).toEqual(["case", ["==", ["get", "id"], "A"], "#FF0000", native]);
  });
});
