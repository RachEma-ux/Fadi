import { expect, it } from "vitest";
import type { Executeur } from "./acces.js";
import { grilleLue, GRILLES_GARDEES } from "./grilles-lues.js";
import { compresser } from "./raster.js";

const ligne = { largeur: 2, hauteur: 1, ouest: 0, sud: 0, est: 2, nord: 1, nodata: -1, description: {}, valeurs: compresser(Float32Array.of(3, -1)) };

it("mémoire bornée : la grille la moins récemment demandée part la première", async () => {
  const lues: string[] = [];
  const ex = { query: async (_: string, [id]: [string]) => { lues.push(id); return { rows: [ligne] }; } } as unknown as Executeur;
  for (let i = 0; i < GRILLES_GARDEES; i++) await grilleLue(ex, `g${i}`);
  await grilleLue(ex, "g0");
  await grilleLue(ex, "de-plus");
  lues.length = 0;
  expect([...(await grilleLue(ex, "g0"))!.grille.valeurs]).toEqual([3, -1]);
  expect(lues).toEqual([]);
  await grilleLue(ex, "g1");
  expect(lues).toEqual(["g1"]);
});

it("un échec, une grille absente ou corrompue ne sont jamais gardés", async () => {
  const reponses: (() => { rows: unknown[] })[] = [
    () => { throw new Error("base coupée"); }, () => ({ rows: [] }), () => ({ rows: [{ ...ligne, largeur: 5 }] }), () => ({ rows: [ligne] })];
  const ex = { query: async () => reponses.shift()!() } as unknown as Executeur;
  await expect(grilleLue(ex, "echec")).rejects.toThrow("base coupée");
  expect(await grilleLue(ex, "echec")).toBeNull();
  await expect(grilleLue(ex, "echec")).rejects.toThrow("corrompue");
  expect((await grilleLue(ex, "echec"))?.grille.largeur).toBe(2);
});
