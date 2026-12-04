import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { v3 } from "./vecteur.js";
import { type LoiImage, controlerLoi, creerTirage, graineDerivee, interpoler, normaliserGraine, valeurLoi, varierAuHasard, varierParLoi } from "./variation.js";

describe("F18, lot 0 : tirage à graine reproductible", () => {
  it("même graine, même suite ; graine différente, suite différente ; valeurs connues (aucune dépendance à l'appareil)", () => {
    const a = creerTirage(42);
    const b = creerTirage(42);
    const sa = Array.from({ length: 5 }, () => a.suivant());
    expect(Array.from({ length: 5 }, () => b.suivant())).toEqual(sa);
    expect(Array.from({ length: 5 }, () => creerTirage(43).suivant())).not.toEqual(sa);
    // Valeurs de référence de mulberry32 : figées pour que tous les appareils tirent la même chose.
    const r = creerTirage(1);
    expect([r.suivant(), r.suivant(), r.suivant()].map((x) => Math.round(x * 1e9))).toEqual([627073941, 2735721, 527447040]);
    for (const x of sa) expect(x >= 0 && x < 1).toBe(true);
  });

  it("une graine texte est hachée ; l'état reprend la suite ; graines dérivées indépendantes", () => {
    expect(normaliserGraine("chêne")).toBe(normaliserGraine("chêne"));
    expect(normaliserGraine("chêne")).not.toBe(normaliserGraine("hêtre"));
    expect(normaliserGraine(-1)).toBe(4294967295);
    expect(() => normaliserGraine(Number.NaN)).toThrow(RangeError);
    const t = creerTirage("façade");
    t.suivant();
    const suite = creerTirage(t.etat);
    expect(suite.suivant()).toBe(t.suivant());
    expect(graineDerivee(7, 0)).not.toBe(graineDerivee(7, 1));
    expect(graineDerivee(7, 3)).toBe(graineDerivee(7, 3));
  });

  it("entier, choisir, mélanger, pondérer restent dans leurs bornes et refusent les entrées absurdes", () => {
    const t = creerTirage(5);
    const vus = new Set<number>();
    for (let k = 0; k < 400; k++) vus.add(t.entier(1, 6));
    expect([...vus].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(["a", "b", "c"]).toContain(t.choisir(["a", "b", "c"]));
    const m = t.melanger([1, 2, 3, 4, 5]);
    expect([...m].sort()).toEqual([1, 2, 3, 4, 5]);
    for (let k = 0; k < 50; k++) expect(t.ponderer([{ valeur: "jamais", poids: 0 }, { valeur: "toujours", poids: 2 }])).toBe("toujours");
    expect(() => t.entier(3, 1)).toThrow(RangeError);
    expect(() => t.choisir([])).toThrow(RangeError);
    expect(() => t.ponderer([{ valeur: 1, poids: 0 }])).toThrow(RangeError);
    expect(() => t.ponderer([{ valeur: 1, poids: -1 }])).toThrow(RangeError);
  });

  it("varier au hasard : élément par élément, l'ajout d'éléments ne change pas les premiers", () => {
    const cinq = varierAuHasard(9, 5, 0.5, 1);
    const sept = varierAuHasard(9, 7, 0.5, 1);
    expect(sept.slice(0, 5)).toEqual(cinq);
    for (const x of sept) expect(x >= 0.5 && x < 1).toBe(true);
  });

  it("le socle n'appelle jamais Math.random", () => {
    const source = readFileSync(new URL("./variation.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(source).not.toMatch(/Math\.random/);
  });
});

describe("F18, lot 0 : lois de variation", () => {
  it("attracteur : 1 au point, 0 au rayon et au-delà ; douce et inverse", () => {
    const loi = { genre: "attracteur" as const, point: v3(0, 0, 0), rayon: 2 };
    const p = (x: number) => ({ position: v3(x, 0, 0), i: 0, n: 1 });
    expect(valeurLoi(loi, p(0))).toBe(1);
    expect(valeurLoi(loi, p(1))).toBeCloseTo(0.5, 12);
    expect(valeurLoi(loi, p(3))).toBe(0);
    expect(valeurLoi({ ...loi, courbe: "douce" }, p(1))).toBeCloseTo(0.5, 12);
    expect(valeurLoi({ ...loi, courbe: "douce" }, p(0.5))).toBeCloseTo(0.84375, 12);
    expect(valeurLoi({ ...loi, inverse: true }, p(0))).toBe(0);
    expect(controlerLoi({ ...loi, rayon: 0 })).toMatch(/rayon/);
    expect(() => valeurLoi({ ...loi, rayon: -1 }, p(0))).toThrow(RangeError);
  });

  it("formule : l'interpréteur des dynamiques lit x, y, z, i, n ; résultat ramené à [0, 1] ; aucun code exécuté", () => {
    const loi = { genre: "formule" as const, formule: "=i / (n - 1)" };
    expect(varierParLoi(loi, [v3(0, 0, 0), v3(1, 0, 0), v3(2, 0, 0)], 10, 20)).toEqual([10, 15, 20]);
    expect(valeurLoi({ genre: "formule", formule: "SIN(x * 90)" }, { position: v3(1, 0, 0), i: 0, n: 1 })).toBeCloseTo(1, 12);
    expect(valeurLoi({ genre: "formule", formule: "z * 10" }, { position: v3(0, 0, 3), i: 0, n: 1 })).toBe(1);
    expect(() => valeurLoi({ genre: "formule", formule: "inconnu + 1" }, { position: v3(0, 0, 0), i: 0, n: 1 })).toThrow(/inconnu/);
    expect(() => valeurLoi({ genre: "formule", formule: '"texte"' }, { position: v3(0, 0, 0), i: 0, n: 1 })).toThrow(/nombre attendu/);
    expect(controlerLoi({ genre: "formule", formule: "  " })).toMatch(/vide/);
  });

  it("image : noir 0, blanc 1, lecture bilinéaire, ligne du haut en y maximal ; hors de l'image : dehors", () => {
    // 2 × 2 : en haut noir puis blanc, en bas blanc puis blanc ; posée de (0, 0) à (2, 2) m.
    const loi: LoiImage = { genre: "image", largeur: 2, hauteur: 2, gris: [0, 255, 255, 255], coin: v3(0, 0, 0), taille: [2, 2] };
    const p = (x: number, y: number) => ({ position: v3(x, y, 0), i: 0, n: 1 });
    expect(valeurLoi(loi, p(0.5, 1.5))).toBe(0);
    expect(valeurLoi(loi, p(1.5, 1.5))).toBe(1);
    expect(valeurLoi(loi, p(0.5, 0.5))).toBe(1);
    expect(valeurLoi(loi, p(1, 1))).toBeCloseTo(0.75, 12);
    expect(valeurLoi(loi, p(5, 5))).toBe(0);
    expect(valeurLoi({ ...loi, dehors: 1 }, p(-1, 0))).toBe(1);
    expect(controlerLoi({ ...loi, gris: [0, 0, 0] })).toMatch(/largeur × la hauteur/);
    expect(controlerLoi({ ...loi, gris: [0, 0, 0, 300] })).toMatch(/0 à 255/);
    expect(controlerLoi({ ...loi, taille: [0, 2] })).toMatch(/mètres/);
  });

  it("interpoler borne t à [0, 1]", () => {
    expect(interpoler(2, 4, 0.5)).toBe(3);
    expect(interpoler(2, 4, -1)).toBe(2);
    expect(interpoler(2, 4, 9)).toBe(4);
  });
});
