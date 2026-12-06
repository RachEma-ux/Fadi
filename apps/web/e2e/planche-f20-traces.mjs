/** F20.1 : un vrai formulaire, un rectangle corrigé, la barre et l'historique natifs. */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `f20-traces-${Date.now()}@example.com`, "planche-f20-recette-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.waitForFunction(() => !!window.fadiPlanche);
  const vue = page.locator("[data-planche-vue]");
  const canvas = vue.locator("canvas").first();
  await canvas.waitFor();
  await vue.focus();
  await page.keyboard.press("r");
  const b = await canvas.boundingBox();
  assert.ok(b);
  const x = b.x + b.width * .35, y = b.y + b.height * .54;
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.click(x, y);
  await page.mouse.move(x + 46, y + 29, { steps: 4 });
  for (const valeur of ["4;3", "8;2"]) {
    await page.keyboard.type(valeur);
    await page.keyboard.press("Enter");
    await page.locator('[data-planche-operation-rejouable="rectangle"]').waitFor();
  }
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.sommets).some((s) => s.position.x - Math.min(...Object.values(window.fadiPlanche.modele().racine.sommets).map((v) => v.position.x)) >= 7.99));
  const pas = await page.evaluate(() => window.fadiPlanche.pas());
  assert.equal(pas, 1);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 0);
  await page.locator("[data-planche-operation-rejouable]").waitFor({ state: "hidden" });
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  // Rétablir affiche son message natif (« Rétabli : Rectangle. »), prioritaire dans la barre : on vérifie que ce sont
  // les dimensions corrigées (8 m) qui reviennent, en un seul pas.
  await page.waitForFunction(() => { const xs = Object.values(window.fadiPlanche.modele().racine.sommets).map((s) => s.position.x); return Math.max(...xs) - Math.min(...xs) >= 7.99; });
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas);
  // Un cercle reste un geste valide, mais ne possède pas de description F20.1.
  await vue.focus();
  await page.keyboard.press("c");
  await page.mouse.move(x + 190, y + 8, { steps: 4 });
  await page.mouse.click(x + 190, y + 8);
  await page.mouse.move(x + 220, y + 15, { steps: 4 });
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await page.locator('[data-planche-operation-rejouable="non-enregistrable"]').waitFor();
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas + 1);

  assert.deepEqual(erreurs, []);
  console.log("F20.1 : barre d'état, correction en un pas, refus de description, annulation et rétablissement vérifiés.");
} finally {
  await navigateur.close();
}
