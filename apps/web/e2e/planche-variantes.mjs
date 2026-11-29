/**
 * Recette « Variantes nommées » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 5 : D3-F3-027 ; maquettes
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-5a-variantes.png` et `c1-etape-5b-comparer.png`) :
 * - une dalle dans la base ; Ctrl+Maj+Espace, Maj+B, Maj+V ouvre le panneau Variantes (listé dans la famille Bâtiment) ;
 * - « Nouvelle variante depuis l'active » (Maj+B, Maj+N) crée la variante A, active, en un pas ; le sélecteur apparaît dans la vue ;
 * - une dalle dessinée pendant que A est active va dans A : cachée depuis la base, visible dans A ;
 * - « Recopier » remplace la dalle de la base par une copie propre à A (l'original masqué) ;
 * - « Comparer » : colonnes base et A, surface habitable « non évaluée », écart en couleur, export CSV ;
 * - renommer ; « Retenir A dans la base » : aperçu, accord, A versée dans la base ; Annuler la rétablit ;
 *   aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-variantes node apps/web/e2e/planche-variantes.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-variantes";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `variantes-${Date.now()}@example.com`, "planche-variantes-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const faces = () => page.evaluate(() => window.fadiPlanche.facesRendues());
const variantes = async () => Object.values((await modele()).annotations?.variantes ?? {});
const dalles = async () => Object.values((await modele()).annotations?.dalles ?? {});
const vue = page.locator("[data-planche-vue]");
const famille = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
};
/** Pose une dalle rectangulaire au plan z = 0 par l'outil Dalle (Maj+B, F), puis revient à Sélectionner. */
const dalle = async (x, y, l, p) => {
  await famille();
  await page.locator("[data-planche-deux-temps-commande='outil:dalle']").waitFor();
  await page.keyboard.press("f");
  await page.locator("[data-planche-dalle-barre]").waitFor();
  for (const q of [{ x, y }, { x: x + l, y }, { x: x + l, y: y + p }, { x, y: y + p }]) {
    const e = await pointVisiblePlanche(page, { ...q, z: 0 });
    await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
    await page.mouse.move(e.x, e.y, { steps: 3 });
    await page.mouse.click(e.x, e.y);
  }
  await vue.focus();
  await page.keyboard.press("Enter");
};

// --- Une dalle dans la base ---------------------------------------------------------------------------------------------
await dalle(0, 0, 6, 4);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
const [dalleBase] = await dalles();
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.waitForFunction((n) => window.fadiPlanche.facesRendues() >= n, 1);
const facesBase = await faces();
check("une dalle dans la base", !!dalleBase && facesBase > 0, String(facesBase));

// --- Commande Variantes ------------------------------------------------------------------------------------------------
await famille();
const entree = page.locator("[data-planche-deux-temps-commande='variantes']");
await entree.waitFor();
check("famille Bâtiment : la commande Variantes est listée avec sa touche Maj+V", ((await entree.textContent()) ?? "").includes("Variantes"), (await entree.textContent()) ?? "");
await page.keyboard.press("Shift+V");
const panneau = page.locator("[data-planche-variantes]");
await panneau.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Maj+V ouvre le panneau Variantes : aucune variante", (await panneau.getAttribute("data-planche-variantes")) === "0" && (await panneau.locator("[data-planche-variantes-vide]").count()) === 1);
check("Recopier indisponible sans variante active", await panneau.locator("[data-planche-variantes-recopier]").isDisabled());

// --- Nouvelle variante -------------------------------------------------------------------------------------------------
const pas0 = await pas();
check("commandes du panneau : icône et raccourci en bulle", ((await panneau.locator("[data-planche-variantes-nouvelle]").getAttribute("title")) ?? "").includes("Maj+B, Maj+N") && (await panneau.locator("[data-planche-variantes-nouvelle] svg").count()) === 1);
await famille();
await page.locator("[data-planche-deux-temps-commande='nouvelle-variante']").waitFor();
await page.keyboard.press("Shift+N");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.variantes ?? {}).length === 1);
let [a] = await variantes();
check("nouvelle variante A, active, en un pas", a.nom === "A" && a.active === true && (await pas()) === pas0 + 1, JSON.stringify(a));
const selecteur = page.locator("[data-planche-variante]");
await selecteur.waitFor();
check("sélecteur de variante posé dans la vue : Base et A, A choisie", (await selecteur.getAttribute("data-planche-variante")) === a.id && (await selecteur.locator("[data-planche-variante-choix]").count()) === 2);
check("ligne d'état : « Variante A active »", ((await panneau.locator("[data-planche-variante-active]").textContent()) ?? "").includes("Variante A active"));

