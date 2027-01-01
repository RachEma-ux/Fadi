/** Porte R (GWS-395) : aucune recette e2e ni jouée par la CI ni inscrite hors CI avec son motif. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { controlerRecettes } from "./recettes-orphelines.mjs";

test("le dépôt : chaque recette est jouée par la CI ou inscrite hors CI avec son motif", () => {
  const { erreurs } = controlerRecettes();
  assert.deepEqual(erreurs, []);
});

function depot(fichiers) {
  const racine = mkdtempSync(join(tmpdir(), "porte-r-"));
  for (const [chemin, texte] of Object.entries(fichiers)) {
    mkdirSync(join(racine, chemin, ".."), { recursive: true });
    writeFileSync(join(racine, chemin), texte);
  }
  return racine;
}

test("contre-épreuves : oubliée, importée, citée par un script, inscription périmée ou sans motif", () => {
  const base = {
    ".github/workflows/ci.yml": "run: node apps/web/e2e/a.mjs\nrun: python3 scripts/validation/v.py\n",
    "scripts/validation/v.py": "['node', 'apps/web/e2e/c.mjs']\n",
    "apps/web/e2e/a.mjs": 'import { x } from "./b.mjs";\n',
    "apps/web/e2e/b.mjs": "export const x = 1;\n",
    "apps/web/e2e/c.mjs": "",
    "apps/web/e2e/lib-aide.mjs": "",
  };
  assert.deepEqual(controlerRecettes(depot(base)).erreurs, []);
  assert.match(controlerRecettes(depot({ ...base, "apps/web/e2e/d.mjs": "" })).erreurs.join("\n"), /d\.mjs : jouée par aucun workflow/);
  const motif = { "d.mjs": "Mesure locale, hors CI par construction." };
  assert.deepEqual(controlerRecettes(depot({ ...base, "apps/web/e2e/d.mjs": "", "scripts/ci/recettes-hors-ci.json": JSON.stringify(motif) })).erreurs, []);
  assert.match(controlerRecettes(depot({ ...base, "scripts/ci/recettes-hors-ci.json": JSON.stringify({ "a.mjs": "Inscrite alors que jouée par la CI." }) })).erreurs.join("\n"), /a\.mjs est jouée par la CI/);
  assert.match(controlerRecettes(depot({ ...base, "scripts/ci/recettes-hors-ci.json": JSON.stringify({ "z.mjs": "Recette disparue du dépôt." }) })).erreurs.join("\n"), /z\.mjs n'existe plus/);
  assert.match(controlerRecettes(depot({ ...base, "apps/web/e2e/d.mjs": "", "scripts/ci/recettes-hors-ci.json": JSON.stringify({ "d.mjs": "" }) })).erreurs.join("\n"), /d\.mjs sans motif/);
});

test("citée seulement dans un titre d'étape ou un commentaire : la recette n'est pas jouée", () => {
  const commun = { "apps/web/e2e/a.mjs": "", "apps/web/e2e/d.mjs": "" };
  const erreurs = (yml, plus = {}) => controlerRecettes(depot({ ...commun, ...plus, ".github/workflows/ci.yml": `run: node apps/web/e2e/a.mjs\n${yml}` })).erreurs.join("\n");
  const oubliee = /d\.mjs : jouée par aucun workflow/;
  assert.match(erreurs("- name: Recette (apps/web/e2e/d.mjs)\n"), oubliee);
  assert.match(erreurs("  # node apps/web/e2e/d.mjs\n"), oubliee);
  assert.match(erreurs("run: true # apps/web/e2e/d.mjs\n"), oubliee);
  const scripts = (nom, texte) => erreurs(`run: node scripts/${nom}\n`, { [`scripts/${nom}`]: texte });
  assert.match(scripts("v.py", "# apps/web/e2e/d.mjs\n"), oubliee);
  assert.match(scripts("v.mjs", "/** apps/web/e2e/d.mjs */\n// apps/web/e2e/d.mjs\n"), oubliee);
  assert.equal(scripts("v.mjs", "lancer('apps/web/e2e/d.mjs');\n"), "");
  assert.equal(erreurs("- name: Recette\n  run: node apps/web/e2e/d.mjs\n"), "");
});
