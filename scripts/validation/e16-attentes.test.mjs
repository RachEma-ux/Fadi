// E-16 : aucune recette n'appelle `waitForFunction` avec une fonction asynchrone. Playwright teste la valeur rendue,
// et une promesse est toujours vraie : l'attente passe au premier essai (intermittent de balises-scenes, 21.12.2026).
// Une condition asynchrone passe par `attendreDansLaPage` (apps/web/e2e/lib-attente.mjs).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const DOSSIER = new URL("../../apps/web/e2e/", import.meta.url);

test("E-16 : aucune recette n'attend une fonction asynchrone par waitForFunction", () => {
  const fautifs = [];
  for (const f of readdirSync(DOSSIER).filter((n) => n.endsWith(".mjs"))) {
    // Commentaires retirés (le motif fautif est cité dans la documentation de lib-attente.mjs).
    const code = readFileSync(join(DOSSIER.pathname, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, "")).replace(/^\s*\/\/.*$/gm, "");
    for (const m of code.matchAll(/waitForFunction\(\s*async\b/g)) fautifs.push(`${f}:${code.slice(0, m.index).split("\n").length}`);
  }
  assert.deepEqual(fautifs, []);
});
