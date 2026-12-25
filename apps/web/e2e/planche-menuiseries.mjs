/**
 * Recette « Tableau des menuiseries » de la Planche (famille F07, lot 2 : D4-F5-008, point 25 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot2a-tableau.png` et `f07-lot2b-csv.png`) :
 * - un mur sans type, une fenêtre F1 et une porte P1 posées à l'outil Baie ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+M ouvre le tableau ; la famille Bâtiment liste la commande ;
 * - une ligne par baie, dans l'ordre des repères (F1, P1), « sans type » et l'épaisseur du mur, totaux par genre ;
 * - filtre par genre ; tri par colonne ; clic sur une ligne : la baie est montrée dans la vue (repère posé), rien n'entre
 *   dans l'historique ;
 * - Sélectionner : le mur hôte est sélectionné ;
 * - Exporter en CSV : BOM, « ; », virgule décimale, filtres appliqués ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-menuiseries node apps/web/e2e/planche-menuiseries.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-menuiseries";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `menuiseries-${Date.now()}@example.com`, "planche-menuiseries-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const vue = page.locator("[data-planche-vue]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.3;
const cy = boite.y + boite.height * 0.6;

// --- Un mur droit de 4 m (0,20 × 2,50, sans type) ---------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 120, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("4");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
let [w] = await murs();

// --- Fenêtre F1 au milieu, porte P1 à 0,30 m du bout (outil Baie) ------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:baie']").waitFor();
await page.keyboard.press("b");
const barre = page.locator("[data-planche-baie-barre]");
await barre.waitFor();
const milieu = await pointVisiblePlanche(page, { x: (w.axe[0].x + w.axe[1].x) / 2, y: (w.axe[0].y + w.axe[1].y) / 2, z: 2.5 });
await page.mouse.move(milieu.x - 20, milieu.y, { steps: 4 });
await page.mouse.move(milieu.x, milieu.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.click(milieu.x, milieu.y);
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
await barre.locator("[data-planche-option-valeur='genre:porte']").click();
await barre.locator("[data-planche-baie-champ='largeur']").fill("0,90");
await barre.locator("[data-planche-baie-champ='hauteur']").fill("2,10");
await barre.locator("[data-planche-baie-champ='allege']").fill("0");
const pres = await pointVisiblePlanche(page, { x: w.axe[0].x + 0.6, y: w.axe[0].y, z: 2.5 });
await vue.focus();
await page.mouse.move(pres.x + 10, pres.y, { steps: 4 });
await page.mouse.move(pres.x, pres.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.keyboard.type("0,30");
await page.keyboard.press("Enter");
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 2);
[w] = await murs();
check("deux baies posées : F1 et P1", w.baies.map((b) => b.id).sort().join(",") === "F1,P1", JSON.stringify(w.baies.map((b) => b.id)));
await page.keyboard.press("Escape");

// --- Commande Ctrl+Maj+Espace, Maj+B, Maj+M --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entree = page.locator("[data-planche-deux-temps-commande='menuiseries']");
await entree.waitFor();
check("famille Bâtiment : « Tableau des menuiseries » listé", ((await entree.textContent()) ?? "").includes("Tableau des menuiseries"), (await entree.textContent()) ?? "");
await page.keyboard.press("Shift+M");
const panneau = page.locator("[data-planche-panneau='menuiseries']");
await panneau.waitFor();
const texteTete = (await panneau.textContent()) ?? "";
check("panneau ouvert : titre et raccourci", texteTete.includes("Tableau des menuiseries") && texteTete.includes("Maj+B, Maj+M"), texteTete.slice(0, 160));
const reperes = () => panneau.locator("[data-planche-menuiseries-ligne]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-menuiseries-ligne")));
check("une ligne par baie, dans l'ordre des repères : F1, P1", (await reperes()).join(",") === "F1,P1", (await reperes()).join(","));
const ligneF1 = (await panneau.locator("[data-planche-menuiseries-ligne='F1']").textContent()) ?? "";
check("ligne F1 : Fenêtre, 1,20 × 1,35, allège 0,95, 2 vantaux, sans type · 0,20", ["Fenêtre", "1,20 × 1,35", "0,95", "sans type", "0,20"].every((x) => ligneF1.includes(x)), ligneF1);
const ligneP1 = (await panneau.locator("[data-planche-menuiseries-ligne='P1']").textContent()) ?? "";
check("ligne P1 : Porte, 0,90 × 2,10, sens lu (main, côté)", ["Porte", "0,90 × 2,10", "côté"].every((x) => ligneP1.includes(x)), ligneP1);
const pied = (await panneau.locator(".planche-menuiseries-pied").textContent()) ?? "";
check("pied : 2 baies, 1 fenêtre(s), 1 porte(s)", pied.includes("2 baie(s)") && pied.includes("1 fenêtre(s)") && pied.includes("1 porte(s)"), pied);
await page.screenshot({ path: `${OUT}/1-tableau.png` });

// --- Tri et filtre ----------------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-menuiseries-trier='dimensions']").click();
check("tri par L × H : P1 (0,90) avant F1 (1,20)", (await reperes()).join(",") === "P1,F1", (await reperes()).join(","));
await panneau.locator("[data-planche-menuiseries-trier='dimensions']").click();
check("second clic : ordre inverse", (await reperes()).join(",") === "F1,P1", (await reperes()).join(","));
await panneau.locator("[data-planche-menuiseries-filtre='genre']").selectOption("porte");
check("filtre Genre = Porte : P1 seule", (await reperes()).join(",") === "P1", (await reperes()).join(","));
await panneau.locator("[data-planche-menuiseries-filtre='genre']").selectOption("*");

// --- Ligne choisie : baie montrée dans la vue, hors historique --------------------------------------------------------------
const pasAvant = await pas();
await panneau.locator("[data-planche-menuiseries-ligne='F1']").click();
await page.locator("[data-planche-baie-montree='F1']").waitFor();
check("clic sur F1 : la baie est montrée dans la vue, ligne marquée", (await panneau.locator("[data-planche-menuiseries-ligne='F1'][aria-selected='true']").count()) === 1);
check("montrer une baie n'entre pas dans l'historique", (await pas()) === pasAvant);
await page.screenshot({ path: `${OUT}/2-baie-montree.png` });

// --- Sélectionner : mur hôte ------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-menuiseries-action='selectionner']").click();
const selection = await page.evaluate(() => window.fadiPlanche.selection());
check("Sélectionner : le mur hôte de F1 est sélectionné", JSON.stringify(selection) === JSON.stringify([w.occurrence]), JSON.stringify(selection));

// --- Export CSV ---------------------------------------------------------------------------------------------------------------
const [telechargement] = await Promise.all([page.waitForEvent("download"), panneau.locator("[data-planche-menuiseries-action='exporter']").click()]);
const chemin = `${OUT}/menuiseries.csv`;
await telechargement.saveAs(chemin);
const csv = readFileSync(chemin, "utf8");
const lignes = csv.replace(/^﻿/, "").trimEnd().split("\r\n");
check("CSV : BOM et en-tête « Repère;Niveau;Genre;Largeur (m) »", csv.startsWith("﻿Repère;Niveau;Genre;Largeur (m)"), lignes[0]);
check("CSV : F1 avec virgule décimale et mur sans type", lignes.some((l) => l.startsWith("F1;;Fenêtre;1,20;1,35;0,95;2;;;") && l.endsWith(";;0,20")), lignes.join(" | "));
check("CSV : trois lignes (en-tête, F1, P1)", lignes.length === 3, String(lignes.length));
check("nom du fichier : menuiseries.csv", telechargement.suggestedFilename() === "menuiseries.csv", telechargement.suggestedFilename());

// --- Fermeture : la baie montrée disparaît ----------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await entree.waitFor();
await page.keyboard.press("Shift+M");
await panneau.waitFor({ state: "detached" });
check("commande à nouveau : panneau fermé, baie montrée effacée", (await page.locator("[data-planche-baie-montree]").count()) === 0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du tableau des menuiseries : tout est conforme.");
