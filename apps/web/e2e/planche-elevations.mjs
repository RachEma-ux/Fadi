/**
 * Recette « Élévations développées cotées » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 8 :
 * D5-F6-032 ; maquettes `cas-4/maquettes/c1-etape-8a-choisir-murs.png` et `c1-etape-8b-elevation-feuille.png`) :
 * - un mur en L et deux caissons posés contre son nu intérieur, l'un numéroté (« C.01 »), l'autre sans numéro ;
 * - la commande (Ctrl+Maj+Espace, Maj+B, N) ouvre le panneau ; un clic sur le mur le choisit ; côté intérieur, profondeur
 *   0,05 m par défaut ; caissons comptés (1 numéroté, 1 sans numéro signalé) ; hauteurs depuis le pied du mur (sans niveau) ;
 * - Aperçu : la vue déroulée cotée au millimètre ; « Poser sur une feuille » crée la feuille et sa fenêtre en un pas ;
 *   Annuler revient ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-elevations node apps/web/e2e/planche-elevations.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-elevations";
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
await inscrireDansLaPage(page, `elevations-${Date.now()}@example.com`, "planche-elevations-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const cliquer = async (q) => {
  const e = await pointVisiblePlanche(page, q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};

// --- Mur en L (4 m puis 3 m), épaisseur 0,20 à l'axe ---------------------------------------------------------------------
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.4;
const cy = boite.y + boite.height * 0.6;
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
await page.keyboard.press("Escape");
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 120, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("4");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.mouse.move(cx + 120, cy + 120, { steps: 6 });
await page.keyboard.press("ArrowLeft");
await page.keyboard.type("3");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
const [mur] = Object.values((await modele()).annotations.murs);
const [a0, a1, a2] = mur.axe;
// Côté intérieur du L : vers le second segment. Premier segment le long de x.
const sx = Math.sign(a1.x - a0.x);
const sy = Math.sign(a2.y - a1.y);
const nuY = a0.y + sy * 0.1;

// --- Deux caissons de 0,60 × 0,60 × 0,80 contre le nu intérieur du premier segment ------------------------------------
await page.keyboard.press("Escape");
const caisson = async (debut) => {
  const libres = new Set(Object.keys((await modele()).racine.faces));
  await vue.focus();
  await page.keyboard.press("r");
  const coin = { x: a0.x + sx * debut, y: nuY, z: 0 };
  await cliquer(coin);
  const e = await pointVisiblePlanche(page, { x: coin.x + sx * 0.6, y: coin.y + sy * 0.6, z: 0 });
  await page.mouse.move(e.x, e.y, { steps: 6 });
  await saisir("0,6;0,6");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n + 1, libres.size);
  await page.keyboard.press("p");
  await cliquer({ x: coin.x + sx * 0.3, y: coin.y + sy * 0.3, z: 0 });
  await saisir("0,8");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n + 6, libres.size);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  const m = await modele();
  const ids = [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)];
  await page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
  const avant = Object.keys(m.racine.occurrences).length;
  await vue.focus();
  await page.keyboard.press("Control+g");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n + 1, avant);
  const apres = await modele();
  return Object.keys(apres.racine.occurrences).find((id) => !(id in m.racine.occurrences));
};
const c1 = await caisson(1);
// Le premier caisson reçoit son numéro (comme la numérotation en série l'écrit) dans Info entité.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), c1);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await info.locator("[data-planche-info-occurrence]").fill("C.01 Bas évier");
await page.waitForFunction((id) => window.fadiPlanche.modele().racine.occurrences[id]?.nom === "C.01 Bas évier", c1);
await page.locator("[data-planche-panneau='info-entite'] .canevas-fermer").evaluate((b) => b.click());
const c2 = await caisson(0.2);
check("mur en L et deux caissons groupés contre son nu", !!c1 && !!c2 && Object.keys((await modele()).racine.occurrences).length === 3);

// --- Commande et panneau ------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='elevations']").waitFor();
await page.keyboard.press("n");
const panneau = page.locator("[data-planche-panneau='elevations']");
await panneau.waitFor();
check("Ctrl+Maj+Espace, Maj+B, N ouvre le panneau, liste vide, profondeur 0,05 par défaut", (await panneau.locator("[data-planche-elevations]").getAttribute("data-planche-elevations")) === "0" && (await panneau.locator("[data-planche-elevation-champ='profondeur']").inputValue()) === "0,05");
// Un clic sur le mur (outil Sélectionner) le choisit.
await vue.focus();
await page.keyboard.press("Space");
await cliquer({ x: a0.x + sx * 3.2, y: a0.y, z: 2.5 });
await page.waitForFunction(() => document.querySelector("[data-planche-elevations]")?.getAttribute("data-planche-elevations") === "1");
const total = Number(await panneau.locator("[data-planche-elevation-total]").getAttribute("data-planche-elevation-total"));
check("le mur cliqué rejoint la liste ; longueur déroulée du nu intérieur (3,90 + 2,90 m)", total === 6800, String(total));
check("caissons : 1 numéroté (C.01), 1 sans numéro signalé", (await panneau.locator("[data-planche-elevation-objets]").getAttribute("data-planche-elevation-objets")) === "1/1" && ((await panneau.locator("[data-planche-elevation-objets]").textContent()) ?? "").includes("C.01") && (await panneau.locator("[data-planche-elevation-sans-numero]").count()) === 1);
check("hauteurs depuis le pied du mur, sans niveau rattaché (dit)", (await panneau.locator("[data-planche-elevation-reference]").getAttribute("data-planche-elevation-reference")) === "pied");
await panneau.locator("[data-planche-elevation-champ='profondeur']").fill("abc");
check("profondeur illisible : signalée, pose impossible", (await panneau.locator("[data-planche-elevation-erreur]").count()) === 1 && (await panneau.locator("[data-planche-elevation-poser]").isDisabled()));
await panneau.locator("[data-planche-elevation-champ='profondeur']").fill("0,05");
await panneau.locator("[data-planche-elevation-apercu-bouton]").click();
await panneau.locator("[data-planche-elevation-apercu]").waitFor();
const svg = decodeURIComponent(((await panneau.locator("[data-planche-elevation-apercu]").getAttribute("src")) ?? "").replace(/^data:image\/svg\+xml;charset=utf-8,/, "")).replace(/\u202f/g, " ");
const attendus = ["6 800", "3 900", "2 900", "600", "C.01", "sans n°", "pied du mur"];
check("aperçu : déroulé coté au mm en chaîne, par pan (3 900, 2 900) et au total (6 800), numéro C.01, « sans n° », pied du mur", attendus.every((x) => svg.includes(x)), attendus.filter((x) => !svg.includes(x)).join(" | "));
await panneau.screenshot({ path: `${OUT}/1-panneau-elevations.png` });
await page.screenshot({ path: `${OUT}/2-planche.png` });

// --- Poser sur une feuille : feuille et fenêtre en un pas ; Annuler revient ------------------------------------------------
const pas0 = await pas();
await panneau.locator("[data-planche-elevation-poser]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
const [feuille] = Object.values((await modele()).annotations.feuilles);
const w = feuille.fenetres[0];
check("posée : nouvelle feuille, une fenêtre d'élévation E1 (mur, côté, profondeur 0,05), en un pas", (await pas()) === pas0 + 1 && feuille.fenetres.length === 1 && w.elevation?.nom === "E1" && w.elevation.murs.length === 1 && w.elevation.profondeur === 0.05 && w.echelle === 20, JSON.stringify(w));
check("note de pose ; nom suivant proposé (E2)", (await panneau.locator("[data-planche-elevation-note]").count()) === 1 && (await panneau.locator("[data-planche-elevation-champ='nom']").inputValue()) === "E2");
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 0);
check("Annuler : la feuille et sa fenêtre disparaissent", true);
await page.locator("[data-planche-retablir]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des élévations développées : tous les contrôles passent.");
