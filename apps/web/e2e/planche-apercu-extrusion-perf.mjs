/**
 * PL2-077 — recette de mesure manuelle sur la Planche native.
 * BASE_URL=http://localhost:3001 node apps/web/e2e/planche-apercu-extrusion-perf.mjs
 * Comparer les deux révisions sur la même machine, avec le même Chromium et le même viewport.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const SOMMETS = 100;
const ECHAUFFEMENTS = 3;
const ECHANTILLONS = 30;
const BUDGET_MS = 50;
const TOLERANCE_M = 1e-6;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });

try {
  const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
  const page = await context.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `pl2077-${Date.now()}@example.com`, "planche-pl2077-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
  await page.waitForFunction(() => !!window.fadiPlanche);

  const vue = page.locator("[data-planche-vue]");
  const mesures = page.locator("[data-planche-mesures]");
  const taper = async (texte) => { await mesures.fill(texte); await mesures.press("Enter"); };
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  const coordonnee = (x) => x.toFixed(6).replace(".", ",");
  for (let i = 0; i <= SOMMETS; i++) {
    const angle = (2 * Math.PI * (i % SOMMETS)) / SOMMETS;
    await taper(`[${coordonnee(Math.cos(angle))};${coordonnee(Math.sin(angle))};0]`);
  }
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.waitForFunction((n) => Object.values(window.fadiPlanche.modele().racine.faces).some((f) => f.exterieur.length === n), SOMMETS);
  await page.keyboard.press("p");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "pousser-tirer");
  const centre = await pointVisiblePlanche(page, { x: 0, y: 0, z: 0 });
  const cibles = await page.evaluate(() => {
    const canvas = document.querySelector("[data-planche-vue] canvas");
    const r = canvas.getBoundingClientRect();
    // Au-dessus du profil de rayon 1 m pour éviter une inférence à distance nulle.
    return [1.35, 1.85].map((z) => {
      const projetee = window.fadiPlanche.versEcran({ x: 0, y: 0, z });
      if (!projetee) throw new Error("Position d'aperçu non projetable");
      const point = { x: r.left + projetee.x, y: r.top + projetee.y };
      if (document.elementFromPoint(point.x, point.y) !== canvas) throw new Error("Position d'aperçu masquée");
      return point;
    });
  });

  const avant = await page.evaluate(() => {
    window.modeleAvantPL2077 = window.fadiPlanche.modele();
    return window.fadiPlanche.pas();
  });
  await page.mouse.click(centre.x, centre.y);
  await page.waitForFunction(() => window.fadiPlanche.etatOutil().etape === 2);

  const temps = [];
  for (let i = 0; i < ECHAUFFEMENTS + ECHANTILLONS; i++) {
    await page.evaluate(() => {
      const canvas = document.querySelector("[data-planche-vue] canvas");
      const ecoute = new AbortController();
      const distanceAvant = window.fadiPlanche.etatOutil().distance;
      let debut = 0;
      window.mesurePL2077 = new Promise((resoudre, rejeter) => {
        const minuterie = setTimeout(() => {
          ecoute.abort();
          rejeter(new Error("Aucun survol reçu par le canevas"));
        }, 5_000);
        canvas.addEventListener("pointermove", () => { debut = performance.now(); }, { capture: true, once: true, signal: ecoute.signal });
        // Installé après le gestionnaire de la vue : son rendu est déjà demandé quand ce callback
        // se met en file. Le chronomètre s'arrête après la soumission des commandes de cette image.
        canvas.addEventListener("pointermove", () => {
          clearTimeout(minuterie);
          const distance = window.fadiPlanche.etatOutil().distance;
          requestAnimationFrame(() => resoudre({ ms: performance.now() - debut, distanceAvant, distance }));
        }, { once: true, signal: ecoute.signal });
      });
    });
    const point = cibles[i % cibles.length];
    await page.mouse.move(point.x, point.y);
    const mesure = await page.evaluate(() => window.mesurePL2077);
    assert.ok(Math.abs(mesure.distance) > TOLERANCE_M, "Le survol doit produire un aperçu non nul.");
    assert.ok(Math.abs(mesure.distance - mesure.distanceAvant) > TOLERANCE_M, "Le survol doit changer l'aperçu.");
    if (i >= ECHAUFFEMENTS) temps.push(mesure.ms);
  }

  assert.equal(await page.evaluate(() => window.fadiPlanche.modele() === window.modeleAvantPL2077), true);
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), avant);
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.fadiPlanche.etatOutil().etape === 1);
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), avant);
  await page.mouse.click(centre.x, centre.y);
  await page.waitForFunction(() => window.fadiPlanche.etatOutil().etape === 2);
  await taper("1");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, avant);
  const sommetsTires = await page.evaluate((tol) => Object.values(window.fadiPlanche.modele().racine.sommets)
    .filter((s) => Math.abs(s.position.z - 1) <= tol).length, TOLERANCE_M);
  assert.equal(sommetsTires, SOMMETS);
  assert.deepEqual(erreurs, []);

  const triees = temps.sort((a, b) => a - b);
  const percentile = (p) => triees[Math.ceil(p * triees.length) - 1];
  const p95 = percentile(0.95);
  console.log(JSON.stringify({ sommets: SOMMETS, echantillons: ECHANTILLONS, p50: percentile(0.5), p95, max: triees.at(-1), unite: "ms" }, null, 2));
  assert.ok(p95 < BUDGET_MS, `p95 aperçu à ${p95.toFixed(2)} ms ; seuil strict ${BUDGET_MS} ms`);
} finally {
  await browser.close();
}
