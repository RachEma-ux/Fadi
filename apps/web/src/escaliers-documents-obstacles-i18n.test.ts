/** D-163 : les motifs du modèle affichés par la carte Escaliers (plans, coupes, obstacle, foulée) ont leur anglais. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import en from "./lib/i18n/en.json";

it("traduit chaque motif de non-évaluation que la carte peut afficher", () => {
  const dico = en as Record<string, string>, motifs = new Set<string>();
  for (const f of ["f10", "collisions", "foulee"]) {
    const source = readFileSync(new URL(`../../../packages/sandbox-planche-model/src/escaliers-${f}.ts`, import.meta.url), "utf8");
    for (const [, motif] of source.matchAll(/(?:refus\(|return |= |\? )"([^"\n]+ [^"\n]+)"/g)) motifs.add(motif!);
  }
  expect(motifs.size).toBeGreaterThan(30);
  expect([...motifs].filter((x) => !dico[x])).toEqual([]);
});
