import { describe, expect, it } from "vitest";
import { ajouterRectangle, grouper, masquerEntites, modeleVide } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { v3 } from "./vecteur.js";
import { coteAffichee, creerIndexAffiche, creerOccultation, matiereCache, rangerEtiquettes } from "./visibilite-etiquettes.js";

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

describe("composant coté ou commenté affiché", () => {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const face = Object.keys(sol.racine.faces)[0]!;
  const aretes = Object.keys(sol.racine.aretes);
  const sommet = Object.keys(sol.racine.sommets)[0]!;
  const index = (m: typeof sol) => creerIndexAffiche(m, geometrieVisible(m, { avecCheminsOccurrences: true }));

  it("racine : face et sommets affichés, puis masqués", () => {
    expect([index(sol).entite(undefined, face), index(sol).sommet(undefined, sommet)]).toEqual([true, true]);
    const sansFace = masquerEntites(sol, [face]).modele;
    expect([index(sansFace).entite(undefined, face), index(sansFace).sommet(undefined, sommet)]).toEqual([false, true]);
    expect(index(masquerEntites(sol, [face, ...aretes]).modele).sommet(undefined, sommet)).toBe(false);
  });

  it("dans un objet : l'objet masqué cache ce qui est coté dedans", () => {
    const g = grouper(sol, [face, ...aretes]).modele;
    const objet = Object.keys(g.racine.occurrences)[0]!;
    const contenu = g.definitions[g.racine.occurrences[objet]!.definition]!.contenu;
    const [f, s] = [Object.keys(contenu.faces)[0]!, Object.keys(contenu.sommets)[0]!];
    const lire = (m: typeof sol) => [index(m).entite(undefined, objet), index(m).entite([objet], f), index(m).sommet([objet], s)];
    expect(lire(g)).toEqual([true, true, true]);
    expect(lire(masquerEntites(g, [objet]).modele)).toEqual([false, false, false]);
  });

  it("une cote reste tant qu'un de ses sommets est affiché, part quand tous sont masqués", () => {
    const deux = ajouterRectangle(sol, v3(10, 0, 0), v3(14, 0, 0), v3(10, 3, 0)).modele;
    const loin = Object.values(deux.racine.sommets).find((s) => s.position.x > 9)!.id;
    const premier = index(masquerEntites(deux, [face, ...aretes]).modele);
    expect([premier.sommet(undefined, sommet), premier.sommet(undefined, loin)]).toEqual([false, true]);
    expect(coteAffichee(premier, undefined, [sommet, loin])).toBe(true);
    expect(coteAffichee(premier, undefined, [sommet])).toBe(false);
    expect(coteAffichee(premier, undefined, [])).toBe(true);
  });

  it("entité ou sommet disparu : l'annotation orpheline reste affichée", () => {
    expect([index(sol).entite(undefined, "f999"), index(sol).sommet(undefined, "v999"), index(sol).sommet(["o999"], "v1")]).toEqual([true, true, true]);
  });
});
