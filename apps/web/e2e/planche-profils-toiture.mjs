/**
 * Recette « Vues dérivées », lot D3d (C2, volet D : D7-F11-150 profil en long et profils en travers, D7-F11-152 plan de
 * toiture ; maquette `analyses/familles/C2-Presentation/maquettes/d3/c2-d3c-axo-profils-toiture.png`) :
 * - boîte 4 × 3 × 2 m, ligne de faîtage tracée sur le dessus puis montée d'un mètre (toit à deux pans) ;
 * - nature « Toiture » (réglage, sans raccourci) : titre « Plan de toiture », pentes en % puis en degrés, faîtage et
 *   égouts nommés ; balise des descentes absente → erreur nommée ;
 * - porte Maj+M, lettre N « Profil en long » sur une chaîne de deux arêtes : titre, points P1–P3, tableau avec altitude
 *   « non évaluée » (Emplacement sans altitude), profils en travers, référence saisie seulement ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-profils-toiture node apps/web/e2e/planche-profils-toiture.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-profils-toiture";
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
await inscrireDansLaPage(page, `profils-toiture-${Date.now()}@example.com`, "planche-profils-toiture-ci-123", BASE);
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
const fenetres = async () => Object.values((await modele()).annotations.feuilles)[0].fenetres;
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
// Captures agrandies : la feuille entière rendue à 3 000 px, recadrée sur les fenêtres (coin haut gauche).
const loupe = await context.newPage();
loupe.on("filechooser", () => {});
const agrandir = async (nom) => {
  const src = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
  await loupe.setViewportSize({ width: 1400, height: 900 });
  await loupe.setContent(`<body style="margin:0;background:#fff"><img id="f" src="${src}" style="width:3000px;display:block"></body>`);
  await loupe.locator("#f").evaluate((i) => i.decode());
  await loupe.screenshot({ path: `${OUT}/${nom}`, clip: { x: 60, y: 60, width: 1400, height: 900 } });
};
const pastille = (v) => panneau.locator(`[data-planche-nature-choix='${v}']`);

// --- Plan de toiture --------------------------------------------------------------------------------------------------------------
await pastille("toiture").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === "toiture");
let w = (await fenetres())[0];
let svg = await apercu();
// Pente lue : 1 m de montée sur la demi-largeur.
const demi = (selonX ? yMax - yMin : xMax - xMin) / 2;
const pct = Math.round((100 / demi) * 10) / 10;
const deg = Math.round((Math.atan(1 / demi) * 180) / Math.PI * 10) / 10;
const fr = (v) => String(v).replace(".", ",");
check("Toiture : pente en % par défaut, un pas", w.toiture?.unite === "pourcent", JSON.stringify(w.toiture));
check("plan de toiture : titre, faîtage, égouts, pente des deux pans", svg.includes("Plan de toiture") && svg.includes("faîtage") && svg.includes("égout") && (svg.split(`${fr(pct)} %`).length - 1) >= 2, `${fr(pct)} %`);
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/1-toiture-reglages.png` });
await agrandir("2-toiture-pourcent.png");
await panneau.locator("[data-planche-toiture-unite='degres']").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].toiture?.unite === "degres");
svg = await apercu();
check("pente en degrés", (svg.split(`${fr(deg)}°`).length - 1) >= 2, `${fr(deg)}°`);
await agrandir("3-toiture-degres.png");
check("aucune balise : le choix des descentes n'offre que « aucune »", (await panneau.locator("[data-planche-toiture-champ='descentes'] option").count()) === 1);

// --- Profil en long (porte Maj+M, lettre N) -------------------------------------------------------------------------------------
// Chaîne de deux arêtes : le faîtage puis le rampant du pignon jusqu'à l'égout.
m = await modele();
const haut = (p) => ({ ...p, z: 3 });
const coin = { x: xMin, y: yMin, z: 2 };
const rampant = areteEntre(m, haut(pA), coin);
check("chaîne repérée : faîtage et rampant", !!rampant && !!areteEntre(m, haut(pA), haut(pB)));
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [areteEntre(m, haut(pA), haut(pB)).id, rampant.id]);
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.keyboard.press("n");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 2);
// Fenêtre du profil posée sous le plan de toiture (position saisie, réglage de la fenêtre).
await champ(panneau.locator("[data-planche-fenetre-champ='position']"), `${String((await fenetres())[0].x).replace(".", ",")} ; 75`);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].y === 75);
let p = (await fenetres())[1];
check("Profil en long : fenêtre créée à 1:100 sur la chaîne sélectionnée", p.nature === "profil" && p.echelle === 100 && p.profil?.chemin.length === 2, JSON.stringify(p.profil));
svg = await apercu();
const nonEvaluee = svg.split("non évaluée").length - 1;
check("profil : titre, points P1 à P3, tableau, altitude « non évaluée » ×3", svg.includes("Profil en long") && ["P1", "P2", "P3"].every((s) => svg.includes(`>${s}<`)) && svg.includes("Distance (m)") && nonEvaluee >= 3, `${nonEvaluee} « non évaluée »`);
check("pastille Profil affichée, non offerte au choix", (await pastille("profil").count()) === 0 || (await pastille("profil").isDisabled()));
await agrandir("4-profil.png");
const pChamp = (c) => panneau.locator(`[data-planche-profil-champ='${c}']`);
check("champs du profil affichés, chemin lu (3 points)", (await panneau.locator("[data-planche-profil-chemin='3']").count()) === 1 && (await panneau.locator("[data-planche-profil-altitude='non']").count()) === 1);
await champ(pChamp("pas"), "2");
await champ(pChamp("largeur"), "2");
await page.waitForFunction(() => !!Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].profil?.travers);
svg = await apercu();
check("profils en travers : titre et stations T1…", svg.includes("Profil en long et profils en travers") && svg.includes("T1 · 0 m"), String(svg.length));
await champ(pChamp("reference"), "NF02");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].profil?.reference === "NF02");
svg = await apercu();
check("référence saisie : écrite à l'en-tête de l'altitude", svg.includes("Altitude (m) (NF02)"));
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/5-profil-reglages.png` });
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/6-feuille.png` });
await agrandir("7-profil-travers.png");
check("le modèle 3D n'a pas changé (faces du toit gardées)", Object.keys((await modele()).racine.faces).length === Object.keys(m.racine.faces).length);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Vues dérivées » (D3d) : tout est vert.");