// --- Dessin dans la variante active ------------------------------------------------------------------------------------
await dalle(10, 0, 3, 3);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 2);
const dalleA = (await dalles()).find((d) => d.id !== dalleBase.id);
[a] = await variantes();
check("la dalle dessinée va dans A", a.propres.includes(dalleA.occurrence) && !a.propres.includes(dalleBase.occurrence), JSON.stringify(a.propres));
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.waitForFunction((n) => window.fadiPlanche.facesRendues() > n, facesBase);
const facesA = await faces();
await page.screenshot({ path: `${OUT}/1-variante-a.png` });
const pas1 = await pas();
await selecteur.locator("[data-planche-variante-choix='base']").click();
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.variantes).some((v) => v.active));
await page.waitForFunction((n) => window.fadiPlanche.facesRendues() === n, facesBase);
check("Base choisie : la dalle de A est cachée, en un pas", (await pas()) === pas1 + 1 && (await faces()) === facesBase, `${await faces()} / ${facesBase}`);
await selecteur.locator(`[data-planche-variante-choix='${a.id}']`).click();
await page.waitForFunction((n) => window.fadiPlanche.facesRendues() === n, facesA);
check("A choisie : la dalle de A revient", (await faces()) === facesA);

// --- Recopier la dalle de la base dans A ------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone]").first().waitFor();
await page.evaluate((id) => window.fadiPlanche.choisir([id]), dalleBase.occurrence);
await page.waitForFunction(() => !document.querySelector("[data-planche-variantes-recopier]")?.disabled);
const pas2 = await pas();
await panneau.locator("[data-planche-variantes-recopier]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations.dalles).length === 3);
[a] = await variantes();
check("Recopier : copie propre à A, dalle de la base masquée, en un pas", (await pas()) === pas2 + 1 && a.masques.includes(dalleBase.occurrence) && a.propres.length === 2, JSON.stringify(a));
check("panneau : A porte 2 objets propres", (await panneau.locator(`[data-planche-variante-ligne='${a.id}'] [data-planche-variante-propres]`).getAttribute("data-planche-variante-propres")) === "2");
await panneau.screenshot({ path: `${OUT}/2-panneau.png` });

// --- Comparer -----------------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-variantes-comparer]").click();
const comparatif = page.locator("[data-planche-variantes-comparatif]");
await comparatif.waitFor();
check(
  "Comparer : base et A, surface habitable « non évaluée »",
  (await comparatif.getAttribute("data-planche-variantes-comparatif")) === "2" && ((await comparatif.locator("[data-planche-comparatif-ligne='shab']").textContent()) ?? "").includes("non évaluée"),
);
await page.screenshot({ path: `${OUT}/3-comparer.png` });
const [telechargement] = await Promise.all([page.waitForEvent("download"), comparatif.locator("[data-planche-variantes-csv]").click()]);
check("export CSV du comparatif", telechargement.suggestedFilename() === "variantes.csv", telechargement.suggestedFilename());
await comparatif.press("Escape");
await comparatif.waitFor({ state: "detached" });

// --- Renommer ----------------------------------------------------------------------------------------------------------
await panneau.locator(`[data-planche-variante-renommer='${a.id}']`).click();
const nom = panneau.locator(`[data-planche-variante-nom='${a.id}']`);
await nom.fill("A · cuisine ouverte");
await nom.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.variantes[id].nom === "A · cuisine ouverte", a.id);
check("renommer : « A · cuisine ouverte »", true);

// --- Retenir dans la base ---------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-variantes-retenir]").click();
const apercu = panneau.locator("[data-planche-variantes-apercu]");
await apercu.waitFor();
check("Retenir : aperçu avant accord, 2 entités propres, 1 objet effacé", ((await apercu.textContent()) ?? "").includes("2 entité(s)") && ((await apercu.textContent()) ?? "").includes("1 objet(s)") && (await variantes()).length === 1, (await apercu.textContent()) ?? "");
const pas3 = await pas();
await apercu.locator("[data-planche-variantes-confirmer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.variantes ?? {}).length === 0);
const m = await modele();
check("Retenir : A versée dans la base en un pas, la dalle masquée effacée", (await pas()) === pas3 + 1 && !m.racine.occurrences[dalleBase.occurrence] && Object.values(m.annotations.dalles).filter((d) => m.racine.occurrences[d.occurrence]).length === 2);
await selecteur.waitFor({ state: "detached" });
check("sans variante : le sélecteur quitte la vue", true);

// --- Annuler -----------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.variantes ?? {}).length === 1);
check("Annuler : la variante revient", (await variantes())[0].nom === "A · cuisine ouverte");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "\nRecette Variantes : tout est conforme." : `\nRecette Variantes : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
