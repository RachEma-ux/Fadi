/**
 * L'image de recette de la préproduction et le dépôt emploient le même Playwright. Chaque numéro de Playwright cherche son
 * propre navigateur : avec un autre numéro d'image, toutes les recettes échouent après la mise en ligne et la
 * préproduction revient en arrière, alors que la CI est verte.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const lire = (chemin) => readFileSync(new URL(`../../${chemin}`, import.meta.url), "utf8");

test("image de recette de la préproduction : même Playwright que package-lock.json et apps/web/package.json", () => {
  const images = [...lire("deploy/preprod/recette.Dockerfile").matchAll(/^FROM mcr\.microsoft\.com\/playwright:v([\d.]+)-/gm)].map((m) => m[1]);
  assert.equal(images.length, 1, "une seule image Playwright attendue dans deploy/preprod/recette.Dockerfile");
  const paquets = JSON.parse(lire("package-lock.json")).packages;
  const verrou = Object.entries(paquets).filter(([chemin]) => /(^|\/)node_modules\/playwright(-core)?$/.test(chemin));
  assert.ok(verrou.length >= 2, "playwright et playwright-core attendus dans package-lock.json");
  for (const [chemin, { version }] of verrou) assert.equal(version, images[0], `${chemin} (package-lock.json) et l'image de recette`);
  const { dependencies = {}, devDependencies = {} } = JSON.parse(lire("apps/web/package.json"));
  assert.equal({ ...dependencies, ...devDependencies }.playwright, images[0], "apps/web/package.json et l'image de recette");
});
