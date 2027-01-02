/**
 * Recette « Points de sauvegarde et variantes parallèles » de la Planche (F19, lot R : extension 2 du catalogue,
 * couverte par #514, #568 et #572 ; recette seulement, aucune interface nouvelle). Elle vérifie la promesse de bout en
 * bout, rechargement de la page compris :
 * - deux points de sauvegarde nommés (jalons « Esquisse » puis « Avant-projet »), chacun figé avec sa propre empreinte ;
 * - une variante dérivée du premier jalon part de son modèle ; ce qu'on y dessine ne touche pas la Planche d'origine
 *   (variantes parallèles) ;
 * - après rechargement de la page : les deux jalons, leurs empreintes et la variante sont toujours listés, la Planche
 *   d'origine est intacte, la consultation du premier jalon rend son modèle, la variante se rouvre avec son dessin ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-points-de-sauvegarde node apps/web/e2e/planche-points-de-sauvegarde.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendrePlancheAffichee, attendu } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-points-de-sauvegarde";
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
await inscrireDansLaPage(page, `sauvegarde-${Date.now()}@example.com`, "planche-sauvegarde-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);

const ouvrirPlanche = async () => {
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
};
await page.goto(`${BASE}/sandbox`);
await ouvrirPlanche();

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const panneau = (id) => racine.locator(`[data-planche-panneau='${id}']`);
const message = async () => (await page.locator("[data-planche-message], .planche-message").first().textContent().catch(() => "")) ?? "";
const definitions = async () => Object.keys((await modele()).definitions).length;
const occurrences = async () => JSON.stringify((await modele()).racine.occurrences);
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};
/** Rectangle de 4 × 3 m à une position de la vue (fractions de la toile), puis tout est groupé (Ctrl+A, Ctrl+G). */
const rectangleGroupe = async (fx, fy) => {
  const faces = Object.keys((await modele()).racine.faces).length;
  await vue.focus();
  await page.keyboard.press("r");
  const b = await page.locator("[data-planche-vue] canvas").boundingBox();
  await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
  await page.mouse.move(b.x + b.width * fx + 60, b.y + b.height * fy + 30, { steps: 4 });
  await saisir("4;3");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length > n, faces);
  await page.keyboard.press("Space");
  await page.keyboard.press("Control+a");
  await page.waitForTimeout(120);
  await page.keyboard.press("Control+g");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
};
const deuxTemps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press(touche);
  await page.waitForTimeout(200);
};
const versions = async () => {
  if ((await panneau("versions-jalons").count()) === 0) await deuxTemps("v");
  await panneau("versions-jalons").waitFor({ timeout: 5000 });
};
const poserJalon = async (nom, attendus) => {
  await versions();
  await racine.locator("[data-planche-versions-poser]").click();
  await page.locator("[data-planche-mesures-jalon]").waitFor({ timeout: 5000 });
  await page.locator("[data-planche-mesures]").fill(nom);
  await page.locator("[data-planche-mesures]").press("Enter");
  await attendu(page.waitForFunction((n) => document.querySelectorAll("[data-planche-versions-jalon]").length === n, attendus, { timeout: 5000 }), "jalon ajouté à la liste");
};
/** Jalons listés : nom et empreinte courte, dans l'ordre du panneau. */
const jalons = () =>
  racine.locator("[data-planche-versions-jalon]").evaluateAll((l) =>
    l.map((x) => ({ id: x.getAttribute("data-planche-versions-jalon"), nom: x.querySelector("b")?.textContent ?? "", empreinte: (x.querySelector("small")?.textContent ?? "").match(/empreinte ([0-9a-f]{4}…[0-9a-f]{4})/)?.[1] ?? null })),
  );
