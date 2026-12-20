import { describe, expect, it } from "vitest";
import { distanceM, pointGeographique } from "@parcours/geodata-model";
import { tamponAuPoint, versPointCarte, type ConversionDeCarte } from "./selection-mesures";

const origine = pointGeographique(-9, 31)!;
const cadastral = { repere: "cadastral", reference: "crs-temoin", x: 1234, y: 5678 } as const;
const local = { ...cadastral, repere: "local" } as const;
const qualifiee: ConversionDeCarte = { repere: "cadastral", reference: cadastral.reference, qualifiee: true, projeter: () => origine };

describe("G07 — repères et tampon ponctuel", () => {
  it("est explicite sur le repère et sa transformation ; aucun axe n’est supposé", () => {
    expect(versPointCarte(origine)).toEqual(origine);
    expect(versPointCarte(cadastral)).toBeNull();
    expect(versPointCarte(local, qualifiee)).toBeNull();
    expect(versPointCarte({ ...cadastral, reference: "absente" }, qualifiee)).toBeNull();
    expect(versPointCarte(cadastral, qualifiee)).toEqual(origine);
  });
  it("mesure un tampon fermé de rayon donné en mètres sans écrire ni altérer le centre", () => {
    const tampon = tamponAuPoint(origine, 250);
    expect(tampon).not.toBeNull();
    const anneau = tampon!.anneau;
    expect(anneau[0]).toEqual(anneau[anneau.length - 1]);
    expect(tampon!.rayonM).toBe(250);
    for (const [lon, lat] of anneau) expect(distanceM(origine, pointGeographique(lon, lat)!)).toBeCloseTo(250, 1);
    expect(tampon!.surfaceM2).toBeGreaterThan(190_000);
    expect(tampon!.surfaceM2).toBeLessThan(200_000);
  });
  it("ne fabrique pas de mesure pour rayon inconnu, nul ou contour franchissant l’antéméridien", () => {
    expect(tamponAuPoint(origine, NaN)).toBeNull();
    expect(tamponAuPoint(origine, 0)).toBeNull();
    const bord = pointGeographique(179.999, 0)!;
    expect(tamponAuPoint(bord, 2000)).toBeNull();
  });
});
