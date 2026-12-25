/**
 * Recette « Plan de vol » de la Planche (cas 4 du catalogue des extensions, lot C2, volet P, étape 1 ; « C2 Note 1 » ;
 * maquettes `cas-4/maquettes/c2/c2-p1a-plan-de-vol.png` et `c2-p1b-apercu.jpg`, accord du 29.11.2026) :
 * - un sol de 6 × 4 m devenu local « Séjour », des murs autour ; aucune porte ;
 * - Ctrl+Maj+Espace, Maj+M, F ouvre le panneau : story-board calculé (Arrivée, Séjour avec niveau, numéro et surface,
 *   Vue d'ensemble), plages de progression, vignettes ; l'entrée est sautée et dite (« aucune porte ») ;
 * - la vue montre la trajectoire et une station numérotée par plan ; glisser une station la déplace (brouillon) ;
 *   glisser une séparation de la frise change la durée ; rien n'est écrit dans la Planche avant « Accepter » ;
 * - Maj+M, J joue l'aperçu : bandeau « Plan i / n », flèche droite = plan suivant, Échap arrête et rend la caméra ;
 * - Accepter : `planDeVol` dans la Planche, en un pas ; Annuler revient ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-plan-de-vol node apps/web/e2e/planche-plan-de-vol.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-plan-de-vol";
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
await inscrireDansLaPage(page, `plan-de-vol-${Date.now()}@example.com`, "planche-plan-de-vol-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const camera = () => page.evaluate(() => window.fadiPlanche.camera());
const vue = page.locator("[data-planche-vue]");
const canevas = page.locator("[data-planche-vue] canvas").first();

// --- Sol de 6 × 4 m, local « Séjour » --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const boite = await canevas.boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.55;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("6;4");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+D");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
const panneauLocaux = page.locator("[data-planche-locaux]");
await panneauLocaux.waitFor();
const local = Object.values((await modele()).annotations.locaux)[0];
await panneauLocaux.locator("[data-planche-local-champ='nom']").fill("Séjour");
await panneauLocaux.locator("[data-planche-local-champ='nom']").press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.locaux[id].nom === "Séjour", local.id);
check("sol de 6 × 4 m devenu local « Séjour »", true);

// --- Commande et panneau --------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
await page.keyboard.press("f");
const panneau = page.locator("[data-planche-panneau='plan-de-vol']");
await panneau.waitFor();
const lignes = panneau.locator("[data-planche-vol-plan]");
await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
const textes = await lignes.allTextContents();
check("Ctrl+Maj+Espace, Maj+M, F : story-board Arrivée, Séjour, Vue d'ensemble", textes[0]?.includes("Arrivée") && textes[1]?.includes("Séjour") && textes[2]?.includes("Vue d'ensemble"), textes.join(" | "));
check("ligne du local : numéro et surface calculée (24,0 m²)", textes[1]?.includes(`local ${local.numero}`) && textes[1]?.includes("24,0 m²"), textes[1]);
check("plages de progression : de 0 % au premier à 100 % au dernier", textes[0]?.includes("0 à ") && textes[2]?.includes("à 100 %"), textes.join(" | "));
check("entrée sautée et dite : aucune porte dans la Planche", ((await panneau.locator("[data-planche-vol-sautes]").textContent()) ?? "").includes("aucune porte"));
check("aucun bouton « Demander à l'assistant » tant que rien ne lui répond", (await panneau.locator("[data-planche-vol-assistant]").count()) === 0);
check("rien n'est écrit dans la Planche avant « Accepter »", (await modele()).annotations?.planDeVol === undefined);
await page.waitForFunction(() => [...document.querySelectorAll(".planche-plan-de-vol-vignette")].every((e) => e.tagName === "IMG"));
check("vignettes calculées depuis la vue", (await panneau.locator("img.planche-plan-de-vol-vignette").count()) === 3);
check("trajectoire et trois stations numérotées dans la vue", (await page.locator("[data-planche-station-vol]").count()) === 3);
check("frise : trois plans et deux séparations", (await page.locator("[data-planche-frise-plan]").count()) === 3 && (await page.locator("[data-planche-frise-separation]").count()) === 2);

// --- Réglages dans la vue : station glissée, séparation de la frise glissée ----------------------------------------------
const station = page.locator("[data-planche-station-vol='2']");
const sb = await station.boundingBox();
await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
await page.mouse.down();
await page.mouse.move(sb.x + sb.width / 2 + 40, sb.y + sb.height / 2 + 20, { steps: 6 });
await page.mouse.up();
await page.waitForFunction(() => document.querySelector("[data-planche-vol-plan='2']")?.classList.contains("est-courant"));
check("station 2 glissée : elle devient le plan courant, sa visée apparaît", (await page.locator("[data-planche-visee-vol='2']").count()) === 1);
const sep = page.locator("[data-planche-frise-separation='1']");
const avant = Number(await sep.getAttribute("aria-valuenow"));
const fb = await sep.boundingBox();
await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
await page.mouse.down();
await page.mouse.move(fb.x + fb.width / 2 + 120, fb.y + fb.height / 2, { steps: 6 });
await page.mouse.up();
await page.waitForFunction((a) => Number(document.querySelector("[data-planche-frise-separation='1']")?.getAttribute("aria-valuenow")) > a, avant);
check("séparation de la frise glissée : le premier plan dure plus longtemps", true);
check("toujours rien dans la Planche (brouillon)", (await modele()).annotations?.planDeVol === undefined);
await page.screenshot({ path: `${OUT}/1-plan-de-vol.png` });

// --- Aperçu : Maj+M, J ; flèche droite ; Échap ---------------------------------------------------------------------------
const camAvant = await camera();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='lire-plan-de-vol']").waitFor();
await page.keyboard.press("j");
await page.locator("[data-planche-bandeau-vol]").waitFor();
// Le bandeau paraît d'abord sur le plan courant du panneau (station 2), puis la lecture part du plan 1 : sous charge, une
// lecture immédiate tombait sur cet état passager (« Plan 2 / 3 »). On attend l'état observable.
const plan1 = await page.waitForFunction(() => document.querySelector("[data-planche-vol-bandeau-plan]")?.textContent?.includes("Plan 1 / 3"), null, { timeout: 15000 }).then(() => true, () => false);
check("Maj+M, J : l'aperçu se joue, bandeau « Plan 1 / 3 »", plan1, (await page.locator("[data-planche-vol-bandeau-plan]").textContent()) ?? "");
await page.keyboard.press("ArrowRight");
await page.waitForFunction(() => document.querySelector("[data-planche-vol-bandeau-plan]")?.textContent?.includes("Plan 2 / 3"));
check("flèche droite : plan suivant (Séjour)", ((await page.locator("[data-planche-vol-bandeau-plan]").textContent()) ?? "").includes("Séjour"));
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/2-apercu.png` });
await page.keyboard.press("Escape");
await page.locator("[data-planche-bandeau-vol]").waitFor({ state: "detached" });
const camApres = await camera();
check("Échap : aperçu arrêté, caméra de travail rendue", JSON.stringify(camApres.position) === JSON.stringify(camAvant.position), `${JSON.stringify(camAvant.position)} / ${JSON.stringify(camApres.position)}`);

// --- Accepter : un pas ; Annuler revient ---------------------------------------------------------------------------------
const pas0 = await pas();
await panneau.locator("[data-planche-commande='accepter-plan-de-vol']").click();
await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
const plan = (await modele()).annotations.planDeVol;
check("Accepter : plan de vol écrit dans la Planche, en un pas", (await pas()) === pas0 + 1 && plan.plans.map((p) => p.nature).join(",") === "arrivee,local,ensemble" && plan.plans[0].duree > plan.plans[2].duree, JSON.stringify(plan.plans.map((p) => p.duree)));
check("le panneau dit le plan accepté", ((await panneau.textContent()) ?? "").includes("Plan de vol accepté"));
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.planDeVol === undefined);
check("Annuler : le plan de vol disparaît de la Planche", true);
await page.locator("[data-planche-retablir]").click();
await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du plan de vol : tous les contrôles passent.");
