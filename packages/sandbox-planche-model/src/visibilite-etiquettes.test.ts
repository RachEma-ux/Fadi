import { describe, expect, it } from "vitest";
import { creerOccultation, matiereCache, rangerEtiquettes } from "./visibilite-etiquettes.js";

/** Rectangle horizontal à l'altitude z, en deux triangles. */
const plaque = (x0: number, y0: number, x1: number, y1: number, z: number): number[] => [x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z];
/** Mur vertical dans le plan x = c. */
const mur = (c: number, y0: number, y1: number, z0: number, z1: number): number[] => [c, y0, z0, c, y1, z0, c, y1, z1, c, y0, z0, c, y1, z1, c, y0, z1];
const p = (x: number, y: number, z: number) => ({ x, y, z });

describe("occultation des étiquettes", () => {
  it("rien de dessiné : rien ne cache", () => {
    expect(creerOccultation([]).masque(p(0, 0, 10), p(0, 0, 0))).toBe(false);
  });

  it("toiture fermée : le sol est caché ; toiture retirée : il se voit", () => {
    const sol = plaque(0, 0, 4, 4, 0);
    expect(creerOccultation([sol, plaque(-1, -1, 5, 5, 3)]).masque(p(10, -10, 20), p(2, 2, 0.01))).toBe(true);
    expect(creerOccultation([sol]).masque(p(10, -10, 20), p(2, 2, 0.01))).toBe(false);
  });

  it("rayon exactement sur la diagonale commune de deux triangles : la face cache", () => {
    expect(creerOccultation([plaque(0, 0, 4, 4, 3)]).masque(p(2, 2, 10), p(2, 2, 0))).toBe(true);
  });

  it("vu de dessous, le sol cache sa propre étiquette ; vu de dessus, non", () => {
    const o = creerOccultation([plaque(0, 0, 4, 4, 0)]);
    expect(o.masque(p(2, 1, -5), p(2, 2, 0.01))).toBe(true);
    expect(o.masque(p(2, 1, 5), p(2, 2, 0.01))).toBe(false);
  });

  it("un mur entre la caméra et le point cache ; derrière le point, non", () => {
    expect(creerOccultation([mur(5, -5, 5, 0, 3)]).masque(p(10, 0, 1), p(0, 0, 1))).toBe(true);
    expect(creerOccultation([mur(-5, -5, 5, 0, 3)]).masque(p(10, 0, 1), p(0, 0, 1))).toBe(false);
  });

  it("une rencontre refusée par la garde (partie coupée, revêtement) ne cache pas", () => {
    const o = creerOccultation([plaque(0, 0, 4, 4, 3)]);
    expect(o.masque(p(2, 1, 10), p(2, 2, 0), (q) => q.z < 1.1)).toBe(false);
    expect(creerOccultation([plaque(0, 0, 4, 4, 3), plaque(0, 0, 4, 4, 1)]).masque(p(2, 1, 10), p(2, 2, 0), (q) => q.z < 1.1)).toBe(true);
  });

  it("l'arbre de boîtes répond comme le parcours de tous les triangles", () => {
    let g = 7;
    const h = (n: number) => ((g = (g * 48271) % 2147483647) / 2147483647) * n;
    const triangles = Array.from({ length: 400 }, () => {
      const [x, y, z] = [h(20), h(20), h(20)];
      return [x, y, z, x + h(3), y + h(3), z, x, y + h(3), z + h(3)];
    });
    const arbre = creerOccultation(triangles);
    const seuls = triangles.map((t) => creerOccultation([t]));
    let caches = 0;
    for (let i = 0; i < 300; i++) {
      const a = p(h(20), h(20), 30);
      const b = p(h(20), h(20), h(20));
      const attendu = seuls.some((o) => o.masque(a, b));
      if (attendu) caches++;
      expect(arbre.masque(a, b)).toBe(attendu);
    }
    expect(caches).toBeGreaterThan(20);
    expect(caches).toBeLessThan(280);
  });

  it("matières : une tôle perforée à 55 % cache, un vitrage à 30 % non", () => {
    expect([matiereCache(1), matiereCache(0.55), matiereCache(0.3)]).toEqual([true, true, false]);
  });
});

describe("étiquettes qui se chevauchent", () => {
  const e = (x: number, y: number, priorite: number) => ({ x, y, priorite, entier: { l: 100, h: 30 }, court: { l: 30, h: 16 } });

  it("sans chevauchement : toutes entières", () => {
    expect(rangerEtiquettes([e(0, 0, 1), e(200, 0, 2)])).toEqual(["entier", "entier"]);
  });

  it("le plus grand local garde son texte, le voisin passe au numéro, le troisième s'efface", () => {
    expect(rangerEtiquettes([e(70, 0, 5), e(0, 0, 50), e(10, 0, 1)])).toEqual(["court", "entier", "aucune"]);
  });

  it("à égalité, l'ordre de la liste décide", () => {
    expect(rangerEtiquettes([e(0, 0, 3), e(5, 0, 3)])).toEqual(["entier", "aucune"]);
  });
});
