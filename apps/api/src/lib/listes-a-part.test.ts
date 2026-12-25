import { describe, expect, it } from "vitest";
import { ELEMENTS_MESSAGE, emballer, etapesDeballer, LISTE_LONGUE, type ReponseEmballee } from "./listes-a-part.js";
import { parEtapes } from "./rendre-la-main.js";

const longue = (f: (i: number) => unknown, n = LISTE_LONGUE) => Array.from({ length: n }, (_, i) => f(i));
const allerRetour = async (v: unknown) => parEtapes(etapesDeballer(structuredClone(emballer(v)) as ReponseEmballee));

describe("longues listes d'une réponse lue à part", () => {
  it("réponse identique : listes longues ou courtes, à toute profondeur, valeurs particulières comprises", async () => {
    const v = {
      ok: true, vide: null, absent: undefined, octets: new Float64Array([1, 2]),
      lecture: { produits: [{ maillage: { positions: longue((i) => (i % 7 === 0 ? -0 : i / 3)), indices: longue((i) => i, LISTE_LONGUE * 40) }, nom: "A" }, { maillage: { positions: [1, 2, 3], indices: [] } }], suite: [longue((i) => (i === 5 ? NaN : -i))] },
      melange: longue((i) => (i === 9 ? "x" : i)),
    };
    const avant = structuredClone(v);
    expect(emballer(v).suites.filter((s) => "valeurs" in s).map((l) => l.chemin)).toEqual([["lecture", "suite", 0], ["lecture", "produits", 0, "maillage", "positions"], ["lecture", "produits", 0, "maillage", "indices"]]);
    expect(await allerRetour(v)).toEqual(avant);
    expect(v).toEqual(avant);
    expect(await allerRetour(longue((i) => i))).toEqual(longue((i) => i));
  });
  it("une longue liste d'objets voyage en plusieurs messages bornés, listes contenues comprises", async () => {
    const v = { produits: longue((i) => ({ nom: `P${i}`, maillage: { positions: i % 1000 ? [1, 2, 3] : longue((k) => k + i) }, proprietes: longue((k) => ({ nom: `x${k}`, valeur: k }), i === 7 ? 12_000 : 8) })), vide: [] };
    const e = emballer(v), compte = (x: unknown): number => (Array.isArray(x) ? x.reduce((n: number, y) => n + 1 + compte(y), 0) : typeof x === "object" && x !== null ? Object.values(x).reduce((n: number, y) => n + compte(y), 0) : 0);
    for (const s of e.suites) if ("elements" in s) expect(compte(s.elements)).toBeLessThan(ELEMENTS_MESSAGE * 2);
    expect(compte(e.reponse)).toBe(0);
    expect(await allerRetour(v)).toEqual(v);
  });
  it("un nom de propriété quelconque reste une clé ordinaire", async () => {
    const v = JSON.parse(`{"__proto__":{"liste":[1]},"constructor":{"a":1}}`) as object;
    const r = (await allerRetour(v)) as object;
    expect(Object.keys(r)).toEqual(["__proto__", "constructor"]);
    expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
  });
  it("une très longue liste rend la main en cours de route", () => {
    let etapes = 0;
    const e = etapesDeballer(emballer(longue((i) => i, 1_000_000)));
    while (!e.next().done) etapes++;
    expect(etapes).toBe(20);
  });
});
