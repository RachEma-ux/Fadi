import { describe, expect, it } from "vitest";
import { LIGNES_PAR_TRANCHE, PREMIERES_LIGNES, limiteSuivante, requisesHorsLimite } from "./affichage-progressif";

describe("B21 · affichage peu à peu d'un gros arbre", () => {
  it("avance par tranche sans dépasser le total", () => {
    expect(limiteSuivante(PREMIERES_LIGNES, 10_000)).toBe(PREMIERES_LIGNES + LIGNES_PAR_TRANCHE);
    expect(limiteSuivante(9_900, 10_000)).toBe(10_000);
    expect(limiteSuivante(10_000, 10_000)).toBe(10_000);
    expect(limiteSuivante(0, 5, 0)).toBe(1);
  });

  it("une ligne requise loin dans l'arbre est rendue seule, à sa place, après le nombre de lignes à venir", () => {
    expect(requisesHorsLimite(200, 4_000, [3_999])).toEqual([{ index: 3_999, ecart: 3_799 }]);
    expect(requisesHorsLimite(200, 4_000, [1_234, 17, 1_235, 1_234])).toEqual([{ index: 1_234, ecart: 1_034 }, { index: 1_235, ecart: 0 }]);
  });

  it("une ligne requise déjà dans la limite, absente ou hors de l'arbre n'ajoute rien", () => {
    expect(requisesHorsLimite(200, 4_000, [])).toEqual([]);
    expect(requisesHorsLimite(200, 4_000, [17, -1, 4_000])).toEqual([]);
    expect(requisesHorsLimite(200, 50, [49])).toEqual([]);
  });

  it("un arbre court est rendu d'un coup", () => {
    expect(Math.min(120, PREMIERES_LIGNES)).toBe(120);
    expect(requisesHorsLimite(PREMIERES_LIGNES, 120, [119])).toEqual([]);
  });
});
