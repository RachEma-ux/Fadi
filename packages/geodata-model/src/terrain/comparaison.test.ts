import { describe, expect, it } from "vitest";
import type { ReferenceVerticale } from "./catalogue.js";
import { bilanEcarts, bilanHauteurs, couleurEcart, couleurHauteur, grilleComparaison, hauteurAuDessusDuSol, refusComparaison, zoomMinimalHauteur } from "./comparaison.js";

const ref = (code: string | null, libelle = "Référence d'essai"): ReferenceVerticale => ({ statut: "declaree", code, libelle, origine: "fichier", source: "essai" });

describe("comparaison d'un MNT et d'un MNS (GEO-245)", () => {
  it("références verticales : même code admis, sinon refus motivé, jamais une conversion", () => {
    expect(refusComparaison(ref("EPSG:3855"), ref("EPSG:3855", "autre libellé"))).toBeNull();
    expect(refusComparaison(ref(null, "NGM"), ref(null, "NGM "))).toBeNull();
    expect(refusComparaison(ref("EPSG:3855"), ref("EPSG:5773"))).toBe("references-differentes");
    expect(refusComparaison(ref("EPSG:3855"), ref(null))).toBe("references-differentes");
    expect(refusComparaison(ref("EPSG:3855"), { statut: "non-declaree", indice: "EGM2008" })).toBe("reference-non-declaree");
  });
  it("une altitude absente rend la hauteur non évaluée, jamais zéro", () => {
    expect(hauteurAuDessusDuSol(null, 12)).toBeNull();
    expect(hauteurAuDessusDuSol(12, null)).toBeNull();
    expect(hauteurAuDessusDuSol(0, 0)).toBe(0);
    expect(hauteurAuDessusDuSol(35.5, 47.5)).toBe(12);
  });
  it("bilan : un MNS sous le MNT est gardé et compté", () => {
    expect(bilanHauteurs([null, 0, 3, -1, 12])).toEqual({ cellules: 5, comparees: 4, sousLeSol: 1, max: 12 });
    expect(bilanHauteurs([null, -2])).toEqual({ cellules: 2, comparees: 1, sousLeSol: 1, max: null });
  });
  it("couleurs : bornes comprises, sous le sol à part, non évaluée transparente", () => {
    expect(couleurHauteur(null)[3]).toBe(0);
    expect(couleurHauteur(-0.1)).toEqual([0x2a, 0x66, 0xad, 255]);
    expect(couleurHauteur(3)).not.toEqual(couleurHauteur(2.99));
    expect(couleurHauteur(40)).toEqual(couleurHauteur(12));
  });
  it("écart de deux jeux du même produit : signe gardé, absent non évalué, moyenne des seules cellules comparées", () => {
    expect(bilanEcarts([null, -2, 0, 5])).toEqual({ cellules: 4, comparees: 3, moyenne: 1, min: -2, max: 5 });
    expect(bilanEcarts([null])).toEqual({ cellules: 1, comparees: 0, moyenne: null, min: null, max: null });
    expect(couleurEcart(null)[3]).toBe(0);
    expect(couleurEcart(-0.99)).toEqual(couleurEcart(0.99));
    expect(couleurEcart(1)).toEqual(couleurEcart(4.99));
    expect(couleurEcart(-1)).toEqual(couleurEcart(-4.99));
    expect(new Set([-9, -2, 0, 2, 9].map((e) => couleurEcart(e).join())).size).toBe(5);
  });
  it("grille au pas le plus grossier ; zone trop grande refusée, jamais dégradée", () => {
    expect(grilleComparaison(100, 50, 1, 0.5)).toEqual({ pas: 1, colonnes: 100, lignes: 50 });
    expect(grilleComparaison(501, 501, 1, 1)).toBeNull();
    expect(grilleComparaison(9000, 9000, 30, 0.5)).toBeNull();
  });
  it("zoom minimal : un pixel couvre au plus quatre cellules du jeu le plus fin", () => {
    const z = zoomMinimalHauteur(0, 1, 0.5);
    expect(156543.03392804097 / 2 ** z).toBeLessThanOrEqual(2);
    expect(156543.03392804097 / 2 ** (z - 1)).toBeGreaterThan(2);
  });
});
