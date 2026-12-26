/**
 * Recette « Cote d'altitude posée à la main » de la Planche (IFC-GEO, suites) : elle lit le ±0,00 du projet, avec son
 * système vertical et son statut, à chaque dessin.
 * - ±0,00 non déclaré : « altitude non évaluée », jamais 0 ni « NGF » ;
 * - 42,84 m, EGM2008, estimé : la cote le dit, dans la vue et dans Info entité ;
 * - statut puis système changés : la cote suit sans être reposée ; système effacé : « système non évalué » ;
 * - après rechargement, la même cote ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-cote-altitude node apps/web/e2e/planche-cote-altitude.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-cote-altitude";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `cote-altitude-${Date.now()}@example.com`, "planche-cote-altitude-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const ouvrir = async () => {
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
await ouvrir();
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="emplacement"]').click();
await page.locator("[data-planche-panneau-icone='emplacement']").waitFor({ state: "attached" });
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// --- Une cote d'altitude posée au plan z = 0 (à gauche des panneaux) ---------------------------------------------------
await page.locator("[data-planche-plus]").click();
await page.locator('[data-planche-grille] [data-planche-outil="cotation"]').click();
await page.locator("[data-planche-option-valeur='genre:niveau']").click();
await page.locator("[data-planche-option-valeur='reference:ngf']").click();
for (const p of [{ x: -4, y: 0, z: 0 }, { x: -5, y: 1, z: 0 }]) {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
}
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cotes ?? {}).length === 1);
await page.keyboard.press("Space");
const etiquette = page.locator(".planche-etiquette-cote").first();
const attendre = (texte) => attendu(page.waitForFunction((x) => document.querySelector(".planche-etiquette-cote")?.textContent?.trim() === x, texte, { timeout: 5000 }), `étiquette de cote « ${texte} »`);
const dit = async (quoi, texte) => {
  await attendre(texte);
  const lu = ((await etiquette.textContent()) ?? "").trim();
  check(quoi, lu === texte, lu);
};
await dit("±0,00 non déclaré : la cote est « non évaluée »", "altitude non évaluée");

// --- ±0,00 du projet : valeur, système, statut ----------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='emplacement']").click();
await page.locator("[data-planche-zero] summary").click();
await page.locator("[data-planche-zero-valeur]").click();
await page.locator("[data-planche-zero-saisie]").fill("42,84");
await page.locator("[data-planche-zero-saisie]").press("Enter");
await page.locator("[data-planche-zero='42.84']").waitFor();
await dit("altitude seule : le système et le statut manquants sont dits", "+42,84 (système non évalué)");
const systeme = async (s) => {
  await page.locator("[data-planche-zero-systeme]").fill(s);
  await page.locator("[data-planche-zero-systeme]").press("Enter");
};
await systeme("EGM2008");
await dit("système déclaré, statut non précisé", "+42,84 EGM2008, statut non précisé");
await page.locator("[data-planche-zero-statut]").selectOption("estimee");
await dit("la cote lit le ±0,00 du projet, son système et son statut", "+42,84 EGM2008, estimé");
await page.screenshot({ path: `${OUT}/cote-altitude.png` });
await page.evaluate(() => window.fadiPlanche.choisir(Object.keys(window.fadiPlanche.modele().annotations.cotes)));
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-info-cote-valeur]");
await info.waitFor();
check("Info entité dit la même chose, en valeur pleine", (await info.innerText()) === "42,84 m EGM2008, estimé", await info.innerText());
await page.screenshot({ path: `${OUT}/cote-altitude-info.png` });
await page.locator("[data-planche-panneau-icone='emplacement']").click();
if (!(await page.locator("[data-planche-zero-systeme]").isVisible())) await page.locator("[data-planche-zero] summary").click();
await page.locator("[data-planche-zero-statut]").selectOption("declaree");
await dit("statut changé : la cote suit sans être reposée", "+42,84 EGM2008, déclaré");
await systeme("");
await dit("système effacé : « système non évalué », le statut reste", "+42,84 (système non évalué, déclaré)");
await systeme("EGM2008");
await dit("système redéclaré", "+42,84 EGM2008, déclaré");
await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" });
await ouvrir();
await etiquette.waitFor();
await dit("après rechargement : la même cote", "+42,84 EGM2008, déclaré");
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`Recette de la cote d'altitude : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette de la cote d'altitude : tous les contrôles passent.");
