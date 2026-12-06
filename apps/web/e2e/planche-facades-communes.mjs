/** F10.5 : BASE_URL=http://localhost:3001 node apps/web/e2e/planche-facades-communes.mjs */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
// Les archives de ce geste utilisent le ZIP natif en mode stocké, sans descripteur.
function ouvrirZip(d) {
  const fichiers = new Map();
  let p = 0;
  while (p + 30 <= d.length && d.readUInt32LE(p) === 0x04034b50) {
    assert.equal(d.readUInt16LE(p + 8), 0);
    const taille = d.readUInt32LE(p + 18);
    const nomL = d.readUInt16LE(p + 26), extL = d.readUInt16LE(p + 28);
    const nom = d.subarray(p + 30, p + 30 + nomL).toString("utf8");
    const a = p + 30 + nomL + extL;
    fichiers.set(nom, d.subarray(a, a + taille));
    p = a + taille;
  }
  return fichiers;
}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1060 }, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `facades-f10-${Date.now()}@example.com`, "planche-facades-123", base);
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

  const avant = await page.evaluate(() => ({ camera: window.fadiPlanche.camera(), modele: window.fadiPlanche.modele() }));
  await vue.focus();
  const fichier = page.waitForEvent("download");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+s");
  await page.keyboard.press("f");
  const d = await fichier;
  const passeVectorielle = ouvrirZip(await readFile(await d.path()));
  const manifeste = JSON.parse(passeVectorielle.get("facades.json").toString("utf8"));
  assert.equal(manifeste.vues.length, 4);
  assert.equal(manifeste.repere, "axes-du-dessin");
  assert.equal(manifeste.unite, "mm papier");
  for (const { fichier } of manifeste.vues) {
    const svg = passeVectorielle.get(fichier).toString("utf8");
    assert.ok(svg.includes(`width="${manifeste.largeurMm}mm" height="${manifeste.hauteurMm}mm"`));
    assert.ok(svg.includes("<line"));
  }
  await page.locator("[data-planche-facades-images]").check();
  const image = page.waitForEvent("download");
  await page.locator("[data-planche-commande='exporter-facades-communes']").first().click();
  const r = await image;
  const avecImages = ouvrirZip(await readFile(await r.path()));
  const m2 = JSON.parse(avecImages.get("facades.json").toString("utf8"));
  assert.equal(m2.images.length, 16);
  for (const { fichier } of m2.images) {
    const png = avecImages.get(fichier);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.ok(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0);
  }
  assert.deepEqual(await page.evaluate(() => ({ camera: window.fadiPlanche.camera(), modele: window.fadiPlanche.modele() })), avant);
  assert.deepEqual(erreurs, []);
  console.log("F10.5 : quatre SVG à échelle commune, PNG natifs et caméra préservée.");
} finally { await browser.close(); }
