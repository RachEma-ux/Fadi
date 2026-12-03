/**
 * Recette « Réparer un solide ouvert » (famille F06 Réparation et nettoyage, lot 3 ; maquettes
 * `analyses/familles/F06-Reparation/maquettes/f06-lot3a-diagnostic.png` et `f06-lot3b-refus.png`, point 67) :
 * - l'extension « Contrôle et nettoyage » activée ; une boîte de 1 m (Ligne puis Pousser/Tirer) dont la face du dessus est
 *   effacée, plus une arête isolée ; le tout groupé, le groupe seul sélectionné ;
 * - Ctrl+Maj+Espace, Maj+I, O ouvre la vue « Réparer le solide » : 1 trou · 4 arêtes, 1 arête isolée, toutes les cases
 *   cochées, « Après réparation : solide fermé », arêtes en défaut surlignées par motif ; rien n'est modifié ;
 * - « Boucher les trous plans » décochée : la réparation est refusée d'avance (motif restant, bouton grisé) ;
 * - recochée, « Réparer le solide » répare en un pas : le groupe est un solide fermé, le relevé ne compte plus d'objet
 *   non solide ; Ctrl+Z revient en un pas ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reparer-solide node apps/web/e2e/planche-reparer-solide.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reparer-solide";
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
await inscrireDansLaPage(page, `reparer-solide-${Date.now()}@example.com`, "planche-solide-ci-123", BASE);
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

// --- Une boîte de 1 m : carré à la Ligne, poussé de 1 m ------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("l");
await survoler({ x: 0.5, y: 0.5, z: 0 });
for (const p of ["[0;0;0]", "[1;0;0]", "[1;1;0]", "[0;1;0]", "[0;0;0]"]) await saisir(p);
await page.keyboard.press("Escape");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("p");
const centre = await ecran({ x: 0.5, y: 0.5, z: 0 });
await page.mouse.move(centre.x, centre.y, { steps: 4 });
await page.mouse.click(centre.x, centre.y);
await page.mouse.move(centre.x, centre.y - 60, { steps: 6 });
await saisir("1");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6, null, { timeout: 8000 });
await page.keyboard.press("Escape");
// La face du dessus est effacée : un trou de 4 arêtes de bord.
const dessus = await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  return Object.values(c.faces).find((f) => f.exterieur.every((s) => Math.abs(c.sommets[s].position.z - 1) < 1e-6))?.id;
});
await vue.focus();
await page.keyboard.press("Space");
await page.evaluate((f) => window.fadiPlanche.choisir([f]), dessus);
await vue.focus();
await page.keyboard.press("Delete");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 5);
// Une arête isolée, à l'écart de la boîte.
await page.keyboard.press("l");
await survoler({ x: 2, y: 0.5, z: 0 });
for (const p of ["[2;0;0]", "[2;1;0]"]) await saisir(p);
await page.keyboard.press("Escape");
const brut = await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  return { faces: Object.keys(c.faces).length, aretes: Object.keys(c.aretes).length };
});
check("boîte ouverte (5 faces) et arête isolée tracées", brut.faces === 5 && brut.aretes === 13, JSON.stringify(brut));
await page.keyboard.press("Space");
await vue.focus();
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
const groupe = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences)[0]);
await page.evaluate((g) => window.fadiPlanche.choisir([g]), groupe);

// --- Ctrl+Maj+Espace, Maj+I, O : vue « Réparer le solide », diagnostic sans modification -----------------------------------
const pas0 = await pas();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
await page.keyboard.press("o");
const panneau = page.locator("[data-planche-panneau='controle']");
const vueSolide = panneau.locator("[data-planche-solide]");
await vueSolide.locator("[data-planche-solide-diagnostic]").waitFor();
// Maj+Z cadre le dessin à côté du panneau ouvert (captures).
await vue.focus();
await page.keyboard.press("Shift+Z");
await page.waitForTimeout(400);
const texte = async (sel) => ((await vueSolide.locator(sel).first().textContent()) ?? "").trim();
check("Maj+I, O ouvre « Réparer un solide ouvert » sur le groupe sélectionné", (await texte("[data-planche-solide-objet]")).endsWith("(groupe)") && (await page.evaluate(() => window.fadiPlanche.panneau())) === "controle");
check("diagnostic : 1 trou · 4 arêtes, 1 arête isolée, rien d'autre", (await texte("[data-planche-solide-compte='trous']")) === "1 trou(s) · 4 arêtes" && (await texte("[data-planche-solide-compte='isolees']")) === "1" && (await texte("[data-planche-solide-compte='souder']")) === "0" && (await texte("[data-planche-solide-compte='multiples']")) === "0", [await texte("[data-planche-solide-compte='trous']"), await texte("[data-planche-solide-compte='isolees']"), await texte("[data-planche-solide-compte='retournees']")].join(" | "));
check("toutes les cases cochées par défaut", (await vueSolide.locator("[data-planche-solide-case]:checked").count()) === 5);
check("« Après réparation : solide fermé »", (await vueSolide.locator("[data-planche-solide-apres]").getAttribute("data-planche-solide-apres")) === "ferme" && (await texte("[data-planche-solide-apres]")) === "solide fermé");
const surlignes = await page.evaluate(() => window.fadiPlanche.defautsSolide());
check("arêtes en défaut surlignées par motif (4 de bord, 1 isolée)", surlignes?.bords === 4 && surlignes?.isolees === 1, JSON.stringify(surlignes));
check("le diagnostic ne modifie rien", (await pas()) === pas0);
await page.screenshot({ path: `${OUT}/1-diagnostic.png` });
await panneau.screenshot({ path: `${OUT}/1-diagnostic-panneau.png` });

// --- Sans boucher les trous : refus annoncé, rien ne change ------------------------------------------------------------------
await vueSolide.locator("[data-planche-solide-case='trous']").uncheck();
await page.waitForFunction(() => document.querySelector("[data-planche-solide-apres]")?.getAttribute("data-planche-solide-apres") === "ouvert");
const reste = await texte("[data-planche-solide-apres]");
check("case « Boucher les trous » décochée : « reste ouvert : 4 arête(s) de bord »", reste === "reste ouvert : 4 arête(s) de bord", reste);
const reparer = vueSolide.locator("[data-planche-commande='reparer-solide']").first();
check("« Réparer le solide (une annulation) » grisé, refus expliqué", (await reparer.isDisabled()) && (await texte("[data-planche-solide-aide]")) === "Réparation refusée : 4 arête(s) de bord. Rien n'est modifié.", await texte("[data-planche-solide-aide]"));
await panneau.screenshot({ path: `${OUT}/2-refus-panneau.png` });

// --- Réparer en un pas ------------------------------------------------------------------------------------------------------
await vueSolide.locator("[data-planche-solide-case='trous']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-solide-apres]")?.getAttribute("data-planche-solide-apres") === "ferme");
check("bouton « Réparer le solide (une annulation) »", ((await reparer.textContent()) ?? "").includes("Réparer le solide (une annulation)"));
const pas1 = await pas();
await reparer.click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pas1);
await page.waitForFunction(() => document.querySelector("[data-planche-solide-diagnostic]")?.getAttribute("data-planche-solide-diagnostic") === "solide");
const repare = await page.evaluate((g) => {
  const m = window.fadiPlanche.modele();
  const c = m.definitions[m.racine.occurrences[g].definition].contenu;
  return { faces: Object.keys(c.faces).length, aretes: Object.keys(c.aretes).length };
}, groupe);
check("réparé en un pas : 6 faces, 12 arêtes, solide fermé", repare.faces === 6 && repare.aretes === 12, JSON.stringify(repare));
check("le relevé ne compte plus d'objet non solide", (await vueSolide.locator("[data-planche-controle-solides]").getAttribute("data-planche-controle-solides")) === "0");
check("note de réparation", ((await panneau.locator("[data-planche-controle-note]").textContent()) ?? "").startsWith("Solide réparé : 0 soudure(s), 1 trou(s) bouché(s)"), (await panneau.locator("[data-planche-controle-note]").textContent()) ?? "");
await page.screenshot({ path: `${OUT}/3-repare.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((p) => window.fadiPlanche.pas() === p, pas1);
await page.evaluate((g) => window.fadiPlanche.choisir([g]), groupe);
await page.waitForFunction(() => document.querySelector("[data-planche-solide-diagnostic]")?.getAttribute("data-planche-solide-diagnostic") === "ouvert");
check("Ctrl+Z revient en un pas au groupe ouvert", (await texte("[data-planche-solide-compte='trous']")) === "1 trou(s) · 4 arêtes");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette réparer un solide ouvert : tous les contrôles passent.");
