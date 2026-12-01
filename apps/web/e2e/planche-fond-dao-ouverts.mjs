/**
 * Recette « Bouts ouverts et écarts du fond DAO » (famille F06 Réparation et nettoyage, lot 2 ; maquettes
 * `analyses/familles/F06-Reparation/maquettes/f06-lot2a-panneau.png` et `f06-lot2b-vue.png`, point 65) :
 * - l'extension « Contrôle et nettoyage » activée ; un contour de 4 × 3 m tracé à la Ligne, laissé ouvert de 12 mm, plus
 *   un trait isolé ; le tout groupé, l'objet seul sélectionné ;
 * - vue « Préparer un fond DAO » : « Ce qui empêche une face » compte 2 bouts ouverts et 1 écart (de 5 mm à 5 cm),
 *   marqués sur l'import (rouge, orange) ; rien n'est modifié ;
 * - Défaut suivant (Ctrl+Maj+F3) parcourt les points ; sur l'écart, « Souder cet écart » le soude en un pas : le contour
 *   devient une face, l'écart disparaît du relevé ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-fond-dao-ouverts node apps/web/e2e/planche-fond-dao-ouverts.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-fond-dao-ouverts";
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
await inscrireDansLaPage(page, `fond-dao-ouverts-${Date.now()}@example.com`, "planche-fond-dao-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const aretes = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.aretes).length);
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");

// --- Extension « Contrôle et nettoyage » ---------------------------------------------------------------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// --- Un contour de 4 × 3 m à la Ligne, ouvert de 12 mm (le dernier côté fait 2,988 m), et un trait isolé -----------------
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.6;
const ecran = (p) => pointVisiblePlanche(page, p);
const sommets = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.sommets).map((s) => s.position));
/** Un côté de la Ligne en cours : la souris va du dernier point vers `vers` (monde), axe verrouillé, longueur tapée. */
const cote = async (depuis, vers, verrou, longueur) => {
  const a = await ecran(depuis);
  const b = await ecran(vers);
  await page.mouse.move(a.x + (b.x - a.x) * 0.5, a.y + (b.y - a.y) * 0.5, { steps: 6 });
  if (verrou) await page.keyboard.press(verrou);
  const n = await aretes();
  await page.keyboard.type(longueur);
  await page.keyboard.press("Enter");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.aretes).length === k + 1, n, { timeout: 8000 });
};
await vue.focus();
await page.keyboard.press("l");
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
const o = await page.evaluate(() => window.fadiPlanche.etatOutil()?.depart ?? null);
console.log("   départ :", JSON.stringify(o));
const P = (a, b) => ({ x: o.x + a, y: o.y + b, z: o.z });
await cote(P(0, 0), P(4, 0), "ArrowRight", "4");
await cote(P(4, 0), P(4, 3), "ArrowLeft", "3");
await cote(P(4, 3), P(0, 3), "ArrowRight", "4");
await cote(P(0, 3), P(0, 0), "ArrowLeft", "2,988");
await page.keyboard.press("Escape");
// Trait isolé depuis le coin (4, 0) : son autre bout reste ouvert.
const coin = await ecran(P(4, 0));
await page.keyboard.press("l");
await page.mouse.move(coin.x, coin.y, { steps: 4 });
await page.mouse.click(coin.x, coin.y);
await cote(P(4, 0), P(4, -1), "ArrowLeft", "1");
await page.keyboard.press("Escape");
const pts = (await sommets()).map((p) => [+(p.x - o.x).toFixed(4), +(p.y - o.y).toFixed(4)]);
check("contour de 4 × 3 m ouvert de 12 mm et trait isolé tracés", pts.length === 6 && pts.some(([x, y]) => x === 0 && y === 0.012) && pts.some(([x, y]) => x === 4 && y === -1), JSON.stringify(pts));
await page.keyboard.press("Space");
await vue.focus();
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
const groupe = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences)[0]);
await page.evaluate((g) => window.fadiPlanche.choisir([g]), groupe);
const facesDuGroupe = () => page.evaluate((g) => { const m = window.fadiPlanche.modele(); return Object.keys(m.definitions[m.racine.occurrences[g].definition].contenu.faces).length; }, groupe);

// --- Vue « Préparer un fond DAO » : ce qui empêche une face ------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+F5");
const panneau = page.locator("[data-planche-panneau='controle']");
const vueDao = panneau.locator("[data-planche-controle-vue='fond-dao']");
await vueDao.locator("[data-planche-fond-dao-obstacles]").waitFor();
const texte = async (sel) => ((await vueDao.locator(sel).textContent()) ?? "").trim();
const pas0 = await pas();
check("« Ce qui empêche une face » : 1 bout ouvert, 1 écart de 5 mm à 5 cm", (await texte("[data-planche-fond-dao-bouts]")) === "1" && (await texte("[data-planche-fond-dao-ecarts]")) === "1" && (await vueDao.locator("[data-planche-fond-dao-obstacles]").textContent()).includes("Écarts de 5 mm à 5 cm"));
check("le relevé ne modifie rien (aucun pas, aucune face)", (await pas()) === pas0 && (await facesDuGroupe()) === 0);
check("points marqués sur l'import : bout ouvert en rouge, écart en orange", (await page.locator("[data-planche-marque-controle='maquette']").count()) === 1 && (await page.locator("[data-planche-marque-controle='niveau']").count()) === 1);
check("« Parcourir les 2 points » avant le parcours", (await texte("[data-planche-fond-dao-position]")) === "Parcourir les 2 points", await texte("[data-planche-fond-dao-position]"));
await panneau.screenshot({ path: `${OUT}/1-obstacles.png` });

// --- Parcours avec Défaut suivant (Ctrl+Maj+F3) jusqu'à l'écart ------------------------------------------------------------
for (let i = 0; i < 2 && !(await texte("[data-planche-fond-dao-position]")).startsWith("Écart"); i++) {
  await vue.focus();
  await page.keyboard.press("Control+Shift+F3");
  await page.waitForTimeout(200);
}
const position = await texte("[data-planche-fond-dao-position]");
check("Défaut suivant cadre l'écart : « Écart n / 2 · 12 mm entre deux extrémités »", /^Écart [12] \/ 2 · 12 mm entre deux extrémités$/.test(position), position);
check("l'import reste sélectionné pendant le parcours", JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())) === JSON.stringify([groupe]));
await page.screenshot({ path: `${OUT}/2-ecart-cadre.png` });

// --- Souder cet écart : un pas, le contour devient une face ------------------------------------------------------------------
const souder = vueDao.locator("[data-planche-commande='corriger-defaut']");
check("bouton « Souder cet écart » sur l'écart", ((await souder.textContent()) ?? "").includes("Souder cet écart"));
const pas1 = await pas();
await souder.click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pas1);
await page.waitForFunction(() => document.querySelector("[data-planche-fond-dao-ecarts]")?.textContent?.trim() === "0");
check("souder : un pas, le contour fermé devient une face, il reste le bout ouvert", (await facesDuGroupe()) === 1 && (await texte("[data-planche-fond-dao-bouts]")) === "1");
await panneau.screenshot({ path: `${OUT}/3-ecart-soude.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette fond DAO, bouts ouverts et écarts : tous les contrôles passent.");
