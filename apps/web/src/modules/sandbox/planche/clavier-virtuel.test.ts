import { describe, expect, it } from "vitest";
import { bordClavier } from "./clavier-virtuel";

describe("clavier virtuel du téléphone", () => {
  it("fenêtre visible seule réduite (Chrome pour Android, Safari pour iPhone) : bord dans la page restée haute", () => {
    expect(bordClavier({ reference: 780, hauteur: 430, decalage: 0, echelle: 1 })).toBe(430);
    expect(bordClavier({ reference: 780, hauteur: 430, decalage: 210, echelle: 1 })).toBe(640);
  });
  it("page elle-même réduite : même bord", () => expect(bordClavier({ reference: 780, hauteur: 430, decalage: 0, echelle: 1 })).toBe(430));
  it("barre d'adresse, téléphone couché sans clavier ou page agrandie au pincement : pas un clavier", () => {
    expect(bordClavier({ reference: 780, hauteur: 724, decalage: 0, echelle: 1 })).toBeNull();
    expect(bordClavier({ reference: 360, hauteur: 360, decalage: 0, echelle: 1 })).toBeNull();
    expect(bordClavier({ reference: 780, hauteur: 390, decalage: 100, echelle: 2 })).toBeNull();
  });
});
