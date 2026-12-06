import { describe, expect, it } from "vitest";
import { facadesEchelleCommune, archiverFacadesCommunes } from "./facades-communes.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { lireZip } from "./zip.js";
import { v3 } from "./vecteur.js";

function boite() {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = Object.values(sol.racine.faces)[0]!;
  return pousserTirer(sol, f.id, f.normale.z > 0 ? 2 : -2).modele;
}
describe("F10.5 : façades à une échelle commune", () => {
  it("imprime les quatre vues dans le même cadre, avec la même largeur papier par mètre", () => {
    const m = boite(), r = facadesEchelleCommune(m, 100);
    if (!r.ok) throw new Error(r.erreur);
    expect(r.facades).toMatchObject({ repere: "axes-du-dessin", largeurMm: 60, hauteurMm: 40 });
    expect(r.facades.vues).toHaveLength(4);
    expect(r.facades.vues.every((v) => v.svg.includes('width="60mm" height="40mm"') && v.svg.includes('<line'))).toBe(true);
    expect(r.facades.vues.map((v) => v.fichier)).toEqual(["axe-+Y.svg", "axe-+X.svg", "axe--Y.svg", "axe--X.svg"]);
    expect(archiverFacadesCommunes(r.facades, new Date("2026-12-06T01:00:00Z"))).toBeInstanceOf(Uint8Array);
    expect(lireZip(archiverFacadesCommunes(r.facades, new Date("2026-12-06T01:00:00Z")))).toBeTruthy();
  });
  it("utilise le nord déclaré, et ne modifie ni la scène ni le modèle", () => {
    const m = modifierAnnotations(boite(), (a) => {
      a.reglages = { ...a.reglages!, emplacement: { latitude: 33.5, longitude: -7.6, nord: 90 } };
    }).modele;
    const avant = JSON.stringify(m);
    const r = facadesEchelleCommune(m, 50);
    if (!r.ok) throw new Error(r.erreur);
    expect(r.facades.repere).toBe("nord-declare");
    expect(r.facades.vues.map((x) => x.fichier)).toEqual(["nord.svg", "est.svg", "sud.svg", "ouest.svg"]);
    expect(r.facades.vues[0]?.axeVue.x).toBeCloseTo(-1);
    expect(r.facades.vues[0]?.axeVue.y).toBeCloseTo(0);
    expect(JSON.stringify(m)).toBe(avant);
  });
  it("emballe une passe PNG par nom et référence, et refuse un doublon avant émission", () => {
    const r = facadesEchelleCommune(boite(), 100);
    if (!r.ok) throw new Error(r.erreur);
    const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...new Array<number>(20).fill(0)]);
    const passe = { facade: "nord" as const, passe: "traces-visibles", png };
    const date = new Date("2026-12-06T01:00:00Z");
    expect(lireZip(archiverFacadesCommunes(r.facades, date, [passe]))).toBeTruthy();
    expect(() => archiverFacadesCommunes(r.facades, date, [passe, passe])).toThrow("double");
    expect(() => archiverFacadesCommunes(r.facades, date, [{ ...passe, passe: "../interdit" }])).toThrow("invalide");
  });
  it("refuse un dessin vide et une échelle invalide", () => {
    expect(facadesEchelleCommune(modeleVide(), 100)).toEqual({ ok: false, erreur: "vide" });
    expect(facadesEchelleCommune(boite(), 0)).toEqual({ ok: false, erreur: "echelle" });
  });
});
