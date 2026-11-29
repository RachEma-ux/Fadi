/**
 * Recette « Réseaux électriques » de la Planche, lot 0 (famille F21 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot0a-porte-batiment.png` et `f21-lot0b-panneau.png`, point 42 validé le 29.11.2026) :
 * - la porte Bâtiment (Ctrl+Maj+Espace, Maj+B) liste « Nomenclature électrique » en Maj+O ; Maj+O ouvre le panneau ;
 * - onglet Circuits : « Nouveau circuit » crée C1 puis C2 (un pas chacun), câble « non saisi », longueur « non évaluée » ;
 * - Renommer : nom, tableau et câble saisis ; un nom déjà pris est refusé, dit ;
 * - Supprimer retire le circuit ; Annuler le rétablit ; onglets Appareils et Nomenclature vides ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reseaux node apps/web/e2e/planche-reseaux.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reseaux";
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
await inscrireDansLaPage(page, `reseaux-${Date.now()}@example.com`, "planche-reseaux-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const circuits = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.circuits ?? {}));
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");

// --- Porte Bâtiment : la commande et sa touche ----------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entree = page.locator("[data-planche-deux-temps-commande='reseaux-electriques']");
await entree.waitFor();
const texteEntree = ((await entree.textContent()) ?? "").replace(/\s+/g, " ").trim();
check("porte Bâtiment : « Maj+O Nomenclature électrique »", texteEntree === "Maj+O Nomenclature électrique", texteEntree);
await page.keyboard.press("Shift+O");
const panneau = page.locator("[data-planche-panneau='reseaux-electriques']");
await panneau.waitFor();
check("Maj+O ouvre le panneau Réseaux électriques, onglet Circuits", (await panneau.locator("[data-planche-reseaux]").getAttribute("data-planche-reseaux")) === "circuits");
check("titre et raccourci complet dans l'en-tête", ((await panneau.locator("header").textContent()) ?? "").includes("Réseaux électriques") && ((await panneau.locator("[data-planche-panneau-raccourci]").textContent()) ?? "").includes("Maj+O"));

// --- Nouveau circuit : C1 puis C2, un pas chacun --------------------------------------------------------------------------
const pas0 = await pas();
await panneau.locator("[data-planche-reseaux-nouveau]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.circuits ?? {}).length === 1);
await panneau.locator("[data-planche-reseaux-nouveau]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.circuits ?? {}).length === 2);
const noms = (await circuits()).map((c) => c.nom).sort();
check("deux circuits C1 et C2, un pas chacun", JSON.stringify(noms) === '["C1","C2"]' && (await pas()) === pas0 + 2, JSON.stringify(noms));
const ligne1 = panneau.locator("[data-planche-reseaux-circuit]").first();
const cellules = await ligne1.locator("td").allTextContents();
check("câble « non saisi », longueur « non évaluée », 0 appareil", cellules[2] === "non saisi" && cellules[3] === "0" && cellules[4] === "non évaluée", cellules.join(" | "));

// --- Renommer : nom, tableau, câble ; nom pris refusé ---------------------------------------------------------------------
await ligne1.click();
await panneau.locator("[data-planche-reseaux-renommer]").click();
await panneau.locator("[data-planche-reseaux-champ='nom']").fill("C2");
await panneau.locator("[data-planche-reseaux-valider]").click();
check("nom déjà pris : refusé, dit", ((await panneau.locator("[data-planche-reseaux-erreur]").textContent()) ?? "").includes("déjà ce nom"));
await panneau.locator("[data-planche-reseaux-champ='nom']").fill("C1 Prises séjour");
await panneau.locator("[data-planche-reseaux-champ='tableau']").fill("TD rez");
await panneau.locator("[data-planche-reseaux-champ='cable']").fill("3G2,5");
await panneau.locator("[data-planche-reseaux-valider]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.circuits ?? {}).some((c) => c.nom === "C1 Prises séjour"));
const c1 = (await circuits()).find((c) => c.nom === "C1 Prises séjour");
check("renommé : nom, tableau et câble saisis", c1?.tableau === "TD rez" && c1?.cable === "3G2,5", JSON.stringify(c1));
await page.screenshot({ path: `${OUT}/1-panneau-circuits.png` });

// --- Onglets Appareils et Nomenclature (vides au lot 0) -------------------------------------------------------------------
await panneau.locator("[data-planche-reseaux-onglet='appareils']").click();
check("onglet Appareils : aucun appareil posé", ((await panneau.textContent()) ?? "").includes("Aucun appareil posé."));
await panneau.locator("[data-planche-reseaux-onglet='nomenclature']").click();
check("onglet Nomenclature : rien à compter", (await panneau.locator("[data-planche-reseaux-nomenclature]").count()) === 1);
await panneau.locator("[data-planche-reseaux-onglet='circuits']").click();

// --- Supprimer ; Annuler le rétablit --------------------------------------------------------------------------------------
await panneau.locator("[data-planche-reseaux-circuit]").filter({ hasText: "C2" }).click();
await panneau.locator("[data-planche-reseaux-supprimer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.circuits ?? {}).length === 1);
check("Supprimer retire C2", (await circuits()).every((c) => c.nom !== "C2"));
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.circuits ?? {}).length === 2);
check("Annuler rétablit C2", (await circuits()).some((c) => c.nom === "C2"));
await page.screenshot({ path: `${OUT}/2-planche.png` });
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des réseaux électriques (lot 0) : tous les contrôles passent.");
