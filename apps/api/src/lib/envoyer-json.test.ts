import { describe, expect, it } from "vitest";
import { morceauxJson } from "./envoyer-json.js";

describe("réponse JSON au fil de l'envoi", () => {
  const texte = (v: unknown) => [...morceauxJson(v)].join("");
  it("rend le texte de JSON.stringify, en morceaux courts", () => {
    const lourd = { vide: undefined, objets: Object.fromEntries(Array.from({ length: 3 }, (_, i) => [`o"${i}`, { nom: "Mur « é »\n", params: { positions: Array.from({ length: 90_001 }, (_x, k) => (k % 977 === 5 ? NaN : k / 7)), indices: [], trous: [null, undefined, { a: [1, "b"] }], date: new Date(0) } }])), liste: Array.from({ length: 30_000 }, (_, i) => ({ i })) };
    expect(texte(lourd)).toBe(JSON.stringify(lourd));
    expect(Math.max(...[...morceauxJson(lourd)].map((m) => m.length))).toBeLessThan(500_000);
  });
  it.each([null, 1, "x", [], {}, [undefined], { a: undefined }, { a: { b: [] } }])("petite valeur : %j", (v) => expect(texte(v)).toBe(JSON.stringify(v)));
});
