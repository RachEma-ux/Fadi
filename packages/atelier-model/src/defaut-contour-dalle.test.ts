/** Défaut du contour d'une dalle : lequel, et si un sommet répété se retire sans rien changer à la forme (PL2-013). */
import { describe, expect, it } from "vitest";
import { aire } from "./geometrie.js";
import { defautContourDalle, sansSommetRepete } from "./quantites.js";
import { pt } from "./unites.js";

const carre = [pt(0, 0), pt(4, 0), pt(4, 4), pt(0, 4)];

describe("défaut du contour d'une dalle", () => {
  it("un contour lisible n'a pas de défaut et ne change pas", () => {
    expect(defautContourDalle(carre)).toBeNull();
    expect(sansSommetRepete(carre)).toEqual(carre);
  });
  it("un sommet répété au milieu ou à la fermeture se retire, à surface égale", () => {
    for (const c of [[pt(0, 0), pt(4, 0), pt(4, 0), pt(4, 0), pt(4, 4), pt(0, 4)], [...carre, pt(0, 0)]]) {
      expect(defautContourDalle(c)).toBe("sommet-repete");
      const net = sansSommetRepete(c);
      expect(net).toHaveLength(4);
      expect(defautContourDalle(net)).toBeNull();
      expect(aire(net)).toBe(aire(c));
    }
  });
  it("deux sommets voisins sans être identiques ne se retirent pas : la forme changerait", () => {
    const c = [pt(0, 0), pt(4, 0), pt(4, 0.0005), pt(4, 4), pt(0, 4)];
    expect(defautContourDalle(c)).toBe("sommets-confondus");
    expect(sansSommetRepete(c)).toEqual(c);
  });
  it("un contour qui se croise, même avec un sommet répété, reste nommé croisement ; sans surface, sans-surface", () => {
    const huit = [pt(0, 0), pt(4, 4), pt(4, 0), pt(0, 3)];
    expect(defautContourDalle(huit)).toBe("croisement");
    expect(defautContourDalle([huit[0]!, ...huit])).toBe("croisement");
    expect(defautContourDalle([pt(0, 0), pt(4, 0), pt(4, 0)])).toBe("sans-surface");
  });
});
