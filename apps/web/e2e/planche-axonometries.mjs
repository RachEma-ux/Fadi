/**
 * Recette « Vues dérivées », lot D3c (C2, volet D : D7-F11-168 axonométries, D7-F11-134 et D8-F12-081 coupe
 * perspective pochée ; maquette `analyses/familles/C2-Presentation/maquettes/d3/c2-d3c-axo-profils-toiture.png`), dans le
 * panneau Feuilles existant :
 * - boîte 4 × 3 × 2 m, un plan de coupe posé sur la face avant puis reculé (désactivé), une scène en perspective ;
 * - nature « Axonométrie » (réglage de la fenêtre, sans raccourci) : isométrique par défaut, trait caché en tirets,
 *   titre et ligne d'échelle « sur les axes » ; cavalière 60°, rapport 1 ; planométrique, verticales 2/3 ;
 * - nature « Coupe perspective » : scène et plan, tranche en aplat noir puis gris ; titre sans échelle, échelle absente
 *   du cartouche ; le modèle ne change pas ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-axonometries node apps/web/e2e/planche-axonometries.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-axonometries";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `axonometries-${Date.now()}@example.com`, "planche-axonometries-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const cliquer = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};
const ouvrirPanneau = async (id) => {
  if ((await racine.locator(`[data-planche-panneau='${id}']`).count()) === 0) await racine.locator(`[data-planche-panneau-icone='${id}']`).click();
  return racine.locator(`[data-planche-panneau='${id}']`);
};
const champ = async (loc, valeur) => {
  await loc.fill(valeur);
  await loc.press("Enter");
  await page.waitForTimeout(150);
};
const fermer = (id) => page.locator(`[data-planche-panneau='${id}'] .canevas-fermer`).evaluate((b) => b.click());
const nbFaces = async () => Object.keys((await modele()).racine.faces).length;


// --- Boîte 4 × 3 × 2 m ---------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const cadreVue = await page.locator("[data-planche-vue] canvas").boundingBox();
await page.mouse.move(cadreVue.x + cadreVue.width * 0.4, cadreVue.y + cadreVue.height * 0.55, { steps: 4 });
await page.mouse.click(cadreVue.x + cadreVue.width * 0.4, cadreVue.y + cadreVue.height * 0.55);
await page.mouse.move(cadreVue.x + cadreVue.width * 0.4 + 60, cadreVue.y + cadreVue.height * 0.55 + 30, { steps: 4 });
await saisir("4;3");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
const sommets = Object.values((await modele()).racine.sommets).map((v) => v.position);
const xMin = Math.min(...sommets.map((p) => p.x));
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
const yMax = Math.max(...sommets.map((p) => p.y));
const centre = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2 };
await page.keyboard.press("p");
await cliquer({ ...centre, z: 0 });
await saisir("2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
await page.keyboard.press("Space");

// --- Plan de coupe sur une face latérale, reculé d'un mètre, désactivé ----------------------------------------------------------
const pInfo = await ouvrirPanneau("info-entite");
let plan = null;
for (const yFace of [yMin, yMax]) {
  await vue.focus();
  await page.keyboard.press("Shift+K");
  await cliquer({ x: centre.x, y: yFace, z: 1 });
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.plansDeCoupe ?? {}).length === 1);
  await page.keyboard.press("Escape");
  plan = Object.values((await modele()).annotations.plansDeCoupe)[0];
  if (Math.abs(plan.normale.y) > 0.99) break;
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.plansDeCoupe ?? {}).length === 0);
}
await page.evaluate((id) => window.fadiPlanche.choisir([id]), plan.id);
await pInfo.locator("[data-planche-coupe-distance]").waitFor();
const yPlan = plan.normale.y < 0 ? yMin + 1 : yMax - 1;
await champ(pInfo.locator("[data-planche-coupe-distance]"), String(Math.round(plan.normale.y * yPlan * 1000) / 1000).replace(".", ","));
await page.locator("[data-planche-coupe-active]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.plansDeCoupe[id].actif === false, plan.id);
plan = Object.values((await modele()).annotations.plansDeCoupe)[0];
check("plan de coupe vertical à 1 m de la face, côté œil retiré", Math.abs(plan.origine.y - yPlan) < 1e-2, JSON.stringify(plan.origine));
await page.keyboard.press("Escape");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await fermer("info-entite");

// --- Scène en perspective depuis la vue -------------------------------------------------------------------------------------------
await (await ouvrirPanneau("scenes")).locator("[data-planche-scene-ajouter]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 1);
const scene = Object.values((await modele()).annotations.scenes)[0];
check("scène enregistrée depuis la vue, en perspective", scene.projection === "perspective", scene.projection);
await fermer("scenes");

// --- Feuille, fenêtre 1:100 ---------------------------------------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("100");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 100);
const fenetre = async () => Object.values((await modele()).annotations.feuilles)[0].fenetres[0];
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const tirets = (s) => (s.match(/<line [^>]*stroke-dasharray/g) ?? []).length;
const pastille = (v) => panneau.locator(`[data-planche-nature-choix='${v}']`);
const attendreAxo = (cle, valeur) => page.waitForFunction(([k, v]) => JSON.stringify(Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].axo?.[k]) === JSON.stringify(v), [cle, valeur]);

// --- Axonométries -----------------------------------------------------------------------------------------------------------------
await pastille("axonometrie").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === "axonometrie");
let w = await fenetre();
let svg = await apercu();
check("Axonométrie : isométrique par défaut, un pas, champs scène et coupe retirés", w.axo?.genre === "isometrique" && (await panneau.locator("[data-planche-fenetre-champ='scene']").count()) === 0, JSON.stringify(w.axo));
check("isométrique : titre, échelle « sur les axes », arêtes cachées en tirets", svg.includes("Axonométrie isométrique") && svg.includes("1:100 sur les axes") && tirets(svg) >= 3, String(tirets(svg)));
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/1-isometrique.png` });
await panneau.locator("[data-planche-axo-genre='cavaliere']").check();
await attendreAxo("genre", "cavaliere");
check("cavalière : 45°, rapport 0,5 par défaut", (await fenetre()).axo.angle === 45 && (await fenetre()).axo.rapport === 0.5);
await panneau.locator("[data-planche-axo-champ='angle']").selectOption("60");
await attendreAxo("angle", 60);
await panneau.locator("[data-planche-axo-champ='rapport']").selectOption("1");
await attendreAxo("rapport", 1);
svg = await apercu();
check("cavalière 60°, rapport 1 : titre et échelle « sur x et z »", svg.includes("Axonométrie cavalière 60°, rapport 1") && svg.includes("1:100 sur x et z"));
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/2-cavaliere-reglages.png` });
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/3-cavaliere.png` });
await panneau.locator("[data-planche-axo-genre='planometrique']").check();
await attendreAxo("genre", "planometrique");
await panneau.locator("[data-planche-axo-champ='verticales']").selectOption("2/3");
await attendreAxo("reduites", true);
svg = await apercu();
check("planométrique 30°/60°, verticales 2/3 : dit au titre", svg.includes("Axonométrie planométrique 30°/60°, verticales 2/3") && svg.includes("sur le plan"));
await panneau.locator("[data-planche-axo-genre='dimetrique']").check();
await attendreAxo("genre", "dimetrique");
svg = await apercu();
check("dimétrique 7°/42°", svg.includes("Axonométrie dimétrique 7°/42°") && svg.includes("sur y et z"));

// --- Coupe perspective pochée -------------------------------------------------------------------------------------------------------
check("pastille « Coupe perspective » offerte (scène en perspective et plan présents)", await pastille("perspective").isEnabled());
await pastille("perspective").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === "perspective");
w = await fenetre();
svg = await apercu();
check("Coupe perspective : scène et plan choisis, aplat noir par défaut, réglages de l'axonométrie retirés", w.perspective?.scene === scene.id && w.perspective.plan === plan.id && w.perspective.aplat === "noir" && w.axo === undefined, JSON.stringify(w.perspective));
check("tranche coupée en aplat noir, titre sans échelle, échelle absente du cartouche", svg.includes('fill="rgb(0,0,0)" fill-rule="evenodd"') && svg.includes(`Coupe perspective · ${plan.nom}`) && !svg.includes("1:100"), String(svg.length));
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/4-perspective-reglages.png` });
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/5-perspective-noir.png` });
await panneau.locator("[data-planche-perspective-aplat='gris']").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].perspective?.aplat === "gris");
svg = await apercu();
check("aplat gris : la tranche passe en gris", !svg.includes('fill="rgb(0,0,0)" fill-rule="evenodd"') && svg.includes('fill="rgb(217,217,217)" fill-rule="evenodd"'));
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/6-perspective-gris.png` });
await pastille("scene").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === undefined);
w = await fenetre();
check("retour à la Scène : réglages retirés", w.perspective === undefined && w.axo === undefined);
check("le modèle 3D n'a pas changé (6 faces)", Object.keys((await modele()).racine.faces).length === 6);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Vues dérivées » (D3c) : tout est vert.");
