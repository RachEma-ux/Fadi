/**
 * Recette « Lire la présentation » de la Planche (cas 4 du catalogue des extensions, lot C2, volet P, étape 3 ; maquettes
 * `C2-Presentation/maquettes/p3/`, point 59 validé le 29.11.2026) :
 * - un sol de 6 × 4 m devenu local « Séjour » ; plan de vol calculé et accepté (Maj+M, F) : trois plans ;
 * - Ctrl+Maj+Espace, Maj+M, A ouvre le lecteur plein écran sur la scène préparée (version complète sur ordinateur) :
 *   plan 1 = nom et chiffres calculés (1 local, 24,0 m²), « Défiler pour visiter », rendu Three.js non vide ;
 * - Suivant, flèche droite, molette, points des plans, Début / Fin : plan 2 « Séjour » avec son étiquette, plan 3
 *   « Vue d'ensemble » ; Échap rend la Planche sans rien y écrire ;
 * - préparation longue : le plein écran est demandé dès la touche, et obtenu ;
 * - une maison importée au nord déclaré : « Façade sud, Porte d'entrée » à l'arrivée, la baie du séjour et ses dimensions
 *   dans le séjour, jamais l'une dans le plan de l'autre ; ordinateur et téléphone, français et anglais ;
 * - une étiquette se touche, ou s'atteint par Tab puis Entrée : la fiche ne dit que ce que la présentation publiée porte ; une
 *   autre étiquette la change, un autre plan la ferme, Échap la ferme d'abord, puis seulement le lecteur (PLA-366) ;
 * - « Explorer » (E) : la caméra part d'où elle est, tourne à la souris et au clavier pendant que le récit attend ; Échap puis
 *   « Reprendre la présentation » ramènent exactement au récit, sans fermer le lecteur (PLA-368) ;
 * - écran de téléphone (390 × 844) : version allégée, boutons et points sans texte ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-lecteur-presentation node apps/web/e2e/planche-lecteur-presentation.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendu } from "./lib-attente.mjs";
import { cameraPosee, images, jusqua } from "./lib-camera-posee.mjs";

const { REGLAGES_DEFAUT, accepterPlanDeVol, ajouterNiveau, ajouterRectangle, creerLocal, modeleVide, modifierAnnotations, poserBaie, poserMurs, proposerPlanDeVol } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);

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
const nomLecteur = lecteur.locator("h2.planche-lecteur-nom");
const chevauche = await nomLecteur.evaluate((h) => {
  const avant = h.textContent;
  h.textContent = "Résidence fictive au nom vraiment très long";
  const a = h.getBoundingClientRect(), b = document.querySelector(".planche-lecteur-defiler").getBoundingClientRect();
  h.textContent = avant;
  return { titre: a.bottom, invite: b.top, separes: a.bottom <= b.top || a.right <= b.left };
});
check("un titre long ne passe pas sur « Défiler pour visiter »", chevauche.separes, JSON.stringify(chevauche));
const texte = async () => ((await lecteur.textContent()) ?? "").replace(/\s+/g, " ");
const chiffres = ((await lecteur.locator("[data-planche-lecteur-chiffres]").textContent()) ?? "").replace(/[\u202f\u00a0]/g, " ");
check("plan 1 : nom et chiffres calculés, « Défiler pour visiter »", (await lecteur.getAttribute("data-planche-lecteur-plan")) === "1" && chiffres === "1 local · 24,0 m² de locaux · calculé depuis la Planche" && (await texte()).includes("Défiler pour visiter"), chiffres);
// État observable, pas un délai : le passage à la version allégée recharge la scène et vide un instant la toile.
const teintes = () => page.evaluate(() => {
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
await lecteur.and(page.locator("[data-planche-lecteur-camera]")).waitFor();
const couleurs = await jusqua(page, teintes, (n) => n > 2);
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
// --- Exploration libre (PLA-368) : au plan 3, puis dans le local. ---
{
  const cameraLue = () => lecteur.getAttribute("data-planche-lecteur-camera");
  const immobile = async () => {
    await cameraPosee(page);
    return cameraLue();
  };
  const progressionLue = () => lecteur.getAttribute("data-planche-lecteur-progression");
  const oeil = (c) => c.split("|")[0];
  const glisser = async (bouton) => {
    await page.mouse.move(fenetre.width / 2, fenetre.height / 2);
    await page.mouse.down({ button: bouton });
    await page.mouse.move(fenetre.width / 2 + 160, fenetre.height / 2 + 40, { steps: 5 });
    await page.mouse.up({ button: bouton });
  };
  for (const [plan, surPlace] of [["3", false], ["2", true]]) {
    await lecteur.locator(`[data-planche-lecteur-point='${plan}']`).click();
    await page.locator(`[data-planche-lecteur-plan='${plan}']`).waitFor();
    const recit = await immobile(), attente = await progressionLue();
    await lecteur.locator("[data-planche-lecteur-explorer]").click();
    await page.locator(`[data-planche-lecteur-libre='${surPlace ? "surPlace" : "autour"}']`).waitFor();
    check(`explorer, plan ${plan} : la caméra ne saute pas`, (await immobile()) === recit);
    await glisser("left");
    const tournee = await immobile();
    check(`explorer, plan ${plan} : ${surPlace ? "le regard tourne, l'œil reste en place" : "la caméra tourne autour du bâtiment"}`, tournee !== recit && (oeil(tournee) === oeil(recit)) === surPlace, `${recit} → ${tournee}`);
    await page.mouse.wheel(0, -240);
    await page.keyboard.press("ArrowLeft");
    await glisser("right");
    check(`explorer, plan ${plan} : molette, flèche et clic droit, le récit attend`, (await immobile()) !== tournee && (await progressionLue()) === attente && (await lecteur.getAttribute("data-planche-lecteur-plan")) === plan);
    if (surPlace) await lecteur.locator("[data-planche-lecteur-reprendre]").click();
    else await page.keyboard.press("Escape");
    await page.locator("[data-planche-lecteur]:not([data-planche-lecteur-libre])").waitFor();
    check(`explorer, plan ${plan} : retour exact au récit, lecteur ouvert`, (await immobile()) === recit, await cameraLue());
  }
  // Demi-tour dans la pièce, puis retour : le regard tourne par étapes, jamais d'un coup ; Ctrl et plus reste au navigateur.
  const recit = await immobile();
  await page.keyboard.press("e");
  await page.locator("[data-planche-lecteur-libre='surPlace']").waitFor();
  for (let i = 0; i < 24; i++) await page.keyboard.press("ArrowLeft");
  const retournee = await immobile();
  const zoomLibre = await page.evaluate(() => {
    const e = new KeyboardEvent("keydown", { key: "+", ctrlKey: true, bubbles: true, cancelable: true });
    document.querySelector("[data-planche-lecteur]").dispatchEvent(e);
    return !e.defaultPrevented;
  });
  check("explorer : Ctrl et plus agrandit la page, pas la vue", zoomLibre && (await immobile()) === retournee);
  await page.evaluate(() => {
    const n = document.querySelector("[data-planche-lecteur]"), vues = [n.getAttribute("data-planche-lecteur-camera")];
    new MutationObserver(() => vues.push(n.getAttribute("data-planche-lecteur-camera"))).observe(n, { attributes: true, attributeFilter: ["data-planche-lecteur-camera"] });
    window.__retourLecteur = vues;
  });
  await page.keyboard.press("Escape");
  const fin = await immobile();
  const vues = await page.evaluate(() => window.__retourLecteur.map((c) => c.split("|")[1].split(",").map(Number)));
  const angle = (a, b) => (2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, x, i) => s + x * b[i], 0)))) * 180) / Math.PI;
  const saut = Math.max(...vues.slice(1).map((v, i) => angle(vues[i], v)));
  // Une image dure au plus 0,1 s pour le lecteur : 18° à la vitesse la plus grande du retour.
  check("demi-tour dans la pièce puis Échap : retour exact, sans bascule", fin === recit && angle(vues[0], vues.at(-1)) > 150 && saut < 20, `${saut.toFixed(1)}° au plus en une image, ${vues.length} images`);
  // E pendant un glisser : la vue part de la place du pointeur ; un appui dont le relâchement s'est perdu ne tient plus la vue.
  const milieu = [fenetre.width / 2, fenetre.height / 2];
  await page.mouse.move(milieu[0] - 300, milieu[1]);
  await page.mouse.down();
  await page.mouse.move(...milieu, { steps: 4 });
  await page.keyboard.press("e");
  await page.locator("[data-planche-lecteur-libre]").waitFor();
  const depart = await immobile();
  await page.mouse.move(milieu[0] + 1, milieu[1]);
  const tourne = angle(...[depart, await immobile()].map((c) => c.split("|")[1].split(",").map(Number)));
  check("E pendant un glisser : aucun saut au mouvement suivant", tourne < 1, `${tourne.toFixed(2)}°`);
  await page.mouse.up();
  await page.evaluate(([x, y]) => document.querySelector(".planche-lecteur-rendu").dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, buttons: 1, bubbles: true })), milieu);
  const tenue = await immobile();
  await page.mouse.move(milieu[0] + 200, milieu[1], { steps: 4 });
  check("appui sans relâchement : la vue ne suit pas la souris libre", (await immobile()) === tenue);
  await page.keyboard.press("Escape");
  await page.locator("[data-planche-lecteur]:not([data-planche-lecteur-libre])").waitFor();
  await lecteur.locator("[data-planche-lecteur-point='2']").click();
  await page.locator("[data-planche-lecteur-plan='2']").waitFor();
  await immobile();
  // Les flèches tournent pendant l'exploration, puis reprennent leur sens dans le récit ; la seconde touche Échap quitte.
  await page.keyboard.press("e");
  await page.locator("[data-planche-lecteur-libre]").waitFor();
  check("explorer : liste des plans, Précédent et Suivant cachés", (await lecteur.locator("[data-planche-lecteur-point], [data-planche-lecteur-precedent], [data-planche-lecteur-suivant]").count()) === 0);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("e");
  await page.locator("[data-planche-lecteur]:not([data-planche-lecteur-libre])").waitFor();
  await immobile();
  check("E reprend le récit au même plan", (await lecteur.getAttribute("data-planche-lecteur-plan")) === "2");
  await page.keyboard.press("ArrowRight");
  await page.locator("[data-planche-lecteur-plan='3']").waitFor();
  await page.keyboard.press("Home");
  await page.locator("[data-planche-lecteur-plan='1']").waitFor();
  check("flèche droite et Début gardent leur sens dans le récit", true);
}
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
  await attendu(page.waitForFunction((p) => {
    const r = window.__sautLecteur;
    return document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-plan") === p
      && r.vues.length > 1 && performance.now() - r.dernier > 600;
  }, plan, { timeout: 20000, polling: 50 }), `plan ${plan} atteint`);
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
// Mouvement réduit au téléphone : l'arrivée recule pour tenir dans l'écran, mais chaque plan garde une seule caméra.
await page.emulateMedia({ reducedMotion: "reduce" });
await page.locator("[data-planche-lecteur-mouvement='reduit']").waitFor();
await page.keyboard.press("Home");
await page.waitForFunction(() => Number(document.querySelector("[data-planche-lecteur]")?.getAttribute("data-planche-lecteur-progression")) === 0);
const parPlan = await page.evaluate(async () => {
  const n = document.querySelector("[data-planche-lecteur]");
  const vues = {};
  const image = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (let k = 0; k < 400 && Number(n.getAttribute("data-planche-lecteur-progression")) < 1; k++) {
    // Le plan affiché suit la caméra d'une image : la position se range sous le plan lu une fois l'image rendue.
    await image();
    const p = n.getAttribute("data-planche-lecteur-plan");
    (vues[p] ??= []).push(n.getAttribute("data-planche-lecteur-camera"));
    n.dispatchEvent(new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true }));
    await image();
  }
  return Object.fromEntries(Object.entries(vues).map(([p, v]) => [p, { gestes: v.length, cameras: [...new Set(v)] }]));
});
check("A6b réduit, 390 px : une seule caméra par plan pendant tout le défilement", ["1", "2"].every((p) => parPlan[p]?.gestes > 2 && parPlan[p].cameras.length === 1), JSON.stringify(parPlan));
await page.emulateMedia({ reducedMotion: "no-preference" });
await page.locator("[data-planche-lecteur-mouvement='standard']").waitFor();
await lecteur.locator("[data-planche-lecteur-quitter]").click();
await lecteur.waitFor({ state: "detached" });
check("Quitter : le lecteur se ferme", true);

// --- Étiquettes d'objets (F4-010) ------------------------------------------------------------------------------------
/** Maison fictive de 9 × 5 m : porte et baie au sud, petite baie au nord, un séjour ; emplacement fictif (0, 0), nord en haut du dessin. */
const maison = () => {
  const ok = (r) => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  m = ajouterRectangle(m, { x: 0, y: 0, z: 0 }, { x: 9, y: 0, z: 0 }, { x: 0, y: 5, z: 0 }).modele;
  m = ok(creerLocal(m, Object.keys(m.racine.faces)[0], { numero: "0.01", nom: "Séjour" })).modele;
  const w = ok(poserMurs(m, [[[0, 0], [9, 0], [9, 5], [0, 5], [0, 0]].map(([x, y]) => ({ x, y, z: 0 }))], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" }));
  const baie = (genre, distance, largeur, hauteur, allege) => ({ genre, distance, largeur, hauteur, allege, vantaux: 1, main: "gauche", cote: "gauche" });
  m = ok(poserBaie(w.modele, w.ids[0], baie("porte", 1, 0.9, 2.1, 0))).modele;
  m = ok(poserBaie(m, w.ids[0], baie("fenetre", 4, 3.6, 1.4, 0.9))).modele;
  m = ok(poserBaie(m, w.ids[0], baie("fenetre", 20, 1.2, 1, 1.1))).modele;
  m = modifierAnnotations(m, (x) => { x.reglages = { ...REGLAGES_DEFAUT, ...x.reglages, emplacement: { latitude: 0, longitude: 0, nord: 0 } }; }).modele;
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
};
const horodatage = new Date().toISOString();
const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele: maison() });
const importer = async () => {
  await page.locator("[data-planche-natif-fichier]").setInputFiles({ name: "maison.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "fadi-planche/1", nom: "Maison exemple", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon })) });
  await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.planDeVol?.plans.length === 4);
};
const objet = (nature) => lecteur.locator(`[data-planche-lecteur-objet^='${nature}:']`);
const lu = async (l) => ((await l.innerText()) ?? "").replace(/\s+/g, " ");
const visibles = async (nature) => {
  const r = [];
  for (const l of await objet(nature).all()) if (await l.isVisible()) r.push(await lu(l));
  return r;
};
/** Une étiquette ne touche ni une autre étiquette, ni un texte ou un bouton de l'écran. */
const contacts = () => lecteur.evaluate((el) => {
  const b = (x) => ({ nom: x.textContent.slice(0, 30), r: x.getBoundingClientRect() });
  const vues = [...el.querySelectorAll(".planche-lecteur-etiquette")].filter((x) => x.offsetParent).map(b);
  const ecran = [...el.querySelectorAll(".planche-lecteur-marque, .planche-lecteur-haut > *, .planche-lecteur-points button, .planche-lecteur-scene > *, .planche-lecteur-nav button")].map(b);
  const touche = (p, q) => p.r.left < q.r.right && p.r.right > q.r.left && p.r.top < q.r.bottom && p.r.bottom > q.r.top;
  return vues.flatMap((v, i) => [...vues.slice(i + 1), ...ecran].filter((o) => touche(v, o)).map((o) => `${v.nom} / ${o.nom}`));
});
const allerPlan = async (n) => {
  await lecteur.locator(`[data-planche-lecteur-point='${n}']`).click();
  await page.locator(`[data-planche-lecteur-plan='${n}']`).waitFor();
  await page.waitForTimeout(1500);
};
await page.setViewportSize({ width: 1280, height: 800 });
await importer();
const fiche = lecteur.locator("[data-planche-lecteur-fiche]");
const ficheLue = async () => ((await fiche.count()) ? (await fiche.textContent()) : "").replace(/\s+/g, " ").trim();
// Les murs de cette maison n'ont pas de niveau : la ligne n'apparaît pas.
const FICHES = {
  fr: { entree: /^EntréePorte d'entréeRepère\S+Largeur0,90 mHauteur2,10 mFaçadeSud$/, local: /^LocalSéjourNuméro0\.01NiveauRDCSurface45,0 m²$/, baie: /^BaieFenêtreRepère\S+Largeur1,20 mHauteur1,00 mLocalSéjour$/ },
  en: { entree: /^EntranceFront doorMark\S+Width0\.90 mHeight2\.10 mFaçadeSouth$/, local: /^RoomSéjourNumber0\.01LevelRDCArea45\.0 m²$/, baie: /^OpeningWindowMark\S+Width1\.20 mHeight1\.00 mRoomSéjour$/ },
};
for (const [langue, facade, porte, baie] of [["fr", "FAÇADE SUD", "Porte d'entrée", ["BAIE 1,20 × 1,00 m"]], ["en", "SOUTH FAÇADE", "Front door", ["WINDOW 1.20 × 1.00 m"]]]) {
  if (langue === "en") {
    await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
    await page.reload();
    await page.waitForFunction(() => window.fadiPlanche?.modele().annotations?.planDeVol?.plans.length === 4);
  }
  for (const [largeur, hauteur] of [[1280, 800], [390, 844]]) {
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.waitForTimeout(500);
    await ouvrir();
    await allerPlan(1);
    const entree = await lu(objet("entree"));
    check(`${langue}, ${largeur} px : arrivée, façade et porte d'entrée étiquetées, pas la baie`, (await objet("entree").isVisible()) && entree === `${facade} ${porte}` && (await visibles("baie")).length === 0, entree);
    check(`${langue}, ${largeur} px : arrivée, aucune étiquette sur un autre texte`, (await contacts()).length === 0, (await contacts()).join(" ; "));
    await page.screenshot({ path: `${OUT}/4-objets-arrivee-${langue}-${largeur}.png` });
    await objet("entree").click();
    check(`${langue}, ${largeur} px : la porte d'entrée touchée ouvre sa fiche`, FICHES[langue].entree.test(await ficheLue()), await ficheLue());
    await page.keyboard.press("ArrowRight");
    await page.locator("[data-planche-lecteur-plan='2']").waitFor();
    check(`${langue}, ${largeur} px : un autre plan ferme la fiche`, (await fiche.count()) === 0);
    await allerPlan(3);
    // La grande baie, au sud, est coupée par le bord de l'écran : elle n'est pas étiquetée.
    const dimensions = await visibles("baie");
    check(`${langue}, ${largeur} px : séjour, baies vues et leurs dimensions, pas la porte`, dimensions.join() === baie.join() && !(await objet("entree").isVisible()), dimensions.join(" ; "));
    const coupees = await lecteur.locator(".planche-lecteur-etiquette").evaluateAll((l) => l.filter((e) => e.offsetParent && (e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)).map((e) => e.textContent));
    check(`${langue}, ${largeur} px : aucune étiquette coupée par le bord`, coupees.length === 0, coupees.join(" ; "));
    check(`${langue}, ${largeur} px : séjour, aucune étiquette sur un autre texte`, (await contacts()).length === 0, (await contacts()).join(" ; "));
    await page.screenshot({ path: `${OUT}/5-objets-sejour-${langue}-${largeur}.png` });
    const local = lecteur.locator("[data-planche-lecteur-etiquette='0.01']"), fenetre = lecteur.locator("[data-planche-lecteur-objet^='baie:']:visible").first();
    await local.focus();
    await page.keyboard.press("Tab");
    check(`${langue}, ${largeur} px : Tab passe d'une étiquette visible à la suivante`, await fenetre.evaluate((x) => x === document.activeElement));
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await fiche.waitFor();
    await page.waitForTimeout(600);
    check(`${langue}, ${largeur} px : Entrée ouvre la fiche du local`, FICHES[langue].local.test(await ficheLue()), await ficheLue());
    check(`${langue}, ${largeur} px : la fiche est annoncée`, /0\.01/.test((await lecteur.locator("[data-planche-lecteur-annonce][role='status']").textContent()) ?? ""));
    check(`${langue}, ${largeur} px : fiche ouverte, aucune étiquette sur un autre texte`, (await contacts()).length === 0, (await contacts()).join(" ; "));
    check(`${langue}, ${largeur} px : fiche ouverte, Échap n'est annoncé pour aucun autre bouton`, (await lecteur.locator("[data-planche-lecteur-quitter] kbd, [data-planche-lecteur-reprendre] kbd").count()) === 0);
    const croix = await lecteur.locator("[data-planche-lecteur-fiche-fermer]").boundingBox();
    check(`${langue}, ${largeur} px : la croix fait 44 px`, croix.width >= 44 && croix.height >= 44);
    await page.screenshot({ path: `${OUT}/6-fiche-local-${langue}-${largeur}.png` });
    if (await fenetre.isVisible()) {
      await fenetre.click();
      check(`${langue}, ${largeur} px : une autre étiquette change la fiche`, FICHES[langue].baie.test(await ficheLue()), await ficheLue());
      await page.screenshot({ path: `${OUT}/7-fiche-baie-${langue}-${largeur}.png` });
    } else check(`${langue}, ${largeur} px : la baie reste touchable à côté de la fiche`, false);
    await page.keyboard.press("Escape");
    check(`${langue}, ${largeur} px : Échap ferme la fiche, pas la présentation`, (await fiche.count()) === 0 && (await lecteur.count()) === 1);
    const ici = await local.boundingBox(), [ex, ey] = [ici.x + ici.width / 2, ici.y + ici.height / 2];
    await page.mouse.move(ex, ey);
    await page.mouse.down();
    await page.mouse.move(ex + 40, ey, { steps: 3 });
    await page.mouse.move(ex, ey, { steps: 3 });
    await page.mouse.up();
    await images(page, 2);
    check(`${langue}, ${largeur} px : un aller-retour parti d'une étiquette n'ouvre pas sa fiche`, (await fiche.count()) === 0);
    await local.click();
    await lecteur.locator("[data-planche-lecteur-fiche-fermer]").click();
    check(`${langue}, ${largeur} px : la croix ferme la fiche et rend la main à l'étiquette`, (await fiche.count()) === 0 && (await local.evaluate((x) => x === document.activeElement)));
    if (langue === "fr") {
      // Retour d'une page mise en arrière-plan : le système avait repris la carte graphique.
      const image = () => lecteur.evaluate((l) => {
        const petite = Object.assign(document.createElement("canvas"), { width: 48, height: 30 }), g = petite.getContext("2d");
        g.drawImage(l.querySelector("canvas.planche-lecteur-rendu:not([data-planche-lecteur-image])"), 0, 0, 48, 30);
        return [...g.getImageData(0, 0, 48, 30).data];
      });
      await cameraPosee(page);
      const avant = await image();
      await lecteur.evaluate(async (l) => {
        const c = l.querySelector("canvas.planche-lecteur-rendu"), x = c.getContext("webgl2").getExtension("WEBGL_lose_context");
        x.loseContext();
        await new Promise((ok) => setTimeout(ok, 300));
        c.dataset.perdu = "";
        x.restoreContext();
      });
      await page.waitForFunction(() => document.querySelector("canvas.planche-lecteur-rendu") && !document.querySelector("canvas[data-perdu]"));
      const pire = await jusqua(page, async () => { const apres = await image(); return Math.max(...avant.map((v, i) => Math.abs(v - apres[i]))); }, (n) => n <= 24);
      check(`${largeur} px : carte graphique reprise puis rendue, même plan et même image, ombres comprises`, new Set(avant).size > 4 && pire <= 24 && (await lecteur.getAttribute("data-planche-lecteur-plan")) === "3", `écart le plus grand : ${pire} sur 255`);
    }
    await lecteur.locator("[data-planche-lecteur-quitter]").click();
    await lecteur.waitFor({ state: "detached" });
  }
}
// --- Appareil lent : passage à la version allégée pendant la lecture. ---
// Images ralenties, donc sous 30 par seconde ; chaque image affichée est relue, du premier dessin à la fin du passage.
await page.setViewportSize({ width: 1280, height: 800 });
await page.evaluate(() => {
  const image = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => window.setTimeout(() => f(performance.now()), 60);
  const toile = document.createElement("canvas");
  toile.width = 24;
  toile.height = 16;
  const g = toile.getContext("2d", { willReadFrequently: true });
  const releve = { vues: 0, vides: 0, gardee: false };
  window.__toileLecteur = releve;
  const lire = () => {
    const l = document.querySelector("[data-planche-lecteur]");
    if (l) {
      releve.gardee ||= l.querySelector("[data-planche-lecteur-image]") !== null;
      const dessinee = [...l.querySelectorAll("canvas.planche-lecteur-rendu")].some((c) => {
        g.clearRect(0, 0, 24, 16);
        g.drawImage(c, 0, 0, 24, 16);
        const d = g.getImageData(0, 0, 24, 16).data, teintes = new Set();
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]) teintes.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
        return teintes.size > 2;
      });
      if (dessinee) releve.vues++;
      else if (releve.vues) releve.vides++;
    }
    image(lire);
  };
  image(lire);
});
await ouvrir();
await page.locator("[data-planche-lecteur-version='allegee']").waitFor();
await page.waitForFunction(() => window.__toileLecteur.gardee && !document.querySelector("[data-planche-lecteur-image]"));
await page.waitForTimeout(500);
const toile = await page.evaluate(() => window.__toileLecteur);
check("passage à la version allégée : la dernière image reste, l'écran n'est jamais vide", toile.gardee && toile.vides === 0 && toile.vues > 10, JSON.stringify(toile));
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
