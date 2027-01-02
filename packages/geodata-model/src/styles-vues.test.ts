import { describe, expect, it } from "vitest";
import { lireStyleEnregistre } from "./dessin-couche.js";
import { couleursBandes, limitesEgales, lireBandes, lireLimites } from "./terrain/bandes.js";

describe("style gardé (GEO-050, GEO-051)", () => {
  it("ne garde que l'apparence : ni couche, ni version, ni filtre, ni donnée", () => {
    const style = { schemaVersion: 1, couleur: "#2563eb", opacite: 0.6, dessin: { epaisseur: 2, hachures: "points" } };
    expect(lireStyleEnregistre({ ...style, coucheId: "c", versionId: "v", filtre: { champ: "nom" }, auteur: "x", dessin: { ...style.dessin, note: "x" } })).toEqual(style);
  });
  it("refuse une forme inconnue", () => {
    for (const x of [null, [], {}, { schemaVersion: 2, couleur: "#2563eb", opacite: 1 }, { schemaVersion: 1, couleur: "bleu", opacite: 1 },
      { schemaVersion: 1, couleur: "#2563eb", opacite: 2 }, { schemaVersion: 1, couleur: "#2563eb", opacite: 1, dessin: { epaisseur: -1 } }]) expect(lireStyleEnregistre(x)).toBeNull();
  });
});

describe("limites de bandes (GEO-055)", () => {
  it("lit une liste écrite à la main, décimales à la française comprises", () => {
    expect(lireLimites("200 ; 400,5;600")).toEqual([200, 400.5, 600]);
    expect(lireLimites("-12 ; 0")).toEqual([-12, 0]);
    for (const x of ["", "a", "400 ; 200", "200 ; 200", "1;2;3;4;5;6;7;8;9;10", "20000"]) expect(lireLimites(x)).toBeNull();
  });
  it("répartit en bandes égales, sinon ne propose rien", () => {
    expect(limitesEgales(0, 500, 5)).toEqual([100, 200, 300, 400]);
    expect(limitesEgales(10, 11, 4)).toEqual([10.25, 10.5, 10.75]);
    expect(limitesEgales(10, 10, 4)).toBeNull();
    expect(limitesEgales(0, 100, 1)).toBeNull();
    expect(new Set(couleursBandes(10)).size).toBe(10);
  });
  it("refuse une adresse mal formée", () => {
    for (const x of ["", "100", "100~", "100~aabbcc", "200,100~aabbcc,aabbcc,aabbcc", "100~zzzzzz,aabbcc", ["100~aabbcc,aabbcc"]]) expect(lireBandes(x as string)).toBeNull();
  });
});
