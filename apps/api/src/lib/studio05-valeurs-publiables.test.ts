import { describe, expect, it } from "vitest";
import { motifValeursNonPubliables } from "./studio05-valeurs-publiables.js";

const ligne = { zone_id: "z1", version_id: "gdver_1", empreinte: "a".repeat(64) };
const retenus = { sources: [{ id: "gdver_1", revision: "a".repeat(64) }], zoneEtude: "z1" };

describe("valeurs d'une mesure à la publication (ASP-L16-7)", () => {
  it("laisse sortir une mesure dont la couche et la zone sont retenues et l'export permis", () => {
    expect(motifValeursNonPubliables(ligne, retenus, true)).toBeNull();
  });
  it("refuse l'export refusé, même quand la source a été retirée de l'étude", () => {
    expect(motifValeursNonPubliables(ligne, retenus, false)).toBe("export_refuse");
    expect(motifValeursNonPubliables(ligne, { ...retenus, sources: [] }, false)).toBe("export_refuse");
  });
  it("refuse une couche que la révision ne retient plus, ou à une autre empreinte", () => {
    expect(motifValeursNonPubliables(ligne, { ...retenus, sources: [] }, true)).toBe("source_non_retenue");
    expect(motifValeursNonPubliables(ligne, { ...retenus, sources: [{ id: "gdver_1", revision: "b".repeat(64) }] }, true)).toBe("source_non_retenue");
  });
  it("refuse une mesure prise sur une autre zone que la zone d'étude publiée", () => {
    expect(motifValeursNonPubliables(ligne, { ...retenus, zoneEtude: "z2" }, true)).toBe("zone_etude_remplacee");
    expect(motifValeursNonPubliables(ligne, { ...retenus, zoneEtude: null }, true)).toBe("zone_etude_remplacee");
  });
});
