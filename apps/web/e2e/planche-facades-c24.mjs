/** F10.5 : BASE_URL=http://localhost:3001 node apps/web/e2e/planche-facades-c24.mjs */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1060 }, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `facades-c24-${Date.now()}@example.com`, "planche-facades-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  const canvas = vue.locator("canvas").first();
  await canvas.waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await vue.focus();
  const boite = await canvas.boundingBox();
  await page.keyboard.press("r");
  await page.mouse.click(boite.x + boite.width * 0.35, boite.y + boite.height * 0.55);
  await page.mouse.move(boite.x + boite.width * 0.35 + 60, boite.y + boite.height * 0.55 + 30, { steps: 4 });
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  const sommets = await page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.sommets).map((x) => x.position));
  const milieu = (k) => (Math.min(...sommets.map((p) => p[k])) + Math.max(...sommets.map((p) => p[k]))) / 2;
  const e = await page.evaluate((p) => window.fadiPlanche.versEcran(p), { x: milieu("x"), y: milieu("y"), z: 0 });
  await page.keyboard.press("p");
  await page.mouse.move(boite.x + e.x, boite.y + e.y, { steps: 4 });
  await page.mouse.click(boite.x + e.x, boite.y + e.y);
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);

  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const lireFeuille = async () => Object.values((await modele()).annotations?.feuilles ?? {})[0];
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit2");
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
  const ouvrir = async () => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+s");
    await page.keyboard.press("Shift+f");
    await page.locator("[data-planche-pose-facades]").waitFor();
  };
  const echelle = page.locator("[data-planche-plan-option='echelle']");
  const confirmer = page.locator("[data-planche-confirmer-facades]");
  const avant = await pas();
  await ouvrir();
  await echelle.selectOption("10");
  await page.locator("[data-planche-pose-facades] [role=status]").waitFor();
  assert.equal(await confirmer.count(),0);
  assert.equal(await pas(),avant);
  await echelle.selectOption("100");
  await page.locator("[data-planche-pose-facades] img").waitFor();
  assert.equal((await lireFeuille()).fenetres.length,0);
  const camera = await page.evaluate(() => window.fadiPlanche.camera());
  await confirmer.click();
  await page.waitForFunction(n => window.fadiPlanche.pas()===n+1,avant);
  const f = await lireFeuille();
  assert.equal(f.fenetres.length,4);
  assert.deepEqual(f.fenetres.map(w=>[w.echelle,w.nature,w.facade.repere]),Array(4).fill([100,"facade","axes-du-dessin"]));
  assert.equal(f.fenetres[0].x,f.fenetres[2].x);
  assert.equal(f.fenetres[0].y,f.fenetres[1].y);
  assert.equal(new Set(f.fenetres.map(x=>x.facade.cadre.centreY)).size,1);
  assert.deepEqual(await page.evaluate(() => window.fadiPlanche.camera()),camera);
  assert.deepEqual(erreurs,[]);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(n=>window.fadiPlanche.pas()===n && Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length===0,avant);
  console.log("F10.C2.4 : aperçu, refus de l'échelle, quatre vues et annulation atomique vérifiés.");
} finally {
  await browser.close();
}
