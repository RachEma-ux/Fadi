import { describe, expect, it } from "vitest";
import { ecrireLocal, locauxSuperposes, segmentsDe } from "./locaux-ui";

const rectangle = (x: number, y: number, l: number, h: number) => [{ x, y }, { x: x + l, y }, { x: x + l, y: y + h }, { x, y: y + h }];
const piece = (l: number, h: number, obstacles: { x: number; y: number }[][] = []) => ({ contour: segmentsDe([rectangle(0, 0, l, h)]), obstacles: segmentsDe(obstacles), centre: { x: l / 2, y: h / 2 } });

describe("nom d'un local dans le plan", () => {
  const l = { numero: "RDC-R03", nom: "Ateliers / formation", surface: "92,08 m²" };
  it("ce qui ne tient pas dans la pièce se réduit au numéro, puis disparaît, et revient en zoomant", () => {
    expect(ecrireLocal(l, piece(12, 6), 40)?.lignes).toEqual(["RDC-R03 Ateliers / formation", "92,08 m²"]);
    expect(ecrireLocal(l, piece(12, 6), 12)?.lignes).toEqual(["RDC-R03", "Ateliers / formation", "92,08 m²"]);
    expect(ecrireLocal(l, piece(12, 6), 6)?.lignes).toEqual(["RDC-R03", "92,08 m²"]);
    expect(ecrireLocal(l, piece(20, 1.6), 12)?.lignes).toEqual(["RDC-R03"]);
    expect(ecrireLocal(l, piece(12, 6), 1)).toBeNull();
  });
  it("le texte ne touche jamais un mur : il se décale, ou ne s'écrit pas", () => {
    const px = 10, centre = ecrireLocal(l, piece(20, 5, [rectangle(9.9, 0, 0.2, 5)]), px)!.centre;
    expect(Math.abs(centre.x - 10)).toBeGreaterThan(2);
    expect(ecrireLocal(l, piece(8, 5, [rectangle(3.9, 0, 0.2, 5)]), px)).toBeNull();
    // Pièce en biais : aucun coin du texte ne sort du losange.
    const biais = { contour: segmentsDe([[{ x: 0, y: 3 }, { x: 3, y: 0 }, { x: 6, y: 3 }, { x: 3, y: 6 }]]), obstacles: [], centre: { x: 3, y: 3 } };
    expect(ecrireLocal(l, biais, 14)?.lignes).toEqual(["RDC-R03"]);
    expect(ecrireLocal(l, biais, 11)).toBeNull();
  });
  it("une surface absente ne s'invente pas", () => expect(ecrireLocal({ numero: "", nom: "Cave", surface: null }, piece(5, 5), 20)?.lignes).toEqual(["Cave"]));
});

describe("plan de plusieurs étages", () => {
  const local = (id: string, niveauId?: string, layerId = "default") => ({ id, type: "polyline", local: {}, layerId, ...(niveauId ? { niveauId } : {}) });
  const doc = (objects: unknown[], layers: unknown[] = []) => ({ objects, layers }) as never;
  it("les noms se taisent quand des locaux visibles de deux niveaux se superposent, et seulement là", () => {
    expect(locauxSuperposes(doc([local("a", "n1"), local("b", "n2")]))).toBe(true);
    expect(locauxSuperposes(doc([local("a", "n1"), local("b", "n1"), local("c")]))).toBe(false);
    expect(locauxSuperposes(doc([local("a", "n1"), local("b", "n2", "c2")], [{ id: "c2", visible: false }]))).toBe(false);
    expect(locauxSuperposes(doc([]))).toBe(false);
  });
});
