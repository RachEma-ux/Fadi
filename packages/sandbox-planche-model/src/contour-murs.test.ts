/** F2-021 : contour entre murs séparés, partie sans union réelle (voir dalle-murs.test.ts côté web pour le moteur). */
import { describe, expect, it } from "vitest";
import { airePlan, anneauContient, contourEntreMurs, videsEntreMurs } from "./contour-murs.js";
import { modeleVide } from "./geometrie-libre.js";
import { poserMurs } from "./murs.js";
import type { PointPlan, PolygonePlan } from "./outils/machine.js";
import { type Vec3, v3 } from "./vecteur.js";

const carre = (x: number, y: number, c: number): PointPlan[] => [[x, y], [x + c, y], [x + c, y + c], [x, y + c]];
const murs = (...traces: Vec3[][]) => {
  const r = poserMurs(modeleVide(), traces, { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!r.ok) throw new Error(r.erreur);
  return r.modele;
};
const jamais = { union: (): PolygonePlan[] => { throw new Error("union non attendue"); } };

describe("vides entre murs", () => {
  it("un îlot va dans le plus petit vide qui le contient", () => {
    const vides = videsEntreMurs([
      { exterieur: carre(0, 0, 10), trous: [carre(1, 1, 8)] },
      { exterieur: carre(2, 2, 5), trous: [carre(3, 3, 3)] },
      { exterieur: carre(4, 4, 1), trous: [] },
    ]);
    expect(vides.map((v) => v.trous.length)).toEqual([1, 1]);
    expect(airePlan(vides[1]!)).toBeCloseTo(8, 9);
    expect(anneauContient(vides[1]!.exterieur, [3.5, 3.5])).toBe(true);
  });
});

describe("contour entre murs séparés : refus sans calcul", () => {
  it("aucun mur, ou un seul mur fermé : rien à chercher, l'union n'est pas appelée", () => {
    expect(contourEntreMurs(modeleVide(), v3(1, 1, 0), jamais)).toEqual({ ok: false, motif: "aucun" });
    const ferme = murs([v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(0, 0, 0)]);
    expect(contourEntreMurs(ferme, v3(20, 20, 0), jamais)).toEqual({ ok: false, motif: "aucun" });
  });
  it("moteur absent ; étage actif sans mur", () => {
    const m = murs([v3(0, 0, 0), v3(5, 0, 0)]);
    expect(contourEntreMurs(m, v3(1, 1, 0), undefined)).toEqual({ ok: false, motif: "moteur" });
    expect(contourEntreMurs(m, v3(1, 1, 0), jamais, "autre-etage")).toEqual({ ok: false, motif: "aucun" });
  });
  it("trop de points d'axe : refus avant tout calcul", () => {
    const m = murs([v3(0, 0, 0), v3(5, 0, 0)]);
    const w = Object.values(m.annotations!.murs!)[0]!;
    const long = { ...m, annotations: { ...m.annotations!, murs: { [w.id]: { ...w, axe: Array.from({ length: 5000 }, (_, i) => v3(i, 0, 0)) } } } };
    expect(contourEntreMurs(long, v3(1, 1, 0), jamais)).toEqual({ ok: false, motif: "limite" });
  });
});
