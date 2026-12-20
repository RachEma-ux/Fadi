import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE as composition } from "@parcours/geodata-model";
import { bilanCourant, controleCourant, type BilanFabrication } from "./fabrication";

const carte = { id: "test", revision: 1, composition };
const bilan: BilanFabrication = {
  carteId: carte.id, revision: carte.revision, composition, site: { nom: "Test", empreinte: "site" },
  laser: { ok: true, empreinteSite: "site", mode: "laser", echelle: 50, source: { versionId: "v" }, dimensionsMm: [20, 20] },
};

describe("Fabrication en lecture seule", () => {
  it("retire le bilan dès que la carte ou sa composition change", () => {
    expect(bilanCourant(bilan, carte, composition, true)).toBe(bilan);
    expect(bilanCourant(bilan, carte, composition, false)).toBeNull();
    expect(bilanCourant(bilan, { ...carte, revision: 2 }, composition, true)).toBeNull();
    expect(bilanCourant(bilan, { ...carte, id: "autre" }, composition, true)).toBeNull();
    expect(bilanCourant(bilan, carte, { ...composition, camera: { ...composition.camera, zoom: composition.camera.zoom + 1 } }, true)).toBeNull();
  });

  it("ne transfère pas le contrôle à une autre méthode ou à un autre site", () => {
    expect(controleCourant(bilan, "laser")).toEqual(bilan.laser);
    expect(controleCourant(null, "laser")).toEqual({ ok: false, motif: "site" });
    expect(controleCourant(bilan, "impression")).toEqual({ ok: false, motif: "raccord" });
    expect(controleCourant({ ...bilan, impression: bilan.laser! }, "impression").ok).toBe(false);
    expect(controleCourant({ ...bilan, site: { nom: "Test", empreinte: "autre" } }, "laser").ok).toBe(false);
  });
});
