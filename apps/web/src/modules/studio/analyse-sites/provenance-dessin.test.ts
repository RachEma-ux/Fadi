import { expect, it } from "vitest";
import { origineApres, provenanceDuDessin, type OrigineDessin } from "./provenance-dessin";

const points = [{ x: "0", y: "0" }, { x: "10", y: "0" }, { x: "10", y: "10" }];
const origine: OrigineDessin = { detail: "Studio 05, contour repris de « Témoin », révision 3", points };
const LIBRE = "Studio 05, dessin dans le repère de la zone d’étude";

it("un contour repris et laissé tel quel dit sa source", () => {
  expect(provenanceDuDessin(origineApres(origine, points), points.map(p => ({ ...p })))).toBe(origine.detail);
});

it("un point glissé, ajouté ou retiré se dit « puis modifié »", () => {
  for (const change of [[{ x: "1", y: "0" }, ...points.slice(1)], [...points, { x: "0", y: "10" }], points.slice(1)])
    expect(provenanceDuDessin(origineApres(origine, change), change)).toBe(`${origine.detail}, puis modifié`);
});

it("tout effacer, puis dessiner : la source n'est plus citée", () => {
  const efface = origineApres(origine, []);
  expect(provenanceDuDessin(origineApres(efface, points), points)).toBe(LIBRE);
});

it("un nom de source très long n'efface pas « puis modifié »", () => {
  const longue = { ...origine, detail: "x".repeat(300) };
  expect(provenanceDuDessin(longue, points)).toHaveLength(200);
  expect(provenanceDuDessin(longue, points.slice(1))).toMatch(/^x{186}, puis modifié$/);
});
