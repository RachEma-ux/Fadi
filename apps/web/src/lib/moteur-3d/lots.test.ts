/** Lots groupés du lecteur 3D (étape 5, A5a) : fusion des tampons, ordre, table triangle → objet, indices 16 / 32 bits. */
import { describe, expect, it } from "vitest";
import { geometrieDuLot, regrouperEnLots, type MaillageGenerique } from "./lots";

const triangle = (objetId: string, couleur: string, dx = 0): MaillageGenerique => ({ objetId, positions: [dx, 0, 0, dx + 1, 0, 0, dx, 1, 0], indices: [0, 1, 2], couleur, opacite: 1 });

describe("regrouperEnLots", () => {
  it("un lot par clé, dans l'ordre de première apparition ; maillages dans l'ordre d'arrivée", () => {
    const lots = regrouperEnLots([triangle("a", "#111"), triangle("b", "#222"), triangle("c", "#111", 2)], (m) => m.couleur);
    expect(lots.map((l) => l.cle)).toEqual(["#111", "#222"]);
    expect(lots[0]!.ids).toEqual(["a", "c"]);
    expect(lots[0]!.debuts).toEqual([0, 1]);
  });

  it("fusionne positions et décale les indices du second maillage", () => {
    const [lot] = regrouperEnLots([triangle("a", "#111"), triangle("c", "#111", 2)], () => "k");
    expect(Array.from(lot!.positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0]);
    expect(Array.from(lot!.indices)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(lot!.indices).toBeInstanceOf(Uint16Array);
  });

  it("passe aux indices 32 bits au-delà de 65 535 sommets", () => {
    const n = 65536;
    const gros: MaillageGenerique = { objetId: "g", positions: new Array(n * 3).fill(0), indices: [0, n - 1, 1], couleur: "#111", opacite: 1 };
    const [lot] = regrouperEnLots([gros], () => "k");
    expect(lot!.indices).toBeInstanceOf(Uint32Array);
  });

  it("géométrie three.js avec boîte englobante", () => {
    const [lot] = regrouperEnLots([triangle("a", "#111")], () => "k");
    const geo = geometrieDuLot(lot!);
    expect(geo.getAttribute("position").count).toBe(3);
    expect(geo.boundingBox!.max.x).toBe(1);
  });
});