const choisirJalon = async (nom) => {
  await racine.locator("[data-planche-versions-jalon]").filter({ has: page.locator("b", { hasText: nom }) }).locator("button").click();
  await page.waitForTimeout(150);
};
const nomCourant = () => page.locator("[data-planche-menu-ouvrir]").getAttribute("data-planche-nom");
const ouvrirDepuisMenu = async (id) => {
  await page.locator("[data-planche-menu-ouvrir]").click();
  if ((await page.locator(`[data-planche-ouvrir="${id}"]`).count()) === 0) await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir="${id}"]`).click();
  await attendrePlancheAffichee(page, id);
};

// --- Deux points de sauvegarde nommés -------------------------------------------------------------------------------
await rectangleGroupe(0.35, 0.55);
const defsEsquisse = await definitions();
check("un premier objet dessiné", defsEsquisse === 1, String(defsEsquisse));
await poserJalon("Esquisse", 1);
await rectangleGroupe(0.15, 0.3);
check("état courant : un deuxième dessin (deux groupes)", (await definitions()) === 2, String(await definitions()));
await poserJalon("Avant-projet", 2);
const avant = await jalons();
check("deux points de sauvegarde nommés listés", avant.length === 2 && avant.some((j) => j.nom === "Esquisse") && avant.some((j) => j.nom === "Avant-projet"), JSON.stringify(avant));
check("chaque point est figé avec sa propre empreinte", avant.every((j) => j.empreinte) && avant[0].empreinte !== avant[1].empreinte, JSON.stringify(avant.map((j) => j.empreinte)));
const origineModele = await occurrences();
const origineNom = await nomCourant();
await page.screenshot({ path: `${OUT}/r-1-points-de-sauvegarde.png` });

// --- Variante parallèle dérivée du premier point --------------------------------------------------------------------
await choisirJalon("Esquisse");
await racine.locator("[data-planche-versions-deriver]").click();
await attendu(page.waitForFunction((n) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") !== n, origineNom, { timeout: 10000 }), "variante ouverte (nom changé)");
await page.waitForTimeout(800);
await versions();
const origineTexte = (await racine.locator("[data-planche-versions-origine]").textContent().catch(() => "")) ?? "";
check("variante dérivée du point « Esquisse » (origine affichée)", origineTexte.includes("jalon « Esquisse »"), origineTexte);
check("la variante part du modèle du point (un seul groupe)", (await definitions()) === 1, String(await definitions()));
const varianteNom = await nomCourant();
await rectangleGroupe(0.25, 0.8);
const varianteModele = await occurrences();
check("un dessin dans la variante", (await definitions()) === 2 && varianteModele !== origineModele);
await page.screenshot({ path: `${OUT}/r-2-variante.png` });
await versions();
await racine.locator("[data-planche-versions-ouvrir-origine]").click();
await attendu(page.waitForFunction((n) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") === n, origineNom, { timeout: 10000 }), "Planche d'origine rouverte");
await page.waitForTimeout(800);
check("variantes parallèles : la Planche d'origine n'a pas bougé", (await occurrences()) === origineModele);
await versions();
const varianteId = await racine.locator("[data-planche-versions-variante]").first().getAttribute("data-planche-versions-variante").catch(() => null);
check("l'origine liste sa variante, dérivée de « Esquisse »", !!varianteId && ((await racine.locator("[data-planche-versions-variante]").first().textContent()) ?? "").includes("Esquisse"));

// --- Après rechargement de la page -----------------------------------------------------------------------------------
await page.reload();
await ouvrirPlanche();
await attendu(page.waitForFunction((n) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") === n, origineNom, { timeout: 10000 }), "Planche d'origine rouverte une seconde fois");
check("rechargement : la Planche d'origine se rouvre, intacte", (await nomCourant()) === origineNom && (await occurrences()) === origineModele, String(await nomCourant()));
await versions();
await attendu(racine.locator("[data-planche-versions-jalon]").first().waitFor({ timeout: 10000 }), "jalons listés");
const apres = await jalons();
check("rechargement : les deux points de sauvegarde, mêmes noms et mêmes empreintes", JSON.stringify(apres) === JSON.stringify(avant), JSON.stringify(apres));
check("rechargement : la variante est toujours listée", (await racine.locator(`[data-planche-versions-variante="${varianteId}"]`).count()) === 1);
await choisirJalon("Esquisse");
await deuxTemps("g");
await attendu(racine.locator("[data-planche-consultation]").waitFor({ timeout: 5000 }), "consultation du jalon ouverte");
await page.waitForTimeout(400);
const bandeau = (await racine.locator("[data-planche-consultation]").textContent().catch(() => "")) ?? "";
check("rechargement : consulter « Esquisse » rend son modèle (un seul groupe)", bandeau.includes("« Esquisse »") && (await definitions()) === 1, bandeau);
await page.screenshot({ path: `${OUT}/r-3-apres-rechargement.png` });
await deuxTemps("g");
check("fin de consultation : état courant rendu", (await racine.locator("[data-planche-consultation]").count()) === 0 && (await occurrences()) === origineModele);
if (varianteId) await ouvrirDepuisMenu(varianteId);
await attendu(page.waitForFunction((n) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") === n, varianteNom, { timeout: 10000 }), "variante rouverte");
check("rechargement : la variante se rouvre avec son dessin", (await nomCourant()) === varianteNom && (await occurrences()) === varianteModele, `${await nomCourant()} ; ${await definitions()} groupe(s)`);
await versions();
check("rechargement : la variante garde son origine", ((await racine.locator("[data-planche-versions-origine]").textContent().catch(() => "")) ?? "").includes("jalon « Esquisse »"));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
console.log(`message final : ${await message()}`);
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
