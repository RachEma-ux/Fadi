/**
 * Recette « Lire la présentation » de la Planche (cas 4 du catalogue des extensions, lot C2, volet P, étape 3 ; maquettes
 * `C2-Presentation/maquettes/p3/`, point 59 validé le 29.11.2026) :
 * - un sol de 6 × 4 m devenu local « Séjour » ; plan de vol calculé et accepté (Maj+M, F) : trois plans ;
 * - Ctrl+Maj+Espace, Maj+M, A ouvre le lecteur plein écran sur la scène préparée (version complète sur ordinateur) :
 *   plan 1 = nom et chiffres calculés (1 local, 24,0 m²), « Défiler pour visiter », rendu Three.js non vide ;
 * - Suivant, flèche droite, molette, points des plans, Début / Fin : plan 2 « Séjour » avec son étiquette, plan 3
 *   « Vue d'ensemble » ; Échap rend la Planche sans rien y écrire ;
 * - préparation longue : le plein écran est demandé dès la touche, et obtenu ;
 * - écran de téléphone (390 × 844) : version allégée, boutons et points sans texte ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-lecteur-presentation node apps/web/e2e/planche-lecteur-presentation.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-lecteur-presentation";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
// Préparation longue simulée : une fois `__retard` posé, chaque demande part au Worker après ce délai.
await context.addInitScript(() => {
  const envoyer = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (...a) { if (window.__retard) setTimeout(() => envoyer.apply(this, a), window.__retard); else envoyer.apply(this, a); };
});
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `lecteur-presentation-${Date.now()}@example.com`, "planche-lecteur-presentation-ci-123", BASE);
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

// --- Plan de vol accepté ---------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
await page.keyboard.press("f");
const panneauVol = page.locator("[data-planche-panneau='plan-de-vol']");
await panneauVol.waitFor();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
await panneauVol.locator("[data-planche-commande='accepter-plan-de-vol']").click();
await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
check("plan de vol accepté : trois plans", true);

// --- Maj+M, A : lecteur plein écran ----------------------------------------------------------------------------------
const ouvrir = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='lire-presentation']").waitFor();
  await page.keyboard.press("a");
  await page.locator("[data-planche-lecteur='pret']").waitFor();
};
const pas0 = await pas();
// Le navigateur n'accorde le plein écran que quelques secondes après la touche : rien n'est évalué dans la page avant l'ouverture.
await page.evaluate(() => { window.__retard = 6500; });
await ouvrir();
check("plein écran obtenu, même après une préparation de plus de 6 secondes", await page.evaluate(() => !!document.fullscreenElement));
await page.evaluate(() => { window.__retard = 0; });
const lecteur = page.locator("[data-planche-lecteur]");
const fenetre = page.viewportSize();
const cadre = await lecteur.boundingBox();
// Version complète sur ordinateur ; un rendu logiciel lent peut la faire passer à l'allégée après ses deux premières
// secondes (sous 30 images par seconde), ce qui doit alors être dit à l'utilisateur.
const versionOuverte = await lecteur.getAttribute("data-planche-lecteur-version");
const passageDit = versionOuverte === "allegee" && (await page.locator("body").textContent()).includes("Fluidité sous 30 images par seconde");
check("Maj+M, A : lecteur plein écran, version complète sur ordinateur (ou passage à l'allégée dit)", cadre.width === fenetre.width && cadre.height === fenetre.height && (versionOuverte === "complete" || passageDit), JSON.stringify({ cadre, version: versionOuverte }));
const texte = async () => ((await lecteur.textContent()) ?? "").replace(/\s+/g, " ");
const chiffres = ((await lecteur.locator("[data-planche-lecteur-chiffres]").textContent()) ?? "").replace(/[\u202f\u00a0]/g, " ");
check("plan 1 : nom et chiffres calculés, « Défiler pour visiter »", (await lecteur.getAttribute("data-planche-lecteur-plan")) === "1" && chiffres === "1 local · 24,0 m² de locaux · calculé depuis la Planche" && (await texte()).includes("Défiler pour visiter"), chiffres);
await page.waitForTimeout(600);
const couleurs = await page.evaluate(() => {
  const c = document.querySelector(".planche-lecteur-rendu");
  const t = document.createElement("canvas");
  t.width = 64;
  t.height = 40;
  const g = t.getContext("2d");
  g.drawImage(c, 0, 0, 64, 40);
  const d = g.getImageData(0, 0, 64, 40).data;
  const s = new Set();
  for (let i = 0; i < d.length; i += 4) s.add(`${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`);
  return s.size;
});
check("rendu Three.js : le bâtiment est dessiné (image non uniforme)", couleurs > 2, `${couleurs} teintes`);
await page.screenshot({ path: `${OUT}/1-arrivee.png` });

await lecteur.locator("[data-planche-lecteur-suivant]").click();
await page.locator("[data-planche-lecteur-plan='2']").waitFor();
await page.waitForTimeout(1200);
const etiquette = lecteur.locator("[data-planche-lecteur-etiquette='1']");
const titre2 = (await lecteur.locator(".planche-lecteur-scene h2").textContent()) ?? "";
check("Suivant : plan 2 « Séjour », numéro du plan, étiquette du local visible", titre2 === "Séjour" && (await texte()).includes("Plan 2 / 3") && (await etiquette.isVisible()) && ((await etiquette.textContent()) ?? "").replace(/[\u202f\u00a0]/g, " ").includes("Séjour · 24,0 m²"), `${titre2} | ${await etiquette.textContent()}`);
await page.screenshot({ path: `${OUT}/2-sejour.png` });
await page.keyboard.press("ArrowRight");
await page.locator("[data-planche-lecteur-plan='3']").waitFor();
check("flèche droite : plan 3 « Vue d'ensemble », Suivant grisé", ((await lecteur.locator(".planche-lecteur-scene h2").textContent()) ?? "") === "Vue d'ensemble" && (await lecteur.locator("[data-planche-lecteur-suivant]").isDisabled()));
await page.keyboard.press("Home");
await page.locator("[data-planche-lecteur-plan='1']").waitFor();
await page.mouse.move(fenetre.width / 2, fenetre.height / 2);
for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 120);
await page.waitForFunction(() => Number(document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-plan")) >= 2);
check("Début puis molette : la progression avance", true);
await lecteur.locator("[data-planche-lecteur-point='1']").click();
await page.locator("[data-planche-lecteur-plan='1']").waitFor();
check("point du plan 1 : retour à l'arrivée", true);
// Lecture seule : Annuler et Supprimer n'atteignent pas la Planche sous le lecteur.
await page.keyboard.press("Control+z");
await page.keyboard.press("Delete");
await page.waitForTimeout(300);
check("Ctrl+Z et Suppr dans le lecteur : rien n'est annulé ni supprimé dans la Planche", (await pas()) === pas0 && (await lecteur.count()) === 1, `${pas0} → ${await pas()}`);
await page.keyboard.press("Escape");
await lecteur.waitFor({ state: "detached" });
check("Échap : la Planche revient, rien n'y est écrit", (await pas()) === pas0, `${pas0} → ${await pas()}`);

// --- Préférence système : le lecteur passe aux coupes franches sans supprimer la navigation manuelle. ---
await page.emulateMedia({ reducedMotion: "reduce" });
await ouvrir();
await page.locator("[data-planche-lecteur-mouvement='reduit']").waitFor();
await page.locator("[data-planche-lecteur-plan='1']").waitFor();
await lecteur.locator("[data-planche-lecteur-suivant]").click();
await page.locator("[data-planche-lecteur-plan='2']").waitFor();
await page.keyboard.press("End");
await page.locator("[data-planche-lecteur-plan='3']").waitFor();
// Effet rendu (revue Codex de #759) : la caméra réellement posée, relevée à chaque image pendant un geste.
const cameraRendue = () => lecteur.getAttribute("data-planche-lecteur-camera");
const progression = async () => Number(await lecteur.getAttribute("data-planche-lecteur-progression"));
// Franchissement de station (E-16, recette de nuit du 20.12 sur un processeur 2 × plus lent) : une fenêtre fixe de
// 900 ms se refermait avant que la caméra ait bougé. Le relevé est ARMÉ avant le clic (observateur de mutations :
// chaque écriture du témoin est notée) et lu quand l'état observable est atteint : plan voulu affiché, caméra partie
// de sa position initiale, puis immobile depuis 600 ms (fin de l'interpolation ou du saut).
const armerSaut = () => page.evaluate(() => {
  const n = document.querySelector("[data-planche-lecteur]");
  const vues = [n?.getAttribute("data-planche-lecteur-camera")];
  const r = { vues, dernier: performance.now() };
  r.o = new MutationObserver((l) => {
    for (const m of l) {
      const c = m.target.getAttribute("data-planche-lecteur-camera");
      if (c && vues[vues.length - 1] !== c) { vues.push(c); r.dernier = performance.now(); }
    }
  });
  r.o.observe(n, { attributes: true, attributeFilter: ["data-planche-lecteur-camera"] });
  window.__sautLecteur = r;
});
const lireSaut = async (plan) => {
  await page.waitForFunction((p) => {
    const r = window.__sautLecteur;
    return document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-plan") === p
      && r.vues.length > 1 && performance.now() - r.dernier > 600;
  }, plan, { timeout: 20000, polling: 50 }).catch(() => {}); // délai dépassé : le contrôle suivant le dit, relevé à l'appui
  return page.evaluate(() => { const r = window.__sautLecteur; r.o.takeRecords(); r.o.disconnect(); return r.vues; });
};
await page.keyboard.press("Home");
await page.locator("[data-planche-lecteur-plan='1']").waitFor();
await page.waitForFunction(() => Number(document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-progression")) === 0);
const camera1 = await cameraRendue(), progression1 = await progression();
check("témoin de caméra : position et orientation posées après lookAt (revue #759)", /^-?\d+\.\d{3},-?\d+\.\d{3},-?\d+\.\d{3}\|(-?\d\.\d{5},){3}-?\d\.\d{5}$/.test(camera1 ?? ""), camera1 ?? "");
await page.mouse.move(fenetre.width / 2, fenetre.height / 2);
// Revue Codex A de #759 : le relevé est ARMÉ et confirmé AVANT le geste. Un observateur de mutations note chaque
// écriture du témoin (aucune image manquée, même un aller-retour), depuis l'état initial jusqu'à 400 ms après l'effet.
const arme = await page.evaluate(() => {
  const n = document.querySelector("[data-planche-lecteur]");
  if (!n) return null;
  const releve = [n.getAttribute("data-planche-lecteur-camera")];
  const o = new MutationObserver((l) => { for (const m of l) releve.push(m.target.getAttribute("data-planche-lecteur-camera")); });
  o.observe(n, { attributes: true, attributeFilter: ["data-planche-lecteur-camera"] });
  window.__releveLecteur = { o, releve };
  return releve[0];
});
check("relevé du petit défilement armé avant le geste, sur la caméra initiale", arme === camera1, String(arme));
await page.mouse.wheel(0, 40);
await page.waitForFunction((p) => Number(document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-progression")) > p, progression1);
await page.waitForTimeout(400);
// Chaque valeur distincte écrite pendant le geste ; une rotation suivie d'un retour en laisse deux.
const dansLePlan = await page.evaluate(() => { const r = window.__releveLecteur; r.o.takeRecords(); r.o.disconnect(); return [...new Set(r.releve)]; });
check("A6b réduit : petit défilement dans le plan 1, progression modifiée, cadrage rendu fixe (position et orientation)",
  (await lecteur.getAttribute("data-planche-lecteur-plan")) === "1" && (await progression()) > progression1 && dansLePlan.length === 1 && dansLePlan[0] === camera1,
  `${progression1} → ${await progression()} ; ${JSON.stringify(dansLePlan)} / ${camera1}`);
await armerSaut();
await lecteur.locator("[data-planche-lecteur-suivant]").click();
const vuesReduit = await lireSaut("2");
check("A6b réduit : franchissement de station en un seul saut, sans position intermédiaire",
  (await lecteur.getAttribute("data-planche-lecteur-plan")) === "2" && vuesReduit.length === 2 && vuesReduit[0] === camera1 && vuesReduit[1] !== camera1,
  JSON.stringify(vuesReduit));
await page.emulateMedia({ reducedMotion: "no-preference" });
await page.locator("[data-planche-lecteur-mouvement='standard']").waitFor();
await page.keyboard.press("Home");
await page.locator("[data-planche-lecteur-plan='1']").waitFor();
await page.waitForFunction((c) => document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-camera") === c, camera1);
await armerSaut();
await lecteur.locator("[data-planche-lecteur-suivant]").click();
const vuesStandard = await lireSaut("2");
check("témoin sensible : sans préférence, le même franchissement passe par des positions interpolées", vuesStandard.length > 3, String(vuesStandard.length));
await page.emulateMedia({ reducedMotion: "reduce" });
await page.locator("[data-planche-lecteur-mouvement='reduit']").waitFor();
await page.keyboard.press("End");
await page.locator("[data-planche-lecteur-plan='3']").waitFor();
await page.emulateMedia({ reducedMotion: "no-preference" });
await page.locator("[data-planche-lecteur-mouvement='standard']").waitFor();
check("A6b : préférence système modifiable et navigation manuelle conservée", (await lecteur.getAttribute("data-planche-lecteur-plan")) === "3");
await page.keyboard.press("Escape");
await lecteur.waitFor({ state: "detached" });

// --- Téléphone : version allégée ------------------------------------------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
await ouvrir();
await lecteur.locator("[data-planche-lecteur-suivant]").click();
await page.locator("[data-planche-lecteur-plan='2']").waitFor();
await page.waitForTimeout(1200);
check("téléphone : version allégée, boutons et points sans texte", (await lecteur.getAttribute("data-planche-lecteur-version")) === "allegee" && ((await lecteur.locator("[data-planche-lecteur-suivant]").textContent()) ?? "").trim() === "" && ((await lecteur.locator(".planche-lecteur-points").textContent()) ?? "").trim() === "" && (await texte()).includes("allégée"));
await page.screenshot({ path: `${OUT}/3-telephone.png` });
await lecteur.locator("[data-planche-lecteur-quitter]").click();
await lecteur.waitFor({ state: "detached" });
check("Quitter : le lecteur se ferme", true);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
