/**
 * Recette « Types de murs en couches » de la Planche (cas 4 du catalogue des extensions, lot C1, suite point 2 :
 * D4-F5-004, D4-F5-123, D4-R-001 ; maquettes `cas-4/maquettes/c1-suite-2a-types-murs.png` et `c1-suite-2b-remplacer-type.png`) :
 * - un mur à quatre couches posé à l'outil Mur ; la commande (Ctrl+Maj+Espace, Maj+B, Y) ouvre le panneau, vide ;
 * - « Depuis le mur sélectionné » crée le type et y rattache le mur, en un pas ;
 * - barre de l'outil Mur : champ Type, qui remplit les couches ; le mur posé porte le type ;
 * - une couche changée : « était », alerte, « Appliquer aux 2 murs » reconstruit les deux murs en un pas ;
 * - nouveau type saisi, dupliquer, supprimer (seulement sans mur) ;
 * - Info entité : « Remplacer le type… », ce qui est gardé, Remplacer en un pas ; Annuler revient ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-types-murs node apps/web/e2e/planche-types-murs.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-types-murs";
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
await inscrireDansLaPage(page, `types-murs-${Date.now()}@example.com`, "planche-types-murs-ci-123", BASE);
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

/** Trace un mur droit de 4 m à l'outil Mur (barre déjà réglée), depuis un point de l'écran. */
const tracer = async (x, y) => {
  const n = (await murs()).length;
  await vue.focus();
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.click(x, y);
  await page.mouse.move(x + 140, y, { steps: 6 });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === k + 1, n);
  return (await murs())[n];
};

// --- Premier mur, quatre couches saisies dans la barre de l'outil Mur ---------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
const barre = page.locator("[data-planche-mur-barre]");
await barre.waitFor();
await barre.locator("[data-planche-mur-champ='couches']").fill("enduit extérieur 0,02 ; brique 0,14 ; isolant 0,10 ; enduit intérieur 0,02");
const w1 = await tracer(boite.x + boite.width * 0.35, boite.y + boite.height * 0.45);
check("mur à quatre couches posé, épaisseur lue 0,28, sans type", w1.couches?.length === 4 && Math.abs(w1.epaisseur - 0.28) < 1e-9 && !w1.type, JSON.stringify({ e: w1.epaisseur, t: w1.type }));
await page.keyboard.press("Escape");

// --- Commande et panneau ----------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='types-murs']").waitFor();
await page.keyboard.press("y");
const panneau = page.locator("[data-planche-panneau='types-murs']");
await panneau.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Y ouvre « Types de murs », vide ; « Depuis le mur sélectionné » attend un mur", (await panneau.locator("[data-planche-types-murs]").getAttribute("data-planche-types-murs")) === "0" && (await panneau.locator("[data-planche-types-murs-action='depuis-mur']").isDisabled()));

