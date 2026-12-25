import { describe, expect, it } from "vitest";
import { modeleVide, type Occurrence } from "@parcours/atelier-model";
import { dimensionsSolide, fmtGrandeur, importSansUnite } from "./solide-exact-lecture";

const boite = (x: number, y: number, z: number) => [0, 0, 0, x, 0, 0, x, y, 0, x, y, z];

describe("lecture d'un solide exact", () => {
  it("donne les dimensions lues, en mètres ou en millimètres", () => {
    expect(dimensionsSolide(boite(3, 2, 1))).toBe("3 × 2 × 1 m");
    expect(dimensionsSolide(boite(0.003, 0.002, 0.001))).toBe("3 × 2 × 1 mm");
    expect(dimensionsSolide([])).toBeNull();
  });
  it("n'écrit jamais 0 pour une grandeur qui n'est pas nulle", () => {
    expect(fmtGrandeur(6e-9)).toBe("0,000000006");
    expect(fmtGrandeur(1.3824)).toBe("1,382");
    expect(fmtGrandeur(0)).toBe("0");
  });
  it("suit l'import sans unité jusqu'aux solides qui en sont tirés", () => {
    const solide = (id: string, operation: object) => ({ id, classe: "solide-exact", params: { operation } }) as unknown as Occurrence<"solide-exact">;
    const ancien = solide("a", { type: "import-step", sources: [], libelle: "" });
    const perce = solide("b", { type: "trou", sources: ["a"], libelle: "" });
    const recent = solide("c", { type: "import-step", sources: [], libelle: "", unite: "mm" });
    const etat = { ...modeleVide(), objets: { a: ancien, b: perce, c: recent } };
    expect([ancien, perce, recent].map((o) => importSansUnite(etat, o))).toEqual([true, true, false]);
  });
});
