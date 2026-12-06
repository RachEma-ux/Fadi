/** F11.5 : vrais murs raccordés, deux pièces, coupure, choix d'un niveau, création native et Annuler. */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname), "Instance locale jetable requise");
const f = JSON.parse(readFileSync(new URL("../../../packages/sandbox-planche-model/src/fixtures/planche-f11-5-niveaux.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: "fr-CH" });
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  await inscrireDansLaPage(page, `f115-${randomUUID()}@example.com`, "recette-f115-locale-123", base.origin);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(new URL("/sandbox", base).href);
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.evaluate(g => new Promise((resolve, reject) => {
    const r = indexedDB.open("fadi-local");
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction("keyValue", "readwrite");
      tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon",
        value: JSON.stringify({ format: "sandbox-planche-brouillon/1", modele: g, enregistreA: new Date().toISOString() }),
        updatedAt: new Date().toISOString() });
      tx.oncomplete = () => { r.result.close(); resolve(null); };
      tx.onerror = () => reject(tx.error);
    };
  }), f.modele);
  await page.reload();
  await page.waitForFunction(n => !!window.fadiPlanche?.modele().annotations?.niveaux?.[n], f.niveau);
  await page.locator('[data-planche-panneau-icone="locaux"]').click();
  const avant = await page.evaluate(() => ({ modele: window.fadiPlanche.modele(), pas: window.fadiPlanche.pas() }));
  const ouvrir = () => page.locator("[data-planche-trouver-pieces]").click();
  const niveau = page.locator("[data-planche-detection-niveau]");
  const choisir = page.locator("[data-planche-piece-detectee]");
  const creer = page.locator("[data-planche-detection-valider]");
  await ouvrir();
  await niveau.selectOption(f.etageTemoin);
  assert.equal(await choisir.count(), 1);
  assert.equal(await page.locator("[data-planche-detection-ouvert]").count(), 0);
  await niveau.selectOption(f.niveau);
  assert.equal(await choisir.count(), 2);
  assert.deepEqual((await choisir.evaluateAll(xs => xs.map(x => Number(x.getAttribute("data-planche-piece-surface"))))).map(x => x.toFixed(2)), ["18.24", "23.04"]);
  assert.match(await page.locator("[data-planche-detection-ouvert]").innerText(), /\(14 ; 0\).*\(16 ; 0\)/);
  assert.equal(await creer.isDisabled(), true);
  await choisir.nth(1).getByRole("checkbox").uncheck();
  await choisir.first().locator("[data-planche-detection-nom]").fill("Bureau saisi");
  assert.deepEqual(await page.evaluate(() => ({ modele: window.fadiPlanche.modele(), pas: window.fadiPlanche.pas() })), avant);
  // Fermer l’aperçu doit être purement visuel ; cette étape couvre aussi la recréation après annulation.
  await page.locator("[data-planche-detection-annuler]").click();
  assert.equal(await choisir.count(), 0);
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), avant.pas);
  await ouvrir();
  await niveau.selectOption(f.niveau);
  await choisir.nth(1).getByRole("checkbox").uncheck();
  await choisir.first().locator("[data-planche-detection-nom]").fill("Bureau saisi");
  await creer.click();
  await page.waitForFunction(n => window.fadiPlanche.pas() === n + 1, avant.pas);
  const m = await page.evaluate(() => window.fadiPlanche.modele());
  const [l] = Object.values(m.annotations.locaux);
  assert.equal(Object.keys(m.annotations.locaux).length, 1);
  assert.equal(l.nom, "Bureau saisi");
  assert.equal(l.usage, undefined);
  assert.equal(l.numero, "1");
  assert.ok(m.racine.faces[l.face]);
  assert.equal(Number(await page.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface")).toFixed(2), "18.24");
  await ouvrir();
  await niveau.selectOption(f.niveau);
  assert.equal(await choisir.count(), 1, "le local déjà créé n'est pas reproposé");
  await page.locator("[data-planche-detection-annuler]").click();
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(n => window.fadiPlanche.pas() === n, avant.pas);
  assert.deepEqual(await page.evaluate(() => window.fadiPlanche.modele()), avant.modele);
  assert.deepEqual(erreurs, []);
  console.log("✓ F11.5 : deux nus intérieurs, coupure localisée, étage isolé, aperçu sans mutation, local partiel, pas unique, annulation");
} finally {
  await browser.close();
}
