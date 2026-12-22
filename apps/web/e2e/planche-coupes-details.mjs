/**
 * Recette « Vues dérivées », lot D3b (C2, volet D : coupe de feuille, coupe décrochée, terrain naturel et fini,
 * gabarit de la coupe de rue, détail extrait ; maquette `analyses/familles/C2-Presentation/maquettes/d3/`), dans le
 * panneau Feuilles existant :
 * - boîte 4 × 3 × 2 m, deux terrains plats de part et d'autre (balises d'essai « TN » et « TF »), deux plans de coupe
 *   parallèles posés sur la face avant puis reculés ;
 * - nature de la vue « Coupe » (réglage de la fenêtre, sans raccourci) : titre au nom du plan, boîte pochée ;
 * - second plan coché : coupe décrochée ; plan inversé : refusé, motif dit ;
 * - terrain naturel et fini désignés : TN en tirets, TF en trait de coupe ; même balise deux fois : refusé ;
 * - gabarit : une ligne sans source dite « non évaluée » en tirets, une ligne avec sa source ;
 * - Maj+M, C : cadrage du détail sur l'aperçu (deux clics), fenêtre « Détail 1 » au 1:5 liée à sa source, repère
 *   tracé sur la source ; supprimer la source supprime le détail ; aucune erreur JS.
 *
 * Aucune valeur réglementaire n'est fournie : les lignes du gabarit sont des valeurs d'essai de la recette.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-coupes-details node apps/web/e2e/planche-coupes-details.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { cliquerApercu } from "./lib-apercu-feuille.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-coupes-details";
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
await inscrireDansLaPage(page, `coupes-details-${Date.now()}@example.com`, "planche-coupes-details-ci-123", BASE);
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

// --- Gabarit d'essai : balises « TN » et « TF » --------------------------------------------------------------------------
const gabarit = { format: "fadi-gabarit/1", nom: "Agence · Coupes", source: "Gabarit d'essai de la recette (aucune donnée réelle)", unite: "m", pas: 0.001, balises: [{ nom: "TN", couleur: "#1d2a25" }, { nom: "TF", couleur: "#1d2a25" }], symboles: [{ nom: "Repère D5a", categorie: "detail-type", svg: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/></svg>', taille: 4 }] };
await vue.focus();
await page.keyboard.press("Control+Shift+9");
const pGabarit = racine.locator("[data-planche-panneau='gabarit']");
await pGabarit.waitFor();
await page.locator("[data-planche-gabarit-fichier]").setInputFiles({ name: "agence-coupes.fadi-gabarit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(gabarit), "utf8") });
await pGabarit.locator("[data-planche-gabarit-note]").waitFor();
await pGabarit.locator("[data-planche-commande='creer-planche-gabarit']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.balises ?? {}).length === 2, null, { timeout: 30000 });
const balises = Object.values((await modele()).annotations.balises);
const tn = balises.find((b) => b.nom === "TN");
const tf = balises.find((b) => b.nom === "TF");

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

// Les terrains seront tracés de part et d'autre, de y = centre − 3 m à y = centre : les plans tombent dans [yMin, centre].
const lo = yMin;
const hi = centre.y;
// --- Deux plans de coupe parallèles sur la face avant, reculés -----------------------------------------------------------------
const pInfo = await ouvrirPanneau("info-entite");
const poserPlan = async (y, n) => {
  // Plan posé sur une face latérale (y constant) : la face avant ou arrière, selon celle que la caméra montre.
  let p = null;
  // (F10.3/F10.4) Info entité d'un plan de coupe est plus haut : fermé pendant la pose, il ne couvre pas la face visée.
  if ((await racine.locator("[data-planche-panneau='info-entite']").count()) > 0) {
    await racine.locator("[data-planche-panneau-icone='info-entite']").click();
    await racine.locator("[data-planche-panneau='info-entite']").waitFor({ state: "detached" });
  }
  for (const yFace of [yMin, yMax]) {
    await vue.focus();
    await page.keyboard.press("Shift+K");
    await cliquer({ x: centre.x, y: yFace, z: 1 });
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.plansDeCoupe ?? {}).length === k, n);
    await page.keyboard.press("Escape");
    const plans = Object.values((await modele()).annotations.plansDeCoupe);
    p = plans[plans.length - 1];
    if (Math.abs(p.normale.y) > 0.99) break;
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.plansDeCoupe ?? {}).length === k, n - 1);
  }
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), p.id);
  await ouvrirPanneau("info-entite");
  await pInfo.locator("[data-planche-coupe-distance]").waitFor();
  const d = p.normale.x * centre.x + p.normale.y * y + p.normale.z * 1;
  await champ(pInfo.locator("[data-planche-coupe-distance]"), String(Math.round(d * 1000) / 1000).replace(".", ","));
  return Object.values((await modele()).annotations.plansDeCoupe).find((x) => x.id === p.id);
};
const p1 = await poserPlan(lo + (hi - lo) * 0.3, 1);
// Le premier plan, actif, cacherait la face avant : il est désactivé avant de poser le second.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), p1.id);
await page.locator("[data-planche-coupe-active]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.plansDeCoupe[id].actif === false, p1.id);
const p2 = await poserPlan(lo + (hi - lo) * 0.7, 2);
check("deux plans de coupe parallèles, de même sens, l'un derrière l'autre", Math.abs(p1.normale.y) > 0.99 && p1.normale.y === p2.normale.y && Math.abs(p1.origine.y - p2.origine.y) > 0.2, JSON.stringify([p1, p2]));
// Le second plan est désactivé à son tour : les terrains se tracent sur une scène entière.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), p2.id);
await page.locator("[data-planche-coupe-active]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.plansDeCoupe[id].actif === false, p2.id);
await page.keyboard.press("Escape");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await fermer("info-entite");


// --- Deux terrains plats, l'un balisé TN, l'autre TF ------------------------------------------------------------------------
// Vue reculée (molette) pour voir les terrains de part et d'autre ; le panneau Balises est fermé pendant le tracé.
await page.mouse.move(cadreVue.x + cadreVue.width * 0.5, cadreVue.y + cadreVue.height * 0.5);
for (let i = 0; i < 3; i++) {
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(80);
}
const dansVue = async (p) => {
  const e = await ecran(p);
  return e.x > cadreVue.x + 80 && e.x < cadreVue.x + cadreVue.width - 300 && e.y > cadreVue.y + 20 && e.y < cadreVue.y + cadreVue.height - 40;
};
check("vue reculée : terrains visibles de part et d'autre", (await dansVue({ x: xMax + 3, y: centre.y, z: 0 })) && (await dansVue({ x: xMin - 3, y: centre.y, z: 0 })), JSON.stringify([await ecran({ x: xMax + 3, y: centre.y, z: 0 }), await ecran({ x: xMin - 3, y: centre.y, z: 0 })]));
const terrain = async (balise, x, attendu) => {
  const pBalises = await ouvrirPanneau("balises");
  await pBalises.locator("[data-planche-balise-courante]").selectOption(balise.id);
  await fermer("balises");
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer({ x, y: centre.y, z: 0 });
  const e = await ecran({ x, y: centre.y, z: 0 });
  await page.mouse.move(e.x + 60, e.y + 30, { steps: 4 });
  await saisir("2;3");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n, attendu);
  await page.keyboard.press("Space");
};
await terrain(tn, xMax + 1, 7);
await terrain(tf, xMin - 3, 8);
await (await ouvrirPanneau("balises")).locator("[data-planche-balise-courante]").selectOption("");
const m1 = await modele();
// Étendue en y des terrains : lue sur les sommets hors de la boîte.
const horsBoite = Object.values(m1.racine.sommets).map((v) => v.position).filter((p) => p.x > xMax + 0.5 || p.x < xMin - 0.5);
const ty0 = Math.min(...horsBoite.map((p) => p.y));
const ty1 = Math.max(...horsBoite.map((p) => p.y));
check("deux terrains plats (2 × 3 m) balisés TN et TF, de part et d'autre de la boîte, traversés par les deux plans", Object.values(m1.racine.faces).filter((f) => f.balise === tn.id).length === 1 && Object.values(m1.racine.faces).filter((f) => f.balise === tf.id).length === 1 && ty0 < Math.min(p1.origine.y, p2.origine.y) && ty1 > Math.max(p1.origine.y, p2.origine.y), JSON.stringify({ ty0, ty1, p1: p1.origine.y, p2: p2.origine.y }));
await fermer("balises");
// --- Feuille, fenêtre 1:50 ------------------------------------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("50");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 50);
const feuille = async () => Object.values((await modele()).annotations.feuilles)[0];
const fenetre = async (i = 0) => (await feuille()).fenetres[i];
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const tirets = (s) => (s.match(/<line [^>]*stroke-dasharray/g) ?? []).length;
const poches = (s) => (s.match(/fill-rule="evenodd"/g) ?? []).length;
const pastille = (v) => panneau.locator(`[data-planche-nature-choix='${v}']`);
const erreurFeuille = async () => ((await panneau.locator("[data-planche-feuilles-erreur]").count()) ? ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "") : "");

// --- Nature « Coupe » --------------------------------------------------------------------------------------------------------
check("pastille « Coupe » offerte (un plan existe), Détail absent des choix", (await pastille("coupe").isEnabled()) && (await pastille("detail").count()) === 0);
await pastille("coupe").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === "coupe");
let w = await fenetre();
check("Coupe : premier plan choisi, champs scène et coupe retirés, un pas", w.coupeVue?.plans?.length === 1 && w.coupeVue.plans[0] === p1.id && (await panneau.locator("[data-planche-fenetre-champ='scene']").count()) === 0 && (await panneau.locator("[data-planche-fenetre-champ='coupe']").count()) === 0, JSON.stringify(w.coupeVue));
let svg = await apercu();
const svgSimple = svg;
check("Coupe : titre au nom du plan, boîte coupée pochée", svg.includes(p1.nom) && poches(svg) >= 1, `${p1.nom} · ${poches(svg)} poché(s)`);
check("terrain non désigné : aide dite", (await panneau.locator("[data-planche-coupe-terrain]").getAttribute("data-planche-coupe-terrain")) === "non-designe");

// --- Coupe décrochée -------------------------------------------------------------------------------------------------------
await panneau.locator(`[data-planche-coupe-plan='${p2.nom}']`).check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupeVue?.plans.length === 2);
svg = await apercu();
check("second plan coché : coupe décrochée, aide dite, titre « plan + plan »", ((await panneau.locator("[data-planche-coupe] .inspecteur-aide").first().textContent()) ?? "").includes("décrochée") && svg.includes(`${p1.nom} + ${p2.nom}`));
await panneau.locator(`[data-planche-coupe-plan='${p2.nom}']`).uncheck();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupeVue?.plans.length === 1);
// Plan inversé : orientation opposée, refusé.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), p2.id);
await page.locator("[data-planche-coupe-inverser]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.plansDeCoupe[id].inverse === true, p2.id);
await page.evaluate(() => window.fadiPlanche.choisir([]));
await panneau.locator(`[data-planche-coupe-plan='${p2.nom}']`).click();
await page.waitForSelector("[data-planche-feuilles-erreur]");
w = await fenetre();
check("plan inversé (sens opposé) : refusé, motif dit", (await erreurFeuille()).includes("même sens") && w.coupeVue.plans.length === 1, await erreurFeuille());
await page.evaluate((id) => window.fadiPlanche.choisir([id]), p2.id);
await page.locator("[data-planche-coupe-inverser]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.plansDeCoupe[id].inverse === false, p2.id);
await page.evaluate(() => window.fadiPlanche.choisir([]));

// --- Terrain naturel et fini --------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-coupe-champ='tn']").selectOption(tn.id);
await page.waitForFunction((id) => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupeVue?.tn === id, tn.id);
const svgTn = await apercu();
check("terrain naturel désigné : son trait passe en tirets", tirets(svgTn) > tirets(svgSimple), `${tirets(svgSimple)} → ${tirets(svgTn)}`);
await panneau.locator("[data-planche-coupe-champ='tf']").selectOption(tn.id);
await page.waitForSelector("[data-planche-feuilles-erreur]");
w = await fenetre();
check("même balise pour TN et TF : refusé, motif dit", (await erreurFeuille()).includes("distinctes") && w.coupeVue.tf === undefined, await erreurFeuille());
await panneau.locator("[data-planche-coupe-champ='tf']").selectOption(tf.id);
await page.waitForFunction((id) => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupeVue?.tf === id, tf.id);
const svgTf = await apercu();
check("terrain fini désigné : trait de coupe, le naturel reste en tirets ; aide dite", tirets(svgTf) === tirets(svgTn) && (await panneau.locator("[data-planche-coupe-terrain]").getAttribute("data-planche-coupe-terrain")) === "designe");

// --- Gabarit de la coupe de rue ---------------------------------------------------------------------------------------------
const g = (k) => panneau.locator(`[data-planche-gabarit-champ='${k}']`);
await g("genre").selectOption("retrait");
await g("valeur").fill("1");
await panneau.locator("[data-planche-gabarit-ajouter]").click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupeVue?.gabarit ?? []).length === 1);
svg = await apercu();
check("ligne de retrait sans source : dite « non évaluée », tracée en tirets", svg.includes("non évaluée") && tirets(svg) > tirets(svgTf) && ((await panneau.locator("[data-planche-gabarit-ligne='0']").textContent()) ?? "").includes("non évaluée"));
await g("genre").selectOption("hauteur");
await g("valeur").fill("1,8");
await g("source").fill("Règlement d'essai de la recette, art. 1");
await panneau.locator("[data-planche-gabarit-ajouter]").click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupeVue?.gabarit ?? []).length === 2);
w = await fenetre();
svg = await apercu();
check("ligne de hauteur avec sa source : gardée telle que saisie, source écrite sur la coupe", w.coupeVue.gabarit[1].valeur === 1.8 && w.coupeVue.gabarit[1].source.startsWith("Règlement d'essai") && svg.includes("Règlement d'essai"), JSON.stringify(w.coupeVue.gabarit));
await g("valeur").fill("abc");
await panneau.locator("[data-planche-gabarit-ajouter]").click();
check("valeur illisible : refusée, motif dit", ((await panneau.locator(".planche-feuilles-zones [role='alert']").textContent()) ?? "").includes("illisible") && (await fenetre()).coupeVue.gabarit.length === 2);
await g("valeur").fill("");
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/1-coupe-reglages.png` });
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/2-coupe-apercu.png` });

// --- Détail extrait (Maj+M, C) ----------------------------------------------------------------------------------------------
const porte = async (id, touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(touche);
};
await porte("extraire-detail", "c");
const img = panneau.locator("[data-planche-feuille-apercu]");
await page.waitForFunction(() => document.querySelector("[data-planche-feuille-apercu]")?.getAttribute("data-planche-apercu-detail") === "premier");
check("Maj+M, C : l'aperçu attend le premier coin du détail, note dite", (await panneau.locator("[data-planche-cadrage-detail]").count()) === 1);
const f0 = await feuille();
const largeur = f0.sens === "paysage" ? 420 : 297;
const hauteur = f0.sens === "paysage" ? 297 : 420;
// (E-16) Boîte de l'aperçu mesurée juste avant chaque clic (lib-apercu-feuille.mjs).
const cliquerFeuille = (x, y) => cliquerApercu(page, img, x, y, largeur, hauteur);
const [lw, hw] = ((await panneau.locator("[data-planche-fenetre-taille]").getAttribute("data-planche-fenetre-taille")) ?? "0x0").split("x").map(Number);
w = await fenetre();
// Cadre d'environ 0,6 × 0,6 m sur l'angle gauche de la boîte coupée (120 × 120 mm au 1:5).
const coin = { x: w.x + lw * 0.3, y: w.y + hw * 0.4 };
await cliquerFeuille(coin.x, coin.y);
await page.waitForFunction(() => document.querySelector("[data-planche-feuille-apercu]")?.getAttribute("data-planche-apercu-detail") === "second");
await cliquerFeuille(coin.x + 12, coin.y + 12);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 2);
const d = await fenetre(1);
const avantDetail = svg;
svg = await apercu();
const dc = d.detail.cadre;
check("détail extrait : fenêtre au 1:5, nature Détail, repère 1, liée à la fenêtre 1, cadre ≈ 0,6 × 0,6 m, sur la feuille", d.nature === "detail" && d.echelle === 5 && d.detail.repere === 1 && d.detail.source === w.id && Math.abs(dc.max.x - dc.min.x - 0.6) < 0.05 && Math.abs(dc.max.y - dc.min.y - 0.6) < 0.05 && d.x + 120 <= largeur && (await img.getAttribute("data-planche-apercu-detail")) === null, JSON.stringify(d.detail));
check("titre « Détail 1, lié à la fenêtre 1 », repère tracé sur la source", svg.includes("Détail 1, lié à la fenêtre 1") && tirets(svg) >= tirets(avantDetail) + 4, `${tirets(avantDetail)} → ${tirets(svg)}`);
check("fenêtre Détail choisie : pastille seule, lien vers la source", (await panneau.locator("[data-planche-detail='1']").count()) === 1 && (await pastille("detail").isChecked()) && (await pastille("scene").count()) === 0);
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/3-detail-reglages.png` });
await img.screenshot({ path: `${OUT}/4-detail-apercu.png` });
// D5a : l'ancrage papier reste le défaut, le clic lié hors cadre n'écrit rien.
await porte("poser-symbole", "Shift+S");
const ancrage = panneau.locator("[data-planche-reperage-ancrage]");
await ancrage.waitFor();
const detailsTypes = panneau.locator("[data-planche-details-types]");
check("D5 : détail type placé dans la bibliothèque du vrai gabarit", (await detailsTypes.locator("option").getAttribute("value")) === "Repère D5a");
await panneau.locator("[data-planche-reperage-symbole]").selectOption("Repère D5a");
check("D5a : ancrage papier par défaut", await ancrage.inputValue() === "papier");
await cliquerFeuille(d.x + 15, d.y + 15);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].symboles?.length === 1);
await ancrage.selectOption("detail");
await cliquerFeuille(2, 2);
check("D5a : clic hors détail refusé avec explication", (await feuille()).symboles.length === 1 &&
  (await panneau.locator("[data-planche-reperage] [role='status']").textContent()).includes("Aucun symbole placé"));
await cliquerFeuille(d.x + 20, d.y + 10);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].symboles?.length === 2);
const [papier, lie] = (await feuille()).symboles;
check("D5a : seul le second symbole est ancré au détail", !papier.ancrageDetail && lie.ancrageDetail?.fenetre === d.id &&
  Math.abs(lie.ancrageDetail.point.x - dc.min.x - 0.10) <= 0.01 &&
  Math.abs(lie.ancrageDetail.point.y - dc.max.y + 0.05) <= 0.01);
await panneau.locator("[data-planche-reperage-terminer]").click();
// Supprimer la source supprime le détail.
await panneau.locator("[data-planche-detail-source]").click();
await page.waitForFunction((id) => document.querySelector("[data-planche-fenetre]")?.getAttribute("data-planche-fenetre") === id, w.id);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='supprimer-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 0);
check("supprimer la source : le détail part avec elle, en un pas", true);
check("D5a : suppression marque seulement le lien détail orphelin", (await feuille()).symboles[1]?.ancrageDetail?.orphelin === true);
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 2);
check("Annuler : source et détail reviennent", (await fenetre(1)).detail?.source === w.id);
check("D5a : Annuler restaure le lien d'origine", JSON.stringify((await feuille()).symboles[1]?.ancrageDetail) === JSON.stringify(lie.ancrageDetail));
check("le modèle 3D n'a pas changé (8 faces)", (await nbFaces()) === 8);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Vues dérivées » (D3b) : tout est vert.");
