import { describe, expect, it } from "vitest";
import { exportTropGrand, mesurerExport, MOTIFS_ECHEC_EXPORT, motifEchecExport } from "./export.js";

describe("export d'un relief (GWS-409)", () => {
  it("l'emprise est ramenée au relief ; sans recouvrement, rien à exporter", () => {
    const m = mesurerExport([7, 46, 9, 47], [8, 46.5, 8.01, 46.51], 1)!;
    expect(m.emprise).toEqual([8, 46.5, 8.01, 46.51]);
    expect(m.hauteurM).toBeGreaterThan(1100);
    expect(m.hauteurM).toBeLessThan(1120);
    expect(m.largeurM).toBeLessThan(m.hauteurM);
    expect(mesurerExport([0, 0, 1, 1], [8, 46, 9, 47], 1)).toBeNull();
  });
  it("la limite suit le pas du relief", () => {
    const e = [8, 46.5, 8.05, 46.55] as const;
    expect(mesurerExport(e, e, 1)!.limiteKm2).toBe(25);
    expect(exportTropGrand(mesurerExport(e, e, 1)!)).toBe(false);
    expect(exportTropGrand(mesurerExport(e, e, 0.5)!)).toBe(true);
  });
  it("un message technique ne sort jamais", () => {
    expect(motifEchecExport("Command failed: gdal_translate /volume/original")).toBe(MOTIFS_ECHEC_EXPORT.inconnu);
    expect(motifEchecExport("Abandonné après 3 prises interrompues sans issue")).toBe(MOTIFS_ECHEC_EXPORT.interrompu);
    expect(motifEchecExport(MOTIFS_ECHEC_EXPORT["aucune-courbe"])).toBe(MOTIFS_ECHEC_EXPORT["aucune-courbe"]);
    expect(motifEchecExport(null)).toBeNull();
  });
});
