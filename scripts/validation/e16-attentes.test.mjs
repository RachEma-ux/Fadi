// E-16 : aucune recette n'appelle `waitForFunction` avec une fonction asynchrone. Playwright teste la valeur rendue,
// et une promesse est toujours vraie : l'attente passe au premier essai (intermittent de balises-scenes, 21.12.2026).
// Une condition asynchrone passe par `attendreDansLaPage` (apps/web/e2e/lib-attente.mjs).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { attendreDansLaPage } from "../../apps/web/e2e/lib-attente.mjs";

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

test("E-16 : une évaluation suspendue épuise le budget sans nouvel essai", { timeout: 5000 }, async () => {
  let appels = 0;
  const page = { evaluate: () => { appels++; return new Promise(() => {}); } };
  await assert.rejects(attendreDansLaPage(page, () => true, null, { timeout: 50 }), /condition non remplie après 50 ms/);
  assert.equal(appels, 1);
});

test("E-16 : un succès tardif est refusé même si la minuterie n’a pas encore tourné", async (t) => {
  let maintenant = 0;
  t.mock.method(performance, "now", () => maintenant);
  const page = { evaluate: async () => { maintenant = 1100; return true; } };
  await assert.rejects(attendreDansLaPage(page, () => true, null, { timeout: 500 }), /condition non remplie après 500 ms/);
});
