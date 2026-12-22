import { expect, it } from "vitest";
import { lireNombre, ouNonEvalue, texteSaisi, textePartiel } from "./non-evalue";

it("une case vide ou illisible n'est pas un nombre ; 0 en est un", () => {
  expect(["", "  ", "abc", "1;2", "Infinity"].map(lireNombre)).toEqual([null, null, null, null, null]);
  expect(["0", " 0,0 ", "2,5", "-1.25"].map(lireNombre)).toEqual([0, 0, 2.5, -1.25]);
});

it("une valeur absente s'affiche « Non évalué », 0 s'affiche 0", () => {
  const m2 = (v: number) => `${v} m²`;
  expect([null, undefined, 0].map((v) => ouNonEvalue(v, m2))).toEqual(["Non évalué", "Non évalué", "0 m²"]);
  expect([null, undefined, 0].map(texteSaisi)).toEqual(["", "", "0"]);
  expect(textePartiel(2, "80 m²")).toBe("partiel : 2 non évalué(s), 80 m² connus");
});
