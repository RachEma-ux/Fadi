import { creerGroupeDepuisFaces, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { constater } from "./contenus-montres-controle.js";

const p = (x: number, y: number) => v3(x, y, 0.2 * x + 0.1 * x * y);
const sol = [0, 1, 2].flatMap((x) => [0, 1, 2].flatMap((y) => [[[p(x, y), p(x + 1, y), p(x + 1, y + 1)]], [[p(x, y), p(x + 1, y + 1), p(x, y + 1)]]]));

describe("contrôle des Planches montrées", () => {
  it("signale une forme de relief, laisse un dessin ordinaire, dit ce qui est déjà refusé ou illisible", () => {
    const relief = JSON.stringify(creerGroupeDepuisFaces(modeleVide(), sol, { nom: "Forme" }).modele);
    expect(constater(relief, "Maison")).toBe("a-relire");
    expect(constater(JSON.stringify(modeleVide()), "Maison")).toBe("sans-relief");
    expect(constater(relief, "Relevé EPSG:26191")).toBe("deja-refusee");
    expect(constater("{", "Maison")).toBe("illisible");
  });
});
