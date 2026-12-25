import assert from "node:assert/strict";
import { test } from "node:test";
import { groupe, profil, rapport } from "./profil-recette.mjs";

test("le groupe est le début de la ligne, avant « : » ou « — »", () => {
  assert.equal(groupe("✓ chaîne administrative : jeu publié — détail"), "chaîne administrative");
  assert.equal(groupe("✗ export PNG — refusé"), "export PNG");
  assert.equal(groupe("ligne sans séparateur"), "ligne sans séparateur");
});

test("le temps d'une ligne est l'écart depuis la précédente ; rien n'est perdu", () => {
  const lignes = [
    { i: 1, t: 1000, texte: "✓ a : 1", groupe: "a" },
    { i: 2, t: 4000, texte: "✓ b : 1", groupe: "b" },
    { i: 3, t: 4500, texte: "✓ a : 2", groupe: "a" },
  ];
  const p = profil(lignes, 6000);
  assert.deepEqual(p.plusLongs.map((l) => [l.i, l.ms]), [[2, 3000], [1, 1000], [3, 500]]);
  assert.deepEqual(p.groupes.map((g) => [g.groupe, g.ms, g.lignes]), [["b", 3000, 1], ["a", 1500, 2]]);
  assert.equal(p.apresDerniereLigne, 1500);
  const somme = p.groupes.reduce((n, g) => n + g.ms, 0) + p.apresDerniereLigne;
  assert.equal(somme, 6000);
  assert.match(rapport("r.mjs", p, 0), /\| b \| 3\.0 \| 50\.0 % \| 1 \|/);
});

test("les appels longs sont réunis par ligne de la recette, délais dépassés comptés", async () => {
  const { attentesParLigne } = await import("./profil-recette.mjs");
  const a = attentesParLigne([
    { ou: "geodata.mjs:281", appel: "locator.getAttribute", ms: 30000, issue: "délai dépassé" },
    { ou: "geodata.mjs:900", appel: "locator.waitFor", ms: 2500, issue: "rendu" },
    { ou: "geodata.mjs:900", appel: "page.waitForTimeout", ms: 3000, issue: "rendu" },
  ]);
  assert.deepEqual(a.map((x) => [x.ou, x.n, x.ms, x.delais, x.appels]), [
    ["geodata.mjs:281", 1, 30000, 1, "locator.getAttribute"],
    ["geodata.mjs:900", 2, 5500, 0, "locator.waitFor, page.waitForTimeout"],
  ]);
});