// --- Depuis le mur sélectionné ----------------------------------------------------------------------------------------------
await page.evaluate((id) => window.fadiPlanche.choisir([id]), w1.occurrence);
await page.waitForFunction(() => !document.querySelector("[data-planche-types-murs-action='depuis-mur']")?.disabled);
await panneau.locator("[data-planche-types-murs-action='depuis-mur']").click();
check("éditeur prérempli avec les quatre couches du mur", (await panneau.locator("[data-planche-types-murs-couche]").count()) === 4 && (await panneau.locator("[data-planche-types-murs-couche-nom='2']").inputValue()) === "brique");
const pas0 = await pas();
await panneau.locator("[data-planche-types-murs-champ='nom']").fill("Mur ext. brique 28");
await panneau.locator("[data-planche-types-murs-action='appliquer']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.typesMurs ?? {}).length === 1);
const [brique] = Object.values((await modele()).annotations.typesMurs);
check("type créé et mur rattaché, en un pas", (await pas()) === pas0 + 1 && (await murs())[0].type === brique.id && brique.couches.length === 4, JSON.stringify(brique));

// --- Barre de l'outil Mur : champ Type ------------------------------------------------------------------------------------------
await page.evaluate(() => window.fadiPlanche.choisir([]));
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await barre.waitFor();
await barre.locator("[data-planche-mur-champ='type']").selectOption(brique.id);
check("Type choisi dans la barre : couches remplies, épaisseur lue 0,28", (await barre.locator("[data-planche-mur-champ='couches']").inputValue()).includes("brique 0,14") && (await barre.locator("[data-planche-mur-champ='epaisseur']").inputValue()) === "0,28");
const w2 = await tracer(boite.x + boite.width * 0.35, boite.y + boite.height * 0.7);
check("le mur posé porte le type", w2.type === brique.id && w2.couches?.length === 4);
await page.keyboard.press("Escape");
await page.waitForFunction((id) => document.querySelector(`[data-planche-type-mur='${id}'] [data-planche-type-mur-murs]`)?.getAttribute("data-planche-type-mur-murs") === "2", brique.id);
check("liste : 2 murs du type, épaisseur 0,28", (await panneau.locator(`[data-planche-type-mur='${brique.id}'] [data-planche-type-mur-epaisseur]`).getAttribute("data-planche-type-mur-epaisseur")) === "0.28");

// --- Une couche changée pour tous les murs du type ------------------------------------------------------------------------------
await panneau.locator(`[data-planche-type-mur='${brique.id}']`).click();
await panneau.locator("[data-planche-types-murs-couche-epaisseur='2']").fill("0,15");
check("couche changée : « était 0,14 », alerte 2 murs, « Appliquer aux 2 murs »", (await panneau.locator("[data-planche-types-murs-etait='2']").textContent())?.includes("0,14") && (await panneau.locator("[data-planche-types-murs-alerte]").getAttribute("data-planche-types-murs-alerte")) === "2" && ((await panneau.locator("[data-planche-types-murs-action='appliquer']").textContent()) ?? "").includes("2 murs"));
check("épaisseur lue : somme des couches 0,29", (await panneau.locator("[data-planche-types-murs-somme]").getAttribute("data-planche-types-murs-somme")) === "0.29");
await panneau.screenshot({ path: `${OUT}/1-panneau-types-murs.png` });
const pas1 = await pas();
await panneau.locator("[data-planche-types-murs-action='appliquer']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs).every((w) => Math.abs(w.epaisseur - 0.29) < 1e-9));
check("Appliquer : les deux murs reconstruits à 0,29, en un pas ; note", (await pas()) === pas1 + 1 && (await panneau.locator("[data-planche-types-murs-note]").count()) === 1);
await page.screenshot({ path: `${OUT}/2-planche.png` });

// --- Nouveau type, dupliquer, supprimer -------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-types-murs-action='nouveau']").click();
await panneau.locator("[data-planche-types-murs-champ='nom']").fill("Mur béton 30");
await panneau.locator("[data-planche-types-murs-couche-nom='1']").fill("béton");
await panneau.locator("[data-planche-types-murs-couche-epaisseur='1']").fill("0,20");
await panneau.locator("[data-planche-types-murs-action='ajouter-couche']").click();
await panneau.locator("[data-planche-types-murs-couche-nom='2']").fill("isolant");
await panneau.locator("[data-planche-types-murs-couche-epaisseur='2']").fill("0,10");
await panneau.locator("[data-planche-types-murs-action='appliquer']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations.typesMurs).length === 2);
const beton = Object.values((await modele()).annotations.typesMurs).find((x) => x.nom === "Mur béton 30");
check("nouveau type saisi : 2 couches, 0 mur ; Supprimer possible", beton?.couches.length === 2 && !(await panneau.locator("[data-planche-types-murs-action='supprimer']").isDisabled()));
await panneau.locator("[data-planche-types-murs-action='dupliquer']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.typesMurs).some((x) => x.nom === "Mur béton 30 (copie)"));
await panneau.locator("[data-planche-types-murs-action='supprimer']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations.typesMurs).length === 2);
check("dupliquer (« (copie) ») puis supprimer la copie", !Object.values((await modele()).annotations.typesMurs).some((x) => x.nom.includes("copie")));
await panneau.locator(`[data-planche-type-mur='${brique.id}']`).click();
check("un type utilisé ne se supprime pas", await panneau.locator("[data-planche-types-murs-action='supprimer']").isDisabled());

// --- Info entité : remplacer le type ---------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.locator("[data-planche-panneau-icone='info-entite']").click();
// Reconstruits, les murs ont un nouveau groupe : relire celui du premier.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), (await murs()).find((w) => w.id === w1.id).occurrence);
const info = page.locator("[data-planche-panneau='info-entite']");
await info.waitFor();
await deplierInfo(page, "mur");
await info.locator("[data-planche-info-mur-remplacer]").waitFor();
check("Info entité : type du mur montré", (await info.locator("[data-planche-info-mur-type]").getAttribute("data-planche-info-mur-type")) === brique.id);
await info.locator("[data-planche-info-mur-remplacer]").click();
await info.locator("[data-planche-remplacer-type-choix]").selectOption(beton.id);
check("remplacer : nouveau type, épaisseur 0,30 annoncée, gardés listés", (await info.locator("[data-planche-remplacer-type-epaisseur]").getAttribute("data-planche-remplacer-type-epaisseur")) === "0.3" && (await info.locator(".planche-remplacer-oui").count()) === 4);
await info.screenshot({ path: `${OUT}/3-remplacer-type.png` });
const pas2 = await pas();
const axe = (await murs()).find((w) => w.id === w1.id).axe;
await info.locator("[data-planche-remplacer-type-valider]").click();
await page.waitForFunction(([id, t]) => window.fadiPlanche.modele().annotations.murs[id]?.type === t, [w1.id, beton.id]);
const w1b = (await murs()).find((w) => w.id === w1.id);
check("remplacé en un pas : couches du type, axe et côté de référence gardés", (await pas()) === pas2 + 1 && Math.abs(w1b.epaisseur - 0.3) < 1e-9 && JSON.stringify(w1b.axe) === JSON.stringify(axe) && w1b.reference === w1.reference);
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(([id, t]) => window.fadiPlanche.modele().annotations.murs[id]?.type === t, [w1.id, brique.id]);
check("Annuler : le mur reprend son type", true);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des types de murs : tous les contrôles passent.");
