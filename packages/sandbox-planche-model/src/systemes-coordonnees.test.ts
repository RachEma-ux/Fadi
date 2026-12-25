/**
 * (CPT-331) Les systèmes de coordonnées de l'outil Parcelle (page autonome, qui porte sa propre copie) et ceux du modèle
 * sont les mêmes : deux définitions différentes placeraient la même parcelle à deux endroits.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE_CRS_DEFINITIONS } from "./planche-c3-parcelle.js";

const page = readFileSync(new URL("../../../apps/web/public/parcelle/index.html", import.meta.url), "utf8");
/** Toutes les définitions de la page, dans l'ordre : `'EPSG:n': {name: '…', definition: '…'`. */
const definitions = [...page.matchAll(/'(EPSG:\d+)':\s*\{\s*name:\s*'[^']*',\s*definition:\s*'([^']*)'/g)].map((x) => [x[1]!, x[2]!] as const);

describe("systèmes de coordonnées de l'outil Parcelle (CPT-331)", () => {
  it("la page porte une seule fois chacun des systèmes connus du modèle, et aucun autre", () => {
    expect(definitions.map(([code]) => code).sort()).toEqual(Object.keys(SITE_CRS_DEFINITIONS).sort());
  });

  it.each(["EPSG:26191", "EPSG:2154"])("%s : même définition, au caractère près", (code) => {
    expect(SITE_CRS_DEFINITIONS[code]).toBeTruthy();
    expect(definitions.find(([c]) => c === code)?.[1]).toBe(SITE_CRS_DEFINITIONS[code]);
  });
});
