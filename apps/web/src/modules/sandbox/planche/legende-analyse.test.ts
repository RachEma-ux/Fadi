import { describe, expect, it } from "vitest";
import { placeLibre } from "./legende-analyse";

const cadre = { top: 100, bottom: 700 };
const legende = { left: 80, right: 360 };

describe("place de la légende d'analyse", () => {
  it("prend toute la vue sans obstacle, sinon s'arrête au-dessus de la plus haute barre qu'elle croise", () => {
    expect(placeLibre(cadre, legende, [])).toEqual({ bas: 8, hauteur: 584 });
    expect(placeLibre(cadre, legende, [{ top: 660, left: 0, right: 900, height: 40 }, { top: 540, left: 10, right: 800, height: 110 }])).toEqual({ bas: 168, hauteur: 424 });
  });

  it("reconnaît une barre basse même haute de plus de la moitié de la vue", () => {
    expect(placeLibre(cadre, legende, [{ top: 377, left: 90, right: 370, height: 333 }]).bas).toBe(331);
  });

  it("s'arrête sous une barre haute, et garde au moins son en-tête", () => {
    const haute = { top: 110, left: 90, right: 310, height: 140 };
    expect(placeLibre(cadre, legende, [haute])).toEqual({ bas: 8, hauteur: 434 });
    expect(placeLibre(cadre, legende, [haute, { top: 290, left: 90, right: 370, height: 410 }]).hauteur).toBe(64);
  });

  it("ignore une barre masquée ou à côté", () => {
    expect(placeLibre(cadre, legende, [{ top: 500, left: 0, right: 900, height: 0 }, { top: 600, left: 700, right: 800, height: 48 }]).bas).toBe(8);
  });
});
