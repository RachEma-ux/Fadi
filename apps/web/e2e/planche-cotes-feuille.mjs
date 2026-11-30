/**
 * Recette « Cotation sur la feuille », lot D4a (C2, volet D : D7-F11-154, -179, D7-R-015, D7-F11-074, -145 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/d4/c2-d4a-cotes.png`), dans le panneau Feuilles existant :
 * - boîte 4 × 3 × 2 m à toit à deux pans, une cote horizontale et une cote verticale du modèle (outil Cotation) ;
 * - vue de dessus : la cote horizontale est reprise, la verticale listée « non reprise » (vue en raccourci) ; réglage
 *   « Reprendre » décoché puis recoché ;
 * - porte Maj+M, Maj+D « Coter dans la fenêtre » : deux sommets touchés sur l'aperçu, diagonale 5,00 sur la feuille seule ;
 * - coupe : porte Maj+M, Q « Coter les niveaux » sur une verticale ; « Hauteur depuis le TN » sans terrain = non évaluée ;
 * - porte Maj+M, Maj+K « Cote de contrôle » sur l'arête sélectionnée : valeur lue, formule et source saisies, détail au
 *   toucher, référence non renseignée ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-cotes-feuille node apps/web/e2e/planche-cotes-feuille.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-cotes-feuille";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `cotes-feuille-${Date.now()}@example.com`, "planche-cotes-feuille-ci-123", BASE);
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
// Le grand côté de la boîte porte le faîtage (parallèle au côté de 4 m).
const selonX = xMax - xMin >= yMax - yMin;
await page.keyboard.press("p");
await cliquer({ ...centre, z: 0 });
await saisir("2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
await page.keyboard.press("Space");

// --- Toit à deux pans : ligne de faîtage sur le dessus, montée d'un mètre ---------------------------------------------------------
const pA = selonX ? { x: xMin, y: centre.y, z: 2 } : { x: centre.x, y: yMin, z: 2 };
const pB = selonX ? { x: xMax, y: centre.y, z: 2 } : { x: centre.x, y: yMax, z: 2 };
// Recul de la caméra : toute la boîte dans la vue, loin des panneaux.
await page.mouse.move(cadreVue.x + cadreVue.width * 0.4, cadreVue.y + cadreVue.height * 0.5);
for (let i = 0; i < 4; i++) {
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(120);
}
await vue.focus();
await page.keyboard.press("l");
await cliquer(pA);
await cliquer(pB);
await page.keyboard.press("Escape");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 7);
const proche = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-3;
const areteEntre = (m, a, b) => Object.values(m.racine.aretes).find((ar) => {
  const u = m.racine.sommets[ar.a]?.position;
  const v = m.racine.sommets[ar.b]?.position;
  return u && v && ((proche(u, a) && proche(v, b)) || (proche(u, b) && proche(v, a)));
});
let m = await modele();
const faitage = areteEntre(m, pA, pB);
check("ligne de faîtage tracée : le dessus est partagé en deux faces", !!faitage && Object.keys(m.racine.faces).length === 7, String(Object.keys(m.racine.faces).length));
await page.keyboard.press("Space");
await page.evaluate((id) => window.fadiPlanche.choisir([id]), faitage.id);
await vue.focus();
await page.keyboard.press("m");
await cliquer({ x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2, z: 2 });
await page.keyboard.press("ArrowUp");
await page.mouse.move((await ecran({ x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2, z: 2.6 })).x, (await ecran({ x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2, z: 2.6 })).y, { steps: 4 });
await saisir("1");
await page.keyboard.press("Escape");
m = await modele();
const zMax = Math.max(...Object.values(m.racine.sommets).map((v) => v.position.z));
check("faîtage monté d'un mètre : toit à deux pans", Math.abs(zMax - 3) < 1e-6, String(zMax));
await page.keyboard.press("Space");
await page.evaluate(() => window.fadiPlanche.choisir([]));


// --- Deux cotes du modèle : horizontale (arête avant, au sol) et verticale (arête de coin) -----------------------------------------
const nbCotes = async () => Object.keys((await modele()).annotations?.cotes ?? {}).length;
await vue.focus();
await page.keyboard.press("Escape");
let bouton = page.locator('.planche-outils [data-planche-outil="cotation"]');
if ((await bouton.count()) !== 1) {
  await page.locator("[data-planche-plus]").click();
  await page.waitForSelector("[data-planche-grille]");
  bouton = page.locator('[data-planche-grille] [data-planche-outil="cotation"]');
}
await bouton.click();
await vue.focus();
// Cote point à point (extrémités de l'arête avant, au sol), puis placement à l'écart de la boîte.
await cliquer({ x: xMin, y: yMin, z: 0 });
await cliquer({ x: xMax, y: yMin, z: 0 });
await cliquer({ x: centre.x, y: yMin - 2, z: 0 });
await page.waitForTimeout(500);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cotes ?? {}).length === 1);
await cliquer({ x: xMax, y: yMin, z: 0 });
await cliquer({ x: xMax, y: yMin, z: 2 });
await cliquer({ x: xMax + 2, y: yMin, z: 1 });
await page.waitForTimeout(300);
check("deux cotes du modèle posées (horizontale au sol, verticale de coin)", (await nbCotes()) === 2, String(await nbCotes()));
await page.keyboard.press("Escape");
await page.keyboard.press("Space");

// --- Plan de coupe à travers la boîte (y au milieu), désactivé ----------------------------------------------------------------
// Rapprochement de la caméra sur la boîte : la face avant doit être touchée, pas le toit.
{
  const c = await ecran({ x: centre.x, y: centre.y, z: 1 });
  await page.mouse.move(c.x, c.y);
  for (let i = 0; i < 3; i++) {
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(120);
  }
}
const pInfo = await ouvrirPanneau("info-entite");
let plan = null;
for (const yFace of [yMin, yMax]) {
  await vue.focus();
  await page.keyboard.press("Shift+K");
  await cliquer({ x: centre.x + 0.5, y: yFace, z: 0.5 });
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
await champ(pInfo.locator("[data-planche-coupe-distance]"), String(Math.round(plan.normale.y * (centre.y + 0.3) * 1000) / 1000).replace(".", ","));
await page.locator("[data-planche-coupe-active]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.plansDeCoupe[id].actif === false, plan.id);
plan = Object.values((await modele()).annotations.plansDeCoupe)[0];
await page.keyboard.press("Escape");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await fermer("info-entite");

// --- Feuille, fenêtre 1 (vue de dessus) à 1:100 --------------------------------------------------------------------------------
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
const feuille = async () => Object.values((await modele()).annotations.feuilles)[0];
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const compte = () => panneau.locator("[data-planche-cotes-compte]").getAttribute("data-planche-cotes-compte");
const loupe = await context.newPage();
loupe.on("filechooser", () => {});
const agrandir = async (nom, largeur = 3000) => {
  const src = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
  await loupe.setViewportSize({ width: 1400, height: 900 });
  await loupe.setContent(`<body style="margin:0;background:#fff"><img id="f" src="${src}" style="width:${largeur}px;display:block"></body>`);
  await loupe.locator("#f").evaluate((i) => i.decode());
  await loupe.screenshot({ path: `${OUT}/${nom}`, clip: { x: 60 * (largeur / 3000), y: 60 * (largeur / 3000), width: 1400, height: 900 } });
};
const porte = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.keyboard.press(touche);
};

// --- Cotes du modèle reprises (154) ------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-cotes]").waitFor();
check("vue de dessus : 1 cote reprise (horizontale), 1 non reprise (verticale, vue en raccourci)", (await compte()) === "1/1" && (await panneau.locator("[data-planche-cotes-non-reprises='1']").count()) === 1, await compte());
let svg = await apercu();
check("cote reprise en vraie grandeur sur la feuille (4,00)", svg.includes(">4,00<"));
await panneau.locator("[data-planche-cotes-modele]").uncheck();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].cotesModele === false);
check("« Reprendre » décoché : aucune cote reprise ni listée", (await compte()) === "0/0" && !(await apercu()).includes(">4,00<"), await compte());
await panneau.locator("[data-planche-cotes-modele]").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].cotesModele === undefined);

// --- Coter dans la fenêtre (179), porte Maj+M, Maj+D -------------------------------------------------------------------------------
await porte("Shift+D");
await panneau.locator("[data-planche-cotation='cote']").waitFor();
const mSommets = (await modele()).racine.sommets;
const visibles = await panneau.locator("[data-planche-cote-sommet]").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-planche-cote-sommet")));
const en = (x, y) => visibles.find((id) => Math.hypot(mSommets[id].position.x - x, mSommets[id].position.y - y) < 1e-6);
const sA = en(xMin, yMin);
const sB = en(xMax, yMax);
check("sommets projetés offerts à l'accroche sur l'aperçu", !!sA && !!sB, `${visibles.length} accroches`);
// L'aperçu est petit : l'accroche du coin et celle du bout de faîtage (1,5 m plus loin) se chevauchent à l'écran ; le
// clic est donc envoyé à l'accroche voulue elle-même.
await panneau.locator(`[data-planche-cote-sommet='${sA}']`).dispatchEvent("click");
await panneau.locator("[data-planche-cotation-aide='second']").waitFor();
await panneau.locator(`[data-planche-cote-sommet='${sB}']`).dispatchEvent("click");
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].cotesFeuille ?? []).length === 1);
svg = await apercu();
const diag = Math.round(Math.hypot(xMax - xMin, yMax - yMin) * 100) / 100;
check("cote posée sur la feuille : diagonale mesurée dans la vue, rien dans le modèle 3D", svg.includes(`>${diag.toFixed(2).replace(".", ",")}<`) && (await nbCotes()) === 2 && (await panneau.locator("[data-planche-cotes-feuille='1/0']").count()) === 1, diag.toFixed(2));
await panneau.locator("[data-planche-feuilles] .planche-feuilles-scene").first().screenshot({ path: `${OUT}/1-accroches.png` }).catch(() => {});
await panneau.locator("[data-planche-cotation-terminer]").click();
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/2-cotes-reglages.png` });

// --- Cote de contrôle (145), porte Maj+M, Maj+K, sur l'arête avant au sol -----------------------------------------------------------
const m0 = await modele();
const areteAvant = Object.values(m0.racine.aretes).find((ar) => {
  const a = m0.racine.sommets[ar.a].position;
  const b = m0.racine.sommets[ar.b].position;
  return Math.abs(a.z) < 1e-6 && Math.abs(b.z) < 1e-6 && Math.abs(a.y - yMin) < 1e-6 && Math.abs(b.y - yMin) < 1e-6;
});
await page.evaluate((id) => window.fadiPlanche.choisir([id]), areteAvant.id);
await porte("Shift+K");
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].controles ?? []).length === 1);
const ligne = page.locator("[data-planche-controle='q1']");
check("cote de contrôle : valeur lue sur les deux sommets (4,00 m)", (await ligne.locator("[data-planche-controle-valeur]").getAttribute("data-planche-controle-valeur")) === "4.00");
await ligne.locator("[data-planche-controle-champ='formule']").fill("distance ≥ H / 2");
await ligne.locator("[data-planche-controle-champ='formule']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].controles[0].formule === "distance ≥ H / 2");
await ligne.locator("[data-planche-controle-champ='source']").fill("règlement saisi");
await ligne.locator("[data-planche-controle-champ='source']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].controles[0].source === "règlement saisi");
await ligne.locator("[data-planche-controle-valeur]").click();
const detail = page.locator("[data-planche-controle-detail='q1']");
await detail.waitFor();
check("toucher la cote : deux points, référence (altitude non renseignée), formule et source", /non renseignée/.test(await detail.textContent()) && (await detail.textContent()).includes("distance ≥ H / 2") && (await detail.textContent()).includes("règlement saisi"), (await detail.textContent()).slice(0, 160));
svg = await apercu();
check("cote de contrôle dessinée sur la vue de dessus avec son nom", svg.includes("Cote de contrôle 1 : 4,00"));
await page.locator("[data-planche-controles]").screenshot({ path: `${OUT}/3-controles.png` });
await agrandir("4-dessus.png");

// --- Fenêtre 2 : coupe ; chaîne des niveaux (Maj+M, Q) ; hauteur depuis le TN ----------------------------------------------------
await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 2);
await panneau.locator("[data-planche-fenetre-champ='position']").fill("200 ; 30");
await panneau.locator("[data-planche-fenetre-champ='position']").press("Enter");
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("100");
await panneau.locator("[data-planche-nature-choix='coupe']").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].nature === "coupe");
check("coupe : les deux cotes du modèle vues en vraie grandeur ou retirées, aucune en raccourci", (await compte()).endsWith("/0"), await compte());
await porte("q");
await panneau.locator("[data-planche-cotation='niveaux']").waitFor();
const accroches = await panneau.locator("[data-planche-cote-sommet]").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-planche-cote-sommet")));
const ms = (await modele()).racine.sommets;
const coinBas = accroches.find((id) => Math.abs(ms[id].position.z) < 1e-6 && Math.abs(ms[id].position.x - xMin) < 1e-6);
await panneau.locator(`[data-planche-cote-sommet='${coinBas ?? accroches[0]}']`).click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].chainesNiveaux ?? []).length === 1);
svg = await apercu();
check("chaîne des niveaux posée sur la verticale choisie : 2,00 sous l'égout", svg.includes(">2,00<") && (await panneau.locator("[data-planche-cotes-chaines='1']").count()) === 1);
await panneau.locator("[data-planche-cotes-hauteur-tn]").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].hauteurTN === true);
svg = await apercu();
check("hauteur depuis le TN sans terrain désigné : « non évaluée », rien supposé", svg.includes("Hauteur depuis le TN : non évaluée") && (await panneau.locator("[data-planche-cotes-tn='absent']").count()) === 1);
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/5-coupe-reglages.png` });
await agrandir("6-feuille.png", 2000);
check("le modèle 3D n'a pas changé : deux cotes du modèle", (await nbCotes()) === 2);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Cotation sur la feuille » (D4a) : tout est vert.");
