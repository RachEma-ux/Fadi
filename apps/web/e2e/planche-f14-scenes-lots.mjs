/** Recette F14.2 : lot dans Mes scènes, collisions et propagation sélective avec annulation. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const page = await sectionsOuvertes(browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" }));
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `f14-lots-${Date.now()}@example.com`, "planche-f14-lots-ci-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator("[data-planche-panneau-icone='scenes']").click();
  const p = page.locator("[data-planche-panneau='scenes']");
  await p.locator("input[name='planche-projection']:not([data-planche-projection-parallele])").check();
  const details = p.locator("[data-planche-scenes-lot]");
  await details.locator("summary").click();
  const motif = details.locator("[data-planche-scenes-lot-motif]");
  const appliquer = details.locator("[data-planche-scenes-lot-appliquer]");
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const lire = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.scenes ?? {}));
  await motif.fill("Témoin {n}");
  assert.deepEqual(await details.locator("[data-planche-scenes-lot-apercu] li").allTextContents(), ["Témoin 1", "Témoin 2", "Témoin 3"]);
  let avant = await pas();
  await appliquer.click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 3);
  assert.equal(await pas(), avant + 1);
  assert.equal(await appliquer.isDisabled(), true); // les nouveaux noms existent désormais
  const [a, b] = await lire();

  await details.locator("[data-planche-scenes-lot-mode='renommer']").click();
  await details.locator(`[data-planche-scenes-lot-cible='${b.id}']`).check();
  await motif.fill("Témoin {n}");
  assert.equal(await appliquer.isDisabled(), true); // Témoin 1 est hors sélection
  await motif.fill("Lot modifié {n}");
  avant = await pas();
  await appliquer.click();
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations?.scenes?.[id]?.nom === "Lot modifié 1", b.id);
  assert.equal(await pas(), avant + 1);
  assert.equal((await lire()).find((s) => s.id === a.id).nom, a.nom);

  await p.locator("[data-planche-projection-parallele]").check();
  await p.locator("[data-planche-scene-ajouter]").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 4);
  const source = (await lire()).at(-1);
  const cible = (await lire()).find((s) => s.id === a.id);
  assert.notEqual(source.projection, cible.projection);
  await details.locator("[data-planche-scenes-lot-mode='propager']").click();
  await details.locator("[data-planche-scenes-lot-source]").selectOption(source.id);
  await details.locator(`[data-planche-scenes-lot-cible='${cible.id}']`).check();
  await details.locator("[data-planche-scenes-lot-option='camera']").check();
  avant = await pas();
  await appliquer.click();
  await page.waitForFunction(({ id, projection }) => window.fadiPlanche.modele().annotations.scenes[id].projection === projection,
    { id: cible.id, projection: source.projection });
  const propagee = (await lire()).find((s) => s.id === cible.id);
  assert.deepEqual(propagee.etat, cible.etat);
  assert.equal(propagee.nom, cible.nom);
  assert.equal(await pas(), avant + 1);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(({ id, projection }) => window.fadiPlanche.modele().annotations.scenes[id].projection === projection,
    { id: cible.id, projection: cible.projection });
  assert.deepEqual(erreurs, []);
  console.log("F14.2 : aperçus, doublon, identifiants, propagation sélective et annulation vérifiés.");
} finally {
  await browser.close();
}
