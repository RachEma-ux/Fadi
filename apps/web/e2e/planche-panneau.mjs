/**
 * Recette « Panneau » de la Planche (famille F08, lot 0 ; maquettes `analyses/familles/F08-Bois-agencement/maquettes/
 * f08-lot0a`, `0b`, `0c`) :
 * - Ctrl+Maj+Espace, Maj+B, 1 choisit l'outil Panneau ; la famille Bâtiment liste aussi « Déclarer en panneau » (2) ;
 * - épaisseur tapée, trois clics : panneau posé en un pas, fil le long de la longueur et verrouillé ;
 * - Info entité : dimensions en mm, chant L1 posé, cote de débit et formule, fil tourné ; un pas par changement ;
 * - repères dans la vue (fil, chant) ; Déclarer en panneau sur un panneau déjà déclaré : refus nommé ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-panneau node apps/web/e2e/planche-panneau.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-panneau";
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
await inscrireDansLaPage(page, `panneau-${Date.now()}@example.com`, "planche-panneau-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const panneaux = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().definitions).filter((d) => d.panneau).map((d) => ({ id: d.id, ...d.panneau })));
const vue = page.locator("[data-planche-vue]");
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, { ...p, z: 0 });
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};

// --- Porte Bâtiment : 1 Panneau, 2 Déclarer en panneau -----------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:panneau']").waitFor();
const ligneOutil = (await page.locator("[data-planche-deux-temps-commande='outil:panneau']").textContent()) ?? "";
const ligneCommande = (await page.locator("[data-planche-deux-temps-commande='declarer-panneau']").textContent()) ?? "";
check("famille Bâtiment : Panneau (1) et Déclarer en panneau (2) listés", ligneOutil.includes("Panneau") && ligneCommande.includes("Déclarer en panneau"), `${ligneOutil} | ${ligneCommande}`);
await page.screenshot({ path: `${OUT}/1-porte-batiment.png` });
await page.keyboard.press("1");
await page.waitForFunction(() => window.fadiPlanche.outil() === "panneau");
check("Ctrl+Maj+Espace, Maj+B, 1 choisit l'outil Panneau", true);

// --- Pose : épaisseur 0,019 puis trois clics --------------------------------------------------------------------------
await vue.focus();
await page.keyboard.type("0,019");
await page.keyboard.press("Enter");
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.epaisseur === 0.019);
check("épaisseur tapée : 0,019", true);
const pas0 = await pas();
await cliquer({ x: 0, y: 0 });
await cliquer({ x: 0.8, y: 0 });
await cliquer({ x: 0.8, y: 0.4 });
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().definitions).some((d) => d.panneau));
let [p] = await panneaux();
check(
  "troisième clic : panneau posé en un pas, 19 mm, fil le long de la longueur et verrouillé, sans chant",
  (await pas()) === pas0 + 1 && Math.abs(p.epaisseur - 0.019) < 1e-9 && p.longueur > 0.5 && p.largeur > 0.2 && p.fil === "longueur" && p.filVerrouille === true && Object.keys(p.chants).length === 0,
  JSON.stringify(p),
);
check("l'outil reste actif et garde l'épaisseur", (await page.evaluate(() => window.fadiPlanche.outil())) === "panneau" && (await page.evaluate(() => window.fadiPlanche.etatOutil()?.epaisseur)) === 0.019);
await page.screenshot({ path: `${OUT}/2-panneau-pose.png` });

// --- Info entité ----------------------------------------------------------------------------------------------------------
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
const occ = await page.evaluate((def) => Object.values(window.fadiPlanche.modele().racine.occurrences).find((o) => o.definition === def)?.id, p.id);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), occ);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "panneau");
await info.locator("[data-planche-info-panneau]").waitFor();
check(
  "Info entité : pièce panneau, épaisseur 19,0 mm, fil le long de la longueur, verrouillé",
  (await info.locator("[data-planche-info-panneau-cote='epaisseur']").inputValue()) === "19,0" &&
    (await info.locator("[data-planche-info-panneau-fil]").getAttribute("data-planche-info-panneau-fil")) === "longueur" &&
    (await info.locator("[data-planche-info-panneau-fil]").getAttribute("data-planche-info-panneau-fil-verrouille")) === "true",
);
const pas1 = await pas();
const chant = info.locator("[data-planche-info-panneau-chant-epaisseur='L1']");
await chant.fill("2");
await chant.press("Enter");
await page.waitForFunction((def) => window.fadiPlanche.modele().definitions[def].panneau.chants.L1?.epaisseur === 0.002, p.id);
[p] = await panneaux();
const debitLargeur = Number(await info.locator("[data-planche-info-panneau-debit-largeur]").getAttribute("data-planche-info-panneau-debit-largeur"));
check("chant avant (L1) 2 mm : un pas, cote de débit = largeur − 2 mm", (await pas()) === pas1 + 1 && Math.abs(debitLargeur - (p.largeur - 0.002)) < 1e-9, String(debitLargeur));
check("formule de la cote de débit affichée", ((await info.locator("[data-planche-info-panneau-formule]").textContent()) ?? "").includes("− 2,0 − 0,0 ="));
await page.waitForFunction(() => window.fadiPlanche.reperesPanneau().fil && window.fadiPlanche.reperesPanneau().chants.includes("L1"));
check("repères dans la vue : fil en tirets et chant L1 marqué", true);
await page.screenshot({ path: `${OUT}/3-info-entite-panneau.png` });
await info.locator("[data-planche-info-panneau-tourner]").click();
await page.waitForFunction((def) => window.fadiPlanche.modele().definitions[def].panneau.fil === "largeur", p.id);
check("Tourner de 90° : fil le long de la largeur", true);

// --- Déclarer en panneau : refus d'un panneau déjà déclaré --------------------------------------------------------------
await vue.focus();
const pas2 = await pas();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='declarer-panneau']").waitFor();
await page.keyboard.press("2");
await page.waitForFunction(() => (document.body.textContent ?? "").includes("déjà un panneau"));
check("Déclarer en panneau sur un panneau : refus nommé, rien ne change", (await pas()) === pas2);

// --- Annuler ---------------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((def) => window.fadiPlanche.modele().definitions[def].panneau.fil === "longueur", p.id);
check("Annuler : le fil revient le long de la longueur", true);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette panneau : tout est vert");
