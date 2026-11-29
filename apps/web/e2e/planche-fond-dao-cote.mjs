/**
 * Recette « Préparer un fond DAO : cote choisie, arêtes choisies » (famille F06 Réparation et nettoyage, lot 1 ; maquettes
 * `analyses/familles/F06-Reparation/maquettes/f06-lot1a-cote.png` et `f06-lot1b-aretes-choisies.png`, point 24) :
 * - l'extension « Contrôle et nettoyage » activée ; un rectangle tracé puis groupé, l'objet seul sélectionné ;
 * - Ctrl+Maj+F5 : vue « Préparer un fond DAO » ; « Agit sur tout l'import (4 arêtes) » ; case « Aplatir sur la cote » ;
 * - « Désigner un point » : l'outil de pointage s'active, un clic sur un coin relève sa cote (0 m), l'outil précédent revient ;
 * - cote 0,5 m saisie : 4 traits à aplatir ; Préparer en un pas, tous les sommets du groupe à 0,5 m ;
 * - le groupe ouvert, deux arêtes choisies : « Agit sur les 2 arêtes choisies (sur 4) » et l'aide des arêtes choisies ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-fond-dao-cote node apps/web/e2e/planche-fond-dao-cote.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-fond-dao-cote";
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
await inscrireDansLaPage(page, `fond-dao-cote-${Date.now()}@example.com`, "planche-fond-dao-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");

// --- Extension « Contrôle et nettoyage » ---------------------------------------------------------------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// --- Un rectangle de 4 × 3 m, groupé : il tient lieu d'import ---------------------------------------------------------------
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.4;
const cy = boite.y + boite.height * 0.55;
await vue.focus();
await page.keyboard.press("r");
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("4;3");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
await vue.focus();
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
const groupe = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences)[0]);
await page.evaluate((g) => window.fadiPlanche.choisir([g]), groupe);

// --- Vue « Préparer un fond DAO » ----------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+F5");
const panneau = page.locator("[data-planche-panneau='controle']");
const vueDao = panneau.locator("[data-planche-controle-vue='fond-dao']");
await vueDao.waitFor();
const texte = async (sel) => ((await vueDao.locator(sel).textContent()) ?? "").trim();
check("« Agit sur » : tout l'import, 4 arêtes", (await texte("[data-planche-fond-dao-agit]")).includes("4 arêtes"), await texte("[data-planche-fond-dao-agit]"));
check("case « Aplatir sur la cote », cote 0 m par défaut", (await vueDao.locator("[data-planche-fond-dao-option='aplatir']").locator("..").textContent())?.includes("Aplatir sur la cote") && (await vueDao.locator("[data-planche-fond-dao-cote]").inputValue()) === "0 m");

// --- Désigner un point : la cote d'un coin du rectangle -------------------------------------------------------------------
const coin = await page.evaluate((g) => {
  const m = window.fadiPlanche.modele();
  const occ = m.racine.occurrences[g];
  const s = Object.values(m.definitions[occ.definition].contenu.sommets)[0].position;
  const t = occ.transformation;
  return { x: t[0] * s.x + t[1] * s.y + t[2] * s.z + t[3], y: t[4] * s.x + t[5] * s.y + t[6] * s.z + t[7], z: t[8] * s.x + t[9] * s.y + t[10] * s.z + t[11] };
}, groupe);
await vueDao.locator("[data-planche-commande='designer-cote-fond-dao']").click();
check("« Désigner un point » active l'outil de pointage de la cote", (await page.evaluate(() => window.fadiPlanche.outil())) === "pointage-cote-fond-dao");
const cible = await pointVisiblePlanche(page, coin);
await page.mouse.move(cible.x, cible.y, { steps: 4 });
await page.mouse.click(cible.x, cible.y);
await page.waitForFunction(() => window.fadiPlanche.outil() !== "pointage-cote-fond-dao");
await panneau.locator("[data-planche-controle-note]").waitFor();
check("le clic relève la cote du coin (0 m) et rend l'outil précédent", ((await panneau.locator("[data-planche-controle-note]").textContent()) ?? "").includes("0 m") && (await vueDao.locator("[data-planche-fond-dao-cote]").inputValue()) === "0 m");

// --- Règle d'or : la commande a aussi son raccourci (menu par familles, Échanges : Ctrl+Maj+Espace, Maj+I, H) ----------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
await page.keyboard.press("h");
await page.waitForFunction(() => window.fadiPlanche.outil() === "pointage-cote-fond-dao");
check("Ctrl+Maj+Espace, Maj+I, H active aussi la désignation de la cote", true);
await page.keyboard.press("Escape");
await page.waitForFunction(() => window.fadiPlanche.outil() !== "pointage-cote-fond-dao");

// --- Cote saisie : 0,5 m, puis Préparer en un pas -------------------------------------------------------------------------
await vueDao.locator("[data-planche-fond-dao-cote]").fill("0,5");
await vueDao.locator("[data-planche-fond-dao-cote]").press("Tab");
await page.waitForFunction(() => document.querySelector("[data-planche-fond-dao-aplatis]")?.textContent?.trim() === "4");
check("cote 0,5 m saisie : 4 traits à aplatir annoncés", true);
await panneau.screenshot({ path: `${OUT}/1-cote.png` });
const pas0 = await pas();
await vueDao.locator("[data-planche-commande='preparer-fond-dao']").click();
await page.waitForFunction((p0) => window.fadiPlanche.pas() === p0 + 1, pas0);
const zs = await page.evaluate((g) => {
  const m = window.fadiPlanche.modele();
  return Object.values(m.definitions[m.racine.occurrences[g].definition].contenu.sommets).map((s) => s.position.z);
}, groupe);
check("Préparer : un pas, tous les sommets du groupe à 0,5 m", zs.length === 4 && zs.every((z) => Math.abs(z - 0.5) < 1e-9), JSON.stringify(zs));

// --- Groupe ouvert, deux arêtes choisies -------------------------------------------------------------------------------------
const centre = await page.evaluate((g) => {
  const m = window.fadiPlanche.modele();
  const occ = m.racine.occurrences[g];
  const ps = Object.values(m.definitions[occ.definition].contenu.sommets).map((s) => s.position);
  const c = ps.reduce((a, p) => ({ x: a.x + p.x / ps.length, y: a.y + p.y / ps.length, z: a.z + p.z / ps.length }), { x: 0, y: 0, z: 0 });
  const t = occ.transformation;
  return { x: c.x + t[3], y: c.y + t[7], z: c.z + t[11] };
}, groupe);
const pc = await pointVisiblePlanche(page, centre);
await page.mouse.dblclick(pc.x, pc.y);
await page.waitForFunction((g) => window.fadiPlanche.dans() === g, groupe);
const deux = await page.evaluate((g) => {
  const m = window.fadiPlanche.modele();
  return Object.keys(m.definitions[m.racine.occurrences[g].definition].contenu.aretes).slice(0, 2);
}, groupe);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), deux);
await page.waitForFunction(() => (document.querySelector("[data-planche-fond-dao-agit]")?.textContent ?? "").includes("2 arêtes choisies"));
check("groupe ouvert, deux arêtes choisies : « Agit sur les 2 arêtes choisies (sur 4) »", (await texte("[data-planche-fond-dao-agit]")).includes("sur 4"), await texte("[data-planche-fond-dao-agit]"));
check("aide des arêtes choisies affichée", (await texte("[data-planche-fond-dao-aide]")).startsWith("Seules les arêtes choisies bougent"));
await panneau.screenshot({ path: `${OUT}/2-aretes-choisies.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette fond DAO, cote et arêtes choisies : tous les contrôles passent.");
