import { expect, it } from "vitest";
import { empreinteDe, etapesEmpreinteDe } from "./empreinte.js";

const parEtapes = (v: unknown) => {
  const e = etapesEmpreinteDe(v);
  let etapes = 0;
  for (;;) {
    const r = e.next();
    if (r.done) return { valeur: r.value, etapes };
    etapes++;
  }
};

it("par étapes, l'empreinte est la même que d'un trait", () => {
  const cas: unknown[] = [null, undefined, 3, -0, Number.NaN, "é\u2028\"", [], {}, [undefined, null, [1, [2, { b: undefined, a: [] }]]],
    { z: 1, a: undefined, m: { "clé": [{ x: 1.5, y: -2e-9 }, "t"] } }, Array.from({ length: 40 }, (_, i) => [i, { i }])];
  for (const v of cas) expect(parEtapes(v).valeur).toBe(empreinteDe(v));
});

it("un grand maillage est traité en étapes courtes", () => {
  const maillage = { objets: { a: { points: Array.from({ length: 50_000 }, (_, i) => [i / 7, i / 3, i]), triangles: Array.from({ length: 90_000 }, (_, i) => i) } } };
  const r = parEtapes(maillage);
  expect(r.valeur).toBe(empreinteDe(maillage));
  expect(r.etapes).toBeGreaterThan(40);
});
