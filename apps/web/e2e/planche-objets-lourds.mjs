/**
 * Recette « Objets les plus lourds » (famille F06 Réparation et nettoyage, lot 4 ; maquettes
 * `analyses/familles/F06-Reparation/maquettes/f06-lot4a-classement.png` et `f06-lot4b-ligne-choisie.png`, point 68) :
 * - l'extension « Contrôle et nettoyage » activée ; un composant « Chaise » (boîte, 6 faces) posé 3 fois et un groupe de
 *   deux boîtes (12 faces) ;
 * - Ctrl+Maj+Espace, Maj+I, W ouvre le Contrôle sur la section « Objets les plus lourds » : au total, Chaise (6 × 3 = 18)
 *   avant le groupe (12) ; « par définition », le groupe passe devant ; rien n'est modifié ;
 * - un toucher sur la ligne Chaise sélectionne ses 3 occurrences et les cadre ; « Réduire le maillage » ouvre le panneau du
 *   cas 4 sur une de ses occurrences ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-objets-lourds node apps/web/e2e/planche-objets-lourds.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-objets-lourds";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `objets-lourds-${Date.now()}@example.com`, "planche-lourds-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
};
const ecran = (p) => pointVisiblePlanche(page, p);
const survoler = async (p) => {
  const e = await ecran(p);
  await page.mouse.move(e.x, e.y, { steps: 4 });
};

// --- Extension « Contrôle et nettoyage » ---------------------------------------------------------------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// --- Boîtes de 1 m : carré à la Ligne, poussé de 1 m -------------------------------------------------------------------
const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
const boite = async (x) => {
  const n = await faces();
  await vue.focus();
  await page.keyboard.press("l");
  await survoler({ x: x + 0.5, y: 0.5, z: 0 });
  for (const p of [`[${x};0;0]`, `[${x + 1};0;0]`, `[${x + 1};1;0]`, `[${x};1;0]`, `[${x};0;0]`]) await saisir(p);
  await page.keyboard.press("Escape");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k + 1, n);
  await page.keyboard.press("p");
  const c = await ecran({ x: x + 0.5, y: 0.5, z: 0 });
  await page.mouse.move(c.x, c.y, { steps: 4 });
  await page.mouse.click(c.x, c.y);
  await page.mouse.move(c.x, c.y - 60, { steps: 6 });
  await saisir("1");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k + 6, n, { timeout: 8000 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
};
const toutLibre = () => page.evaluate(() => { const c = window.fadiPlanche.modele().racine; window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]); });
const occurrences = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length);

// Composant « Chaise », posé 3 fois.
await boite(0);
await toutLibre();
await vue.focus();
await page.keyboard.press("g");
await page.locator("[data-planche-composant-nom]").fill("Chaise");
await page.locator("[data-planche-composant-creer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
await vue.focus();
await page.keyboard.press("Control+c");
for (let k = 2; k <= 3; k++) {
  await page.keyboard.press("Control+v");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n, k);
}
// Groupe de deux boîtes (12 faces).
await boite(6);
await boite(8);
await toutLibre();
await vue.focus();
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 4);
await page.evaluate(() => window.fadiPlanche.choisir([]));
check("composant « Chaise » posé 3 fois et un groupe de deux boîtes", (await occurrences()) === 4 && (await faces()) === 0);

// --- Ctrl+Maj+Espace, Maj+I, W : section « Objets les plus lourds » ----------------------------------------------------------
const pas0 = await pas();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
await page.keyboard.press("w");
const panneau = page.locator("[data-planche-panneau='controle']");
const section = panneau.locator("[data-planche-lourds]");
await section.waitFor();
const lignes = async () => section.locator("[data-planche-lourds-ligne]").evaluateAll((ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim()));
let l = await lignes();
check("Maj+I, W ouvre le Contrôle sur la section ; au total : Chaise (6 × 3 = 18) puis le groupe (12 × 1)", l.length === 2 && /^1 ?Chaise \(composant\) ?6 × 3 ?18$/.test(l[0]) && /^2 ?.+\(groupe\) ?12 × 1 ?12$/.test(l[1]), JSON.stringify(l));
check("résumé : 2 objets, 30 faces dans le dessin", ((await section.locator("[data-planche-lourds-resume]").textContent()) ?? "").startsWith("Les 2 premiers sur 2 objets · 30 faces dans le dessin."), (await section.locator("[data-planche-lourds-resume]").textContent()) ?? "");
await section.locator("[data-planche-lourds-ordre='definition']").click();
await page.waitForTimeout(150);
l = await lignes();
check("« par définition » : le groupe (12) passe devant la Chaise (6)", /\(groupe\)/.test(l[0]) && /Chaise/.test(l[1]), JSON.stringify(l));
await section.locator("[data-planche-lourds-ordre='total']").click();
check("le classement ne modifie rien", (await pas()) === pas0);
await panneau.screenshot({ path: `${OUT}/1-classement-panneau.png` });

// --- Un toucher sur la ligne Chaise : ses 3 occurrences sélectionnées et cadrées -----------------------------------------------
await section.locator("[data-planche-lourds-ligne]").first().click();
await page.waitForTimeout(300);
const sel = await page.evaluate(() => { const m = window.fadiPlanche.modele(); return window.fadiPlanche.selection().map((id) => m.definitions[m.racine.occurrences[id]?.definition]?.nom); });
check("un toucher : les 3 occurrences de Chaise sélectionnées", sel.length === 3 && sel.every((n) => n === "Chaise"), JSON.stringify(sel));
check("ligne surlignée et note « 3 occurrence(s) sélectionnée(s) et cadrée(s) »", (await section.locator("[data-planche-lourds-ligne][aria-selected='true']").count()) === 1 && ((await panneau.locator("[data-planche-controle-note]").textContent()) ?? "").includes("3 occurrence(s) sélectionnée(s) et cadrée(s)"));
await page.screenshot({ path: `${OUT}/2-ligne-choisie.png` });

// --- « Réduire le maillage » sur la ligne choisie : panneau du cas 4 sur un objet Chaise --------------------------------------
await section.locator("[data-planche-lourds-reduire]").click();
await page.locator("[data-planche-reduire]").waitFor();
const cible = await page.evaluate(() => { const m = window.fadiPlanche.modele(); return window.fadiPlanche.selection().map((id) => m.definitions[m.racine.occurrences[id]?.definition]?.nom); });
check("« Réduire le maillage » ouvre le panneau du cas 4 sur une occurrence de Chaise", (await page.evaluate(() => window.fadiPlanche.panneau())) === "reduire-maillage" && cible.length === 1 && cible[0] === "Chaise", JSON.stringify(cible));
check("la réduction n'est pas encore appliquée (rien n'est modifié)", (await pas()) === pas0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette objets les plus lourds : tous les contrôles passent.");
