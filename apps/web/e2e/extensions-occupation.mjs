/**
 * Extension qui occupe la page sans arrêt : bloquée au plafond (`docs/planche/extensions-limites.md`), page du panneau
 * retirée, rien ne la fait repartir avant le bouton « Relancer l'extension ». Français et anglais, à 1 280 puis 390 px.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/extensions-occupation node apps/web/e2e/extensions-occupation.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/extensions-occupation";
mkdirSync(OUT, { recursive: true });
const TEXTES = { fr: { avis: /36 secondes sur 40/, bouton: "Relancer l'extension" }, en: { avis: /36 seconds out of 40/, bouton: "Restart the add-on" } };
// Extension d'essai du panneau, dont la page relance son action sans fin, quelle que soit la réponse.
const essai = JSON.parse(readFileSync(new URL("./donnees/essai-panneau.fadi-addon.json", import.meta.url), "utf8"));
const paquet = {
  ...essai,
  pages: { ...essai.pages, "releve.js": 'const encore = () => fadi.action("tour", null).then(encore, encore); encore();' },
  code: `const formes = Array.from({ length: 300 }, (_, k) => ({ exterieur: Array.from({ length: 60 }, (_, i) => [k % 20 + Math.cos(i / 9.55), Math.floor(k / 20) + Math.sin(i / 9.55)]) }));
planche.panneau.sur("releve", "tour", () => Promise.all(Array.from({ length: 10 }, () => planche.geometrie.union(formes))).then(() => null));`,
};
const ID = paquet.fiche.id;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
async function jouer(langue) {
  const T = TEXTES[langue];
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.route("**/sandbox/preferences/extensions", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ extensions: [paquet] }) }));
  await inscrireDansLaPage(page, `occupation-${langue}-${Date.now()}@example.com`, "extensions-occupation-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForFunction(() => Boolean(window.fadiPlanche), null, { timeout: 60000 });
  const compteur = () => page.evaluate((id) => window.fadiPlanche.occupationExtensions()[id] ?? null, ID);
  const icone = page.locator(`[data-planche-panneau-icone="extension:${ID}:releve"]`);
  await icone.waitFor();
  await icone.evaluate((e) => e.click());
  const retiree = page.locator("[data-planche-panneau-bloque]"), cadre = page.locator("[data-planche-panneau-cadre]");
  await cadre.waitFor();
  await retiree.waitFor({ timeout: 90000 });
  assert.equal((await compteur()).bloque, true);
  assert.equal(await cadre.count(), 0, "la page du panneau est retirée");
  const relancer = page.locator("[data-planche-avis-relancer]");
  assert.equal(await relancer.count(), 1, "un seul avis de blocage");
  assert.match(await page.locator("[data-planche-avis-texte]").innerText(), T.avis);
  assert.equal(await relancer.innerText(), T.bouton);
  // La suite du dernier travail se mesure encore un instant, puis plus rien.
  await page.waitForTimeout(1500);
  const { total } = await compteur();
  // Ni un événement, ni le panneau refermé et rouvert ne la relancent.
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  for (let i = 0; i < 2; i++) await icone.evaluate((e) => e.click());
  await retiree.waitFor();
  await page.waitForTimeout(1500);
  assert.equal((await compteur()).total, total, "rien ne repart sans la personne");
  for (const largeur of [1280, 390]) {
    await page.setViewportSize({ width: largeur, height: 860 });
    await page.waitForTimeout(400);
    const b = await relancer.boundingBox();
    assert(b && b.x >= 0 && b.x + b.width <= largeur, `le bouton tient à ${largeur} px`);
    await page.screenshot({ path: join(OUT, `bloquee-${langue}-${largeur}.png`) });
  }
  await page.setViewportSize({ width: 1280, height: 860 });
  await relancer.click();
  await cadre.waitFor();
  assert.deepEqual([await relancer.count(), await retiree.count(), (await compteur()).bloque], [0, 0, false]);
  await page.waitForFunction(([id, t]) => window.fadiPlanche.occupationExtensions()[id].total > t, [ID, total]);
  console.log(`✓ ${langue} : bloquée au plafond, page retirée, rien ne repart, relancée par le bouton`);
  await context.close();
}
try {
  await Promise.all((process.env.LANGUES ?? "fr,en").split(",").map(jouer));
  assert.deepEqual(erreurs, []);
} finally {
  await browser.close();
}
