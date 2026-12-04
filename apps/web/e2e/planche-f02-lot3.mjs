/**
 * Recette de la famille F02 « Modification », lot 3 « Copier le long d'un chemin » (maquettes `f02-lot3a-chemin-pas.png`,
 * `f02-lot3b-chemin-nombre.png`, `f02-lot3c-chemin-ajuste.png`, validées le 30 novembre 2026, point 76) :
 * - Ctrl+Maj+Espace, Maj+Q, C choisit l'outil ; panneau (Par pas par défaut, orientation selon le chemin) ;
 * - un carré de géométrie libre sélectionné, clic sur le chemin en L (7,00 m), pas « 1 » au panneau, bouton Copier →
 *   7 copies en groupes, l'original reste libre, un pas ;
 * - par nombre : « 3 » tapé dans Mesures → 2 copies de plus ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f02-lot3 node apps/web/e2e/planche-f02-lot3.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f02-lot3";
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
await inscrireDansLaPage(page, `f02l3-${Date.now()}@example.com`, "planche-f02-ci-123", BASE);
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

const occurrences = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length);
const nbFaces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);

// --- Géométrie : chemin en L (0 ; −1) → (4 ; −1) → (4 ; 2), puis un carré de 0,20 m ---------------------------------------
await vue.focus();
await page.keyboard.press("l");
await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
for (const p of ["[0;-1;0]", "[4;-1;0]", "[4;2;0]"]) await taper(p);
await vue.focus();
await page.keyboard.press("Escape");
await boucle([[0, 0, 0], [0.2, 0, 0], [0.2, 0.2, 0], [0, 0.2, 0]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  const dedans = (s) => c.sommets[s].position.y >= -1e-9;
  const aretes = Object.values(c.aretes).filter((a) => dedans(a.a) && dedans(a.b)).map((a) => a.id);
  window.fadiPlanche.choisir([...Object.keys(c.faces), ...aretes]);
});

// --- Porte et panneau -------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-deux-temps-commande='outil:copier-chemin']").waitFor();
check("famille Modification : Copier le long d'un chemin (C) listé", ((await page.locator("[data-planche-deux-temps-commande='outil:copier-chemin']").textContent()) ?? "").includes("Copier le long d'un chemin"));
await page.keyboard.press("c");
await page.waitForFunction(() => window.fadiPlanche.outil() === "copier-chemin");
check("Ctrl+Maj+Espace, Maj+Q, C choisit l'outil", (await outil()) === "copier-chemin");
const panneau = page.locator("[data-planche-panneau='copier-chemin']");
await panneau.waitFor();
check(
  "panneau : Par pas et orientation selon le chemin par défaut",
  (await panneau.locator("[data-planche-chemin-choix='pas']").isChecked()) && (await panneau.locator("[data-planche-chemin-orientation='chemin']").isChecked()),
);
check("barre d'état : cliquer le chemin", (await corps()).includes("Copier le long d'un chemin : cliquez une arête du chemin (sa chaîne continue) ou une face (son contour)."));

// --- Par pas ----------------------------------------------------------------------------------------------------------
await cliquer({ x: 2, y: -1, z: 0 });
await page.waitForFunction(() => document.querySelector("[data-planche-chemin-longueur]")?.textContent?.includes("7,00 m"));
check("chemin choisi : 7,00 m · 2 arêtes · ouvert", ((await panneau.locator("[data-planche-chemin-longueur]").textContent()) ?? "") === "7,00 m · 2 arêtes · ouvert", (await panneau.locator("[data-planche-chemin-longueur]").textContent()) ?? "");
await panneau.locator("[data-planche-chemin-valeur]").fill("1");
await page.waitForFunction(() => document.querySelector("[data-planche-chemin-copies]")?.getAttribute("data-planche-chemin-copies") === "7");
check("pas 1 : 7 copies en aperçu, reste 0,00 m", ((await panneau.locator("[data-planche-chemin-mesure]").textContent()) ?? "") === "0,00 m");
await page.screenshot({ path: `${OUT}/3a-chemin-pas.png` });
const pas0 = await pas();
await panneau.locator("[data-planche-chemin-appliquer]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
check("la sélection garde l'original (5 éléments)", (await page.evaluate(() => window.fadiPlanche.selection().length)) === 5);
check("bouton Copier : un pas, 7 groupes, l'original reste libre", (await occurrences()) === 7 && (await nbFaces()) === 1, `${await occurrences()} occurrences, ${await nbFaces()} face(s)`);
check("opération « Copier le long d'un chemin » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Copier le long d'un chemin");

// --- Par nombre, saisi dans Mesures -------------------------------------------------------------------------------------
await panneau.locator("[data-planche-chemin-choix='nombre']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='copier-chemin']")?.getAttribute("data-planche-chemin-repartition") === "nombre");
await cliquer({ x: 2.5, y: -1, z: 0 });
await page.waitForFunction(() => document.querySelector("[data-planche-chemin-longueur]")?.textContent?.includes("7,00 m"));
const pas1 = await pas();
await taper("3");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
check("par nombre « 3 » : 2 copies de plus", (await occurrences()) === 9, String(await occurrences()));
await page.screenshot({ path: `${OUT}/3b-chemin-nombre.png` });

// --- Annuler ----------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas1);
check("Annuler : les deux dernières copies disparaissent", (await occurrences()) === 7);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette F02 lot 3 : tout est vert");
