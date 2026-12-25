import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lireGeoTiff, motifAuPoint, valeurAuPoint } from "./raster.js";

describe("valeur au point d'une grille : deux motifs d'absence distincts", () => {
  it("cellule lue, cellule sans donnée dans l'emprise, point hors emprise", async () => {
    const { grille } = await lireGeoTiff(readFileSync(new URL("../../../test-corpus/geodata/synthetique-raster.tif", import.meta.url)));
    expect(valeurAuPoint(grille, -8.79, 30.15)).toBe(225);
    expect(motifAuPoint(grille, -8.79, 30.15)).toBeNull();
    expect(valeurAuPoint(grille, -8.995, 30.295)).toBeNull();
    expect(motifAuPoint(grille, -8.995, 30.295)).toBe("sans-donnee");
    expect(valeurAuPoint(grille, 10, 10)).toBeNull();
    expect(motifAuPoint(grille, 10, 10)).toBe("hors-emprise");
  });
});
