/**
 * Recette de la famille F02 « Modification », lot 4 « Pousser/Tirer et Épaissir étendus » (maquettes
 * `f02-lot4a-depouille.png`, `f02-lot4b-multiple-direction.png`, `f02-lot4c-normale-moyenne.png`, validées le
 * 30 novembre 2026, point 80) :
 * - Pousser/Tirer : groupes Dépouille (champ, 0°) et Direction (Normale par défaut) dans la barre d'options ;
 * - dépouille 10°, face 3 × 2 tirée de 1,20 m → dessus rétréci de 1,20 · tan 10°, un pas ; Annuler ;
 * - dépouille 45° → refus motivé (angle maximal 39,8°), rien n'est modifié ;
 * - deux faces sélectionnées, direction Bleu (Z) : aperçu de toutes les faces, 0,80 m → toutes montent, un pas ;
 * - Épaissir : mêmes groupes ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f02-lot4 node apps/web/e2e/planche-f02-lot4.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f02-lot4";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `f02l4-${Date.now()}@example.com`, "planche-f02-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const mesures = page.locator("[data-planche-mesures]");
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const corps = async () => (await page.locator("body").textContent()) ?? "";
const taper = async (texte) => {
  await mesures.fill(texte);
  await mesures.press("Enter");
};
const boucle = async (points) => {
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  for (const p of [...points, points[0]]) await taper(`[${p.map((x) => String(x).replace(".", ",")).join(";")}]`);
  await vue.focus();
  await page.keyboard.press("Escape");
};
const survoler = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 5, e.y - 3, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (p) => {
  const e = await survoler(p);
  await page.mouse.click(e.x, e.y);
};
const pousser = async () => {
  await vue.focus();
  await page.keyboard.press("p");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "pousser-tirer");
};
const depouille = async (texte) => {
  const champ = page.locator("[data-planche-option-champ='depouille']");
  await champ.fill(texte);
  await champ.press("Enter");
  await page.waitForFunction((t) => document.querySelector("[data-planche-option-champ='depouille']")?.value === t, texte);
};
const sommetsZ = (z) =>
  page.evaluate((z) => Object.values(window.fadiPlanche.modele().racine.sommets).map((s) => s.position).filter((p) => Math.abs(p.z - z) < 1e-6).sort((a, b) => a.x - b.x || a.y - b.y), z);

// --- Barre d'options de Pousser/Tirer -------------------------------------------------------------------------------
await boucle([[0, 0, 0], [3, 0, 0], [3, 2, 0], [0, 2, 0]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await pousser();
const champ = page.locator("[data-planche-option-champ='depouille']");
await champ.waitFor();
check("barre d'options : Dépouille (champ, 0 °)", (await champ.inputValue()) === "0" && ((await page.locator("[data-planche-option='depouille']").textContent()) ?? "").includes("°"));
const directions = await page.locator("[data-planche-option='direction'] button").allTextContents();
check("barre d'options : Direction Normale | Rouge (X) | Vert (Y) | Bleu (Z) | Normale moyenne", directions.join("|") === "Normale|Rouge (X)|Vert (Y)|Bleu (Z)|Normale moyenne", directions.join("|"));
check("Normale par défaut", (await page.locator("[data-planche-option-valeur='direction:normale']").getAttribute("aria-pressed")) === "true");

// --- Dépouille 10° ------------------------------------------------------------------------------------------------
await depouille("10");
check("dépouille 10 gardée par l'outil", (await champ.inputValue()) === "10");
await cliquer({ x: 1.5, y: 1, z: 0 });
await survoler({ x: 1.5, y: 1.4, z: 0 });
await page.waitForTimeout(300);
check("consigne : dépouille dite", (await corps()).includes("Dépouille 10° : parois inclinées vers l'intérieur"));
await page.screenshot({ path: `${OUT}/4a-depouille.png` });
const pas0 = await pas();
await taper("1,2");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
const d = 1.2 * Math.tan((10 * Math.PI) / 180);
const haut = await sommetsZ(1.2);
check("1,20 m à 10° : dessus rétréci de 1,20 · tan 10° de chaque côté, un pas", haut.length === 4 && Math.abs(haut[0].x - d) < 1e-6 && Math.abs(haut[3].x - (3 - d)) < 1e-6, JSON.stringify(haut[0]));
check("opération « Pousser/Tirer » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Pousser/Tirer");
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas0);

// --- Refus motivé -----------------------------------------------------------------------------------------------
await pousser();
await depouille("45");
await cliquer({ x: 1.5, y: 1, z: 0 });
await survoler({ x: 1.5, y: 1.4, z: 0 });
const pas1 = await pas();
await taper("1,2");
await page.waitForTimeout(400);
check(
  "dépouille 45° à 1,20 m : refus motivé avec l'angle maximal, rien n'est modifié",
  (await corps()).includes("Dépouille trop forte : à 1,20 m, les parois se croiseraient au-delà de 39,8°. Tapez un angle plus faible.") && (await pas()) === pas1,
);
await page.screenshot({ path: `${OUT}/4c-refus.png` });
await vue.focus();
await page.keyboard.press("Escape");
await depouille("0");

// --- Deux faces selon le bleu (Z) --------------------------------------------------------------------------------
await boucle([[-2.5, 0, 0], [-1.3, 0, 0], [-1.3, 1.2, 0], [-2.5, 1.2, 0]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 2);
await page.evaluate(() => window.fadiPlanche.choisir(Object.keys(window.fadiPlanche.modele().racine.faces)));
await pousser();
await page.locator("[data-planche-option-valeur='direction:z']").click();
await page.waitForFunction(() => document.querySelector("[data-planche-option-valeur='direction:z']")?.getAttribute("aria-pressed") === "true");
check("Direction : Bleu (Z) choisi dans la barre d'options", true);
await cliquer({ x: 1.5, y: 1, z: 0 });
await survoler({ x: 1.5, y: 1.4, z: 0 });
await page.waitForTimeout(300);
const texte = await corps();
check("consigne : 2 faces poussées ensemble, direction imposée bleu (Z)", texte.includes("2 faces poussées ensemble : aperçu de toutes les faces.") && texte.includes("Direction imposée : bleu (Z)."));
await page.screenshot({ path: `${OUT}/4b-multiple-direction.png` });
const pas2 = await pas();
await taper("0,8");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas2);
check("0,80 m selon Z : les deux faces montent, un seul pas", (await sommetsZ(0.8)).length === 8, String((await sommetsZ(0.8)).length));

// --- Épaissir : mêmes groupes ----------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Alt+Shift+J");
await page.waitForFunction(() => window.fadiPlanche.outil() === "epaissir");
await page.locator("[data-planche-option-champ='depouille']").waitFor();
check(
  "Épaissir : Dépouille et Direction, Normale moyenne grisée",
  (await page.locator("[data-planche-option='direction'] button").count()) === 5 && (await page.locator("[data-planche-option-valeur='direction:moyenne']").isDisabled()),
);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette F02 lot 4 : tout est vert");
