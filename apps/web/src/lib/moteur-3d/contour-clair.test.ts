import { describe, expect, it } from "vitest";
import { bordsDesObjets, seConfondAvecLeFond } from "./contour-clair";

const FOND = "rgb(247, 249, 247)";
const carre = (x: number) => ({ positions: [x, 0, 0, x + 1, 0, 0, x + 1, 1, 0, x, 1, 0], indices: [0, 1, 2, 0, 2, 3] });

describe("contour des calques clairs en axonométrie", () => {
  it("retient le blanc et les teintes presque effacées, jamais une couleur franche", () => {
    expect(seConfondAvecLeFond("#ffffff", 1, FOND)).toBe(true);
    expect(seConfondAvecLeFond("#1a6b70", 0.05, FOND)).toBe(true);
    for (const c of ["#1a6b70", "#c8a45a", "#8fb8a8", "#000000"]) expect(seConfondAvecLeFond(c, 1, FOND)).toBe(false);
  });
  it("suit le bord de chaque objet, sans diagonale de triangulation", () => {
    // Deux carrés voisins : quatre côtés chacun, deux points par côté.
    expect(bordsDesObjets([carre(0), carre(1)]).getAttribute("position").count).toBe(16);
  });
});
