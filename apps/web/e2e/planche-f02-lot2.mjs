/**
 * Recette de la famille F02 « Modification », lot 2 « Étirer » (maquettes `f02-lot2a-etirer-deux-plans.png`,
 * `f02-lot2b-etirer-fenetre.png`, `f02-lot2c-etirer-cible.png`, validées le 30 novembre 2026, point 71) :
 * - Ctrl+Maj+Espace, Maj+Q, E choisit Étirer ; panneau avec les trois modes (Entre deux plans par défaut) ;
 * - entre deux plans : deux clics, allongement tapé « 0,6 » → un pas « Étirer », l'extrémité glisse de 0,60 m ;
 * - par fenêtre : fenêtre tracée autour de l'origine, base, cible tapée « [-1;0;0] » → seuls les sommets pris bougent ;
 * - jusqu'à une cible : « 4;2;0 » cale la boîte (X et Y) ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f02-lot2 node apps/web/e2e/planche-f02-lot2.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f02-lot2";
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
await inscrireDansLaPage(page, `f02l2-${Date.now()}@example.com`, "planche-f02-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const mesures = page.locator("[data-planche-mesures]");
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
const corps = async () => (await page.locator("body").textContent()) ?? "";
const taper = async (texte) => {
  await mesures.fill(texte);
  await mesures.press("Enter");
};
const parFamille = async (porte, touche, id) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press(porte);
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(touche);
  await page.waitForFunction((x) => window.fadiPlanche.outil() === x, id);
};
const boucle = async (points) => {
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  for (const p of [...points, points[0]]) await taper(`[${p.map((x) => String(x).replace(".", ",")).join(";")}]`);
  await vue.focus();
  await page.keyboard.press("Escape");
};
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 5, e.y - 3, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
const sommets = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().racine.sommets).map((s) => s.position));
const choisirTout = () => page.evaluate(() => window.fadiPlanche.choisir(Object.keys(window.fadiPlanche.modele().racine.faces)));
const proche = (a, b) => Math.abs(a - b) < 1e-6;

// --- Géométrie : une bande de 8,00 × 1,20 m au sol ------------------------------------------------------------------------
await boucle([[0, 0, 0], [8, 0, 0], [8, 1.2, 0], [0, 1.2, 0]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await choisirTout();

// --- Porte et panneau -------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-deux-temps-commande='outil:etirer']").waitFor();
check("famille Modification : Étirer (E) listé", ((await page.locator("[data-planche-deux-temps-commande='outil:etirer']").textContent()) ?? "").includes("Étirer"));
await page.keyboard.press("e");
await page.waitForFunction(() => window.fadiPlanche.outil() === "etirer");
check("Ctrl+Maj+Espace, Maj+Q, E choisit Étirer", (await outil()) === "etirer");
const panneau = page.locator("[data-planche-panneau='etirer']");
await panneau.waitFor();
check(
  "panneau : trois modes, Entre deux plans par défaut, axe rouge (X)",
  (await panneau.locator("[data-planche-etirer-choix='plans']").isChecked()) &&
    (await panneau.locator("[data-planche-etirer-choix]").count()) === 3 &&
    (await panneau.locator("[data-planche-etirer-axe='x']").count()) === 1,
);
check("barre d'état : consigne du premier plan", (await corps()).includes("Étirer entre deux plans : cliquez le premier plan (flèches : changer d'axe)."));

// --- Entre deux plans -------------------------------------------------------------------------------------------------
await cliquer({ x: 2.2, y: 0.6, z: 0 });
await cliquer({ x: 5.8, y: 0.6, z: 0 });
await page.waitForFunction(() => document.querySelector("[data-planche-etirer-zone]")?.textContent !== "—");
check("deux plans posés : zone affichée", /m$/.test((await panneau.locator("[data-planche-etirer-zone]").textContent()) ?? ""), (await panneau.locator("[data-planche-etirer-zone]").textContent()) ?? "");
await panneau.locator("[data-planche-etirer-allongement]").fill("0,6");
await page.waitForFunction(() => document.querySelector("[data-planche-etirer-longueur]")?.textContent?.includes("8,60"));
check("allongement 0,60 au panneau : longueur 8,00 → 8,60 m", /^8,00\s+8,60 m$/.test(((await panneau.locator("[data-planche-etirer-longueur]").textContent()) ?? "").trim()), (await panneau.locator("[data-planche-etirer-longueur]").textContent()) ?? "");
await page.screenshot({ path: `${OUT}/2a-etirer-deux-plans.png` });
const pas0 = await pas();
// Au téléphone, panneau plié : le bouton d'action reste dans la ligne dès qu'il est utilisable.
const taille = page.viewportSize();
for (const [largeur, hauteur] of [[844, 390], [390, 844]]) {
  await page.setViewportSize({ width: largeur, height: hauteur });
  const plier = panneau.locator("[data-planche-options-plier]");
  if ((await plier.getAttribute("aria-expanded")) === "true") await plier.click();
  const [action, champ, h] = [panneau.locator("[data-planche-etirer-appliquer]"), panneau.locator("[data-planche-etirer-allongement]"), await panneau.evaluate((e) => e.getBoundingClientRect().height)];
  const boite = await action.boundingBox();
  check(`${largeur} × ${hauteur}, plié : « Étirer » s'applique depuis la ligne`, (await action.isVisible()) && boite.height >= 43.9 && !(await champ.isVisible()) && h <= 120, `${JSON.stringify(boite)} ${h}`);
  await page.screenshot({ path: `${OUT}/2a-etirer-plie-${largeur}.png` });
}
await panneau.locator("[data-planche-etirer-appliquer]").click();
await page.setViewportSize(taille);
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
let xs = (await sommets()).map((p) => p.x).sort((a, b) => a - b);
check("bouton Étirer : un pas, extrémité à 8,60 m, origine fixe", proche(xs[0], 0) && proche(xs[xs.length - 1], 8.6), JSON.stringify(xs));
check("opération « Étirer » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Étirer");

// --- Par fenêtre ------------------------------------------------------------------------------------------------------
await choisirTout();
await panneau.locator("[data-planche-etirer-choix='fenetre']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='etirer']")?.getAttribute("data-planche-etirer-mode") === "fenetre");
const coins = await page.evaluate(() => [window.fadiPlanche.versEcran({ x: -0.5, y: -0.4, z: 0 }), window.fadiPlanche.versEcran({ x: 0.5, y: 1.6, z: 0 }), window.fadiPlanche.versEcran({ x: -0.5, y: 1.6, z: 0 }), window.fadiPlanche.versEcran({ x: 0.5, y: -0.4, z: 0 })]);
const bx = await vue.boundingBox();
const xsE = coins.map((c) => c.x);
const ysE = coins.map((c) => c.y);
await page.mouse.move(bx.x + Math.min(...xsE), bx.y + Math.min(...ysE));
await page.mouse.down();
await page.mouse.move(bx.x + (Math.min(...xsE) + Math.max(...xsE)) / 2, bx.y + (Math.min(...ysE) + Math.max(...ysE)) / 2, { steps: 4 });
await page.mouse.move(bx.x + Math.max(...xsE), bx.y + Math.max(...ysE), { steps: 4 });
await page.mouse.up();
await page.waitForFunction(() => document.body.textContent?.includes("Étirer par fenêtre : cliquez le point de base."));
check("fenêtre tracée : consigne du point de base", true);
await cliquer({ x: 0, y: 0, z: 0 });
const pas1 = await pas();
await taper("[-1;0;0]");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
xs = (await sommets()).map((p) => p.x).sort((a, b) => a - b);
check("fenêtre autour de l'origine : seuls les sommets pris bougent (0 → −1,00 m), un pas", proche(xs[0], -1) && proche(xs[1], -1) && proche(xs[2], 8.6) && proche(xs[3], 8.6), JSON.stringify(xs));
await page.screenshot({ path: `${OUT}/2b-etirer-fenetre.png` });

// --- Jusqu'à une cible ------------------------------------------------------------------------------------------------
await choisirTout();
await panneau.locator("[data-planche-etirer-choix='cible']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='etirer']")?.getAttribute("data-planche-etirer-mode") === "cible");
check("mode cible : table des axes avec verrous", (await panneau.locator("[data-planche-etirer-verrou]").count()) === 3);
check("barre d'état : consigne du premier coin", (await corps()).includes("Étirer jusqu'à une cible : cliquez le premier coin de la cible."));
await page.screenshot({ path: `${OUT}/2c-etirer-cible.png` });
const pas2 = await pas();
await taper("4;2;0");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas2);
const ps = await sommets();
check("« 4;2;0 » : boîte calée sur 4,00 × 2,00 m depuis son coin bas", proche(Math.max(...ps.map((p) => p.x)), 3) && proche(Math.max(...ps.map((p) => p.y)), 2) && proche(Math.min(...ps.map((p) => p.x)), -1), JSON.stringify(ps));

// --- Annuler ----------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas2);
check("Annuler : la boîte revient", proche(Math.max(...(await sommets()).map((p) => p.x)), 8.6));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette F02 lot 2 : tout est vert");
