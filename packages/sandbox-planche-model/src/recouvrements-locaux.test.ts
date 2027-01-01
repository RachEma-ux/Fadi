import { describe, expect, it } from "vitest";
import { recouvrementsForts, type SolDeLocal } from "./recouvrements-locaux.js";
import { v3 } from "./vecteur.js";

const rect = (x: number, y: number, l: number, h: number) => [v3(x, y, 0), v3(x + l, y, 0), v3(x + l, y + h, 0), v3(x, y + h, 0)];
const sol = (exterieur: SolDeLocal["exterieur"], niveau = "n1", trous: SolDeLocal["trous"] = []): SolDeLocal => ({ niveau, exterieur, trous });

describe("Recouvrement de deux locaux", () => {
  it("n'est signalé qu'au-dessus de la moitié du plus petit", () => {
    const grand = sol(rect(0, 0, 10, 10));
    expect(recouvrementsForts([grand, sol(rect(7.9, 0, 4, 4))])[0]!.aire).toBeCloseTo(8.4, 9);
    expect(recouvrementsForts([grand, sol(rect(8, 0, 4, 4))])).toEqual([]);
    expect(recouvrementsForts([grand, sol(rect(10, 0, 4, 4))])).toEqual([]);
    expect(recouvrementsForts([grand, sol(rect(2, 2, 4, 4), "n2")])).toEqual([]);
  });
  it("ne dépend ni de l'ordre, ni du sens des contours, et tient compte des trous", () => {
    const u = sol([v3(0, 0, 0), v3(6, 0, 0), v3(6, 6, 0), v3(4, 6, 0), v3(4, 2, 0), v3(2, 2, 0), v3(2, 6, 0), v3(0, 6, 0)]);
    const petit = sol(rect(1, 0, 4, 3).reverse());
    // Le creux du U n'est pas commun : 12 − 2.
    for (const paire of [[u, petit], [petit, u]]) expect(recouvrementsForts(paire)[0]!.aire).toBeCloseTo(10, 9);
    const troue = sol(rect(0, 0, 10, 10), "n1", [rect(2, 2, 6, 6).reverse()]);
    expect(recouvrementsForts([troue, sol(rect(3, 3, 4, 4))])).toEqual([]);
    const tourne = sol([v3(5, 0, 0), v3(10, 5, 0), v3(5, 10, 0), v3(0, 5, 0)]);
    expect(recouvrementsForts([sol(rect(0, 0, 10, 10)), tourne])[0]!.aire).toBeCloseTo(50, 9);
  });
});
