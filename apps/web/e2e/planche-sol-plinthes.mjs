/**
 * Recette « Sol et plinthes d'un local » de la Planche (famille F07, lot 6, point 108 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot6a-pose.png` et `f07-lot6b-rouverte.png`) :
 * - un sol de 4 × 3 m, son local, un mur sur une de ses arêtes et une porte posée à l'outil Baie ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+L choisit l'outil Sol et plinthes ; la famille Bâtiment le liste ;
 * - barre d'options : nom et raccourci, champs vides (Fadi ne fournit aucune valeur) ; un clic sur le local sans valeurs
 *   est refusé avec son motif, rien n'entre dans l'historique ;
 * - valeurs saisies : un clic sur le local génère sol et plinthe en un pas, la plinthe coupée au droit de la porte ;
 * - double-clic sur le sol : le panneau s'ouvre (pas d'entrée dans le groupe), local lu, coupure, longueur ; hauteur de
 *   plinthe changée : régénérée en un pas, même identifiant ;
 * - largeur de la porte changée dans Info entité : la plinthe suit dans le même pas ;
 * - Retirer la plinthe : le sol reste ; hauteur puis épaisseur tapées au panneau la rajoutent en un pas ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-sol-plinthes node apps/web/e2e/planche-sol-plinthes.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-sol-plinthes";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `sol-plinthes-${Date.now()}@example.com`, "planche-sol-plinthes-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const entrees = async () => Object.values((await modele()).annotations?.solsPlinthes ?? {});
const vue = page.locator("[data-planche-vue]");
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const fermer = (id) => page.locator(`[data-planche-panneau='${id}'] .canevas-fermer`).evaluate((b) => b.click());

// --- Sol de 4 × 3 m et son local ---------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.55;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("4;3");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
let m = await modele();
const sommets = Object.values(m.racine.sommets).map((v) => v.position);
const xMin = Math.min(...sommets.map((p) => p.x));
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
const yMax = Math.max(...sommets.map((p) => p.y));
const z0 = sommets[0].z;
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+D");
await page.locator("[data-planche-locaux]").waitFor();
const local = Object.values((await modele()).annotations?.locaux ?? {})[0];
check("local créé sur le sol", !!local, JSON.stringify(local));
await fermer("locaux");
const longueurX = xMax - xMin;
const perimetre = 2 * (xMax - xMin + yMax - yMin);

// --- Un mur sur l'arête du fond du local (il ne cache pas le sol), une porte au milieu -----------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
let e = await viser({ x: xMin, y: yMax, z: z0 });
await page.mouse.click(e.x, e.y);
const fin = await pointVisiblePlanche(page, { x: xMax, y: yMax, z: z0 });
await page.mouse.move(fin.x, fin.y, { steps: 6 });
await page.mouse.click(fin.x, fin.y);
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
let [w] = Object.values((await modele()).annotations.murs);
check("mur posé sur l'arête du local", Math.abs(Math.hypot(w.axe[1].x - w.axe[0].x, w.axe[1].y - w.axe[0].y) - longueurX) < 1e-6, JSON.stringify(w.axe));
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:baie']").waitFor();
await page.keyboard.press("b");
const barreBaie = page.locator("[data-planche-baie-barre]");
await barreBaie.waitFor();
await barreBaie.locator("[data-planche-option-valeur='genre:porte']").click();
await barreBaie.locator("[data-planche-baie-champ='hauteur']").fill("2,10");
await barreBaie.locator("[data-planche-baie-champ='allege']").fill("0");
const milieu = await pointVisiblePlanche(page, { x: (w.axe[0].x + w.axe[1].x) / 2, y: (w.axe[0].y + w.axe[1].y) / 2, z: z0 + 2.5 });
await page.mouse.move(milieu.x - 20, milieu.y, { steps: 4 });
await page.mouse.move(milieu.x, milieu.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.click(milieu.x, milieu.y);
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = Object.values((await modele()).annotations.murs);
const porte = w.baies[0];
check("porte posée dans le mur", porte.genre === "porte" && porte.allege === 0, JSON.stringify(porte));

// --- Outil Sol et plinthes par le menu par familles -------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entreeMenu = page.locator("[data-planche-deux-temps-commande='outil:sol-plinthes']");
await entreeMenu.waitFor();
check("famille Bâtiment : l'outil Sol et plinthes est listé", ((await entreeMenu.textContent()) ?? "").includes("Sol et plinthes"), (await entreeMenu.textContent()) ?? "");
await page.keyboard.press("Shift+L");
const barre = page.locator("[data-planche-sol-plinthes-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Maj+L choisit l'outil Sol et plinthes", (await page.evaluate(() => window.fadiPlanche.outil())) === "sol-plinthes");
const texteBarre = (await barre.textContent()) ?? "";
const vides = await barre.locator("[data-planche-sol-plinthes-champ]").evaluateAll((l) => l.filter((x) => x.value === "").length);
check("barre : nom et raccourci, trois champs vides au départ", (await barre.locator('.planche-options-tete[title="Sol et plinthes (Ctrl+Maj+Espace, Maj+B, Maj+L)"]').count()) === 1 && vides === 3, texteBarre);
const centre = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2 - 0.3, z: z0 };
const pasSans = await pas();
e = await viser(centre);
await page.mouse.click(e.x, e.y);
await page.waitForFunction(() => document.body.textContent.includes("Tapez au moins l'épaisseur du sol, ou la hauteur et l'épaisseur de la plinthe."));
check("sans valeurs : refusé avec son motif, rien dans l'historique", (await pas()) === pasSans && (await entrees()).length === 0);

// --- Valeurs saisies : génération ---------------------------------------------------------------------------------------------
await barre.locator("[data-planche-sol-plinthes-champ='sol']").fill("0,05");
await barre.locator("[data-planche-sol-plinthes-champ='hauteur']").fill("0,08");
await barre.locator("[data-planche-sol-plinthes-champ='epaisseur']").fill("0,015");
await vue.focus();
e = await viser(centre);
await page.waitForFunction((id) => window.fadiPlanche.etatOutil()?.cible === id, local.id);
check("survol : le local est visé", true);
await page.screenshot({ path: `${OUT}/1-survol.png` });
await page.mouse.click(e.x, e.y);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.solsPlinthes ?? {}).length === 1);
let [s] = await entrees();
m = await modele();
check(
  "clic : sol et plinthe générés en un pas, au niveau du local",
  (await pas()) === pasSans + 1 && !!m.racine.occurrences[s.occurrenceSol] && !!m.racine.occurrences[s.occurrencePlinthe] && s.local === local.id && (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Sol et plinthes",
);
await page.screenshot({ path: `${OUT}/2-genere.png` });

// --- Double-clic sur le sol : panneau ---------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
e = await viser({ ...centre, z: z0 + 0.05 });
await page.mouse.dblclick(e.x, e.y);
const panneau = page.locator("[data-planche-panneau='sol-plinthes']");
await panneau.waitFor();
check("double-clic : panneau ouvert, pas d'entrée dans le groupe", (await page.evaluate(() => window.fadiPlanche.dans())) === undefined && (await panneau.locator("[data-planche-sol-plinthes]").getAttribute("data-planche-sol-plinthes")) === s.id);
const textePanneau = (await panneau.textContent()) ?? "";
const longueur = async () => Number(await panneau.locator("[data-planche-sol-plinthes-longueur]").getAttribute("data-planche-sol-plinthes-longueur"));
check(
  "panneau : local lu, une coupure, longueur = pourtour moins la porte",
  [`Sol et plinthes du local ${local.numero}`, "(rouverts par double-clic)", "lus, jamais saisis ici", "État : suit son local et ses baies.", "Régénérer", "Retirer le sol", "Retirer la plinthe"].every((x) => textePanneau.includes(x)) &&
    (await panneau.locator("[data-planche-sol-plinthes-coupures]").getAttribute("data-planche-sol-plinthes-coupures")) === "1" &&
    Math.abs((await longueur()) - (perimetre - porte.largeur)) < 1e-3,
  `${textePanneau.slice(0, 300)} | ${await longueur()}`,
);
await page.screenshot({ path: `${OUT}/3-rouvert.png` });
const pas1 = await pas();
const hauteur = panneau.locator("[data-planche-sol-plinthes-valeur='hauteur']");
await hauteur.fill("0,10");
await hauteur.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.solsPlinthes[id].hauteur === 0.1, s.id);
check("hauteur 0,10 : régénérés en un pas, même identifiant", (await pas()) === pas1 + 1 && (await entrees()).length === 1);

// --- La porte change de largeur dans Info entité : la plinthe suit, dans le même pas ----------------------------------------
await page.evaluate((occ) => window.fadiPlanche.choisir([occ]), w.occurrence);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "mur");
await info.locator("[data-planche-baies]").waitFor();
const pas2 = await pas();
const empreinteAvant = (await entrees())[0].empreinte;
const largeurPorte = info.locator(`[data-planche-baie='${porte.id}'] [data-planche-baie-cellule='largeur']`);
await largeurPorte.fill("0,90");
await largeurPorte.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies[0].largeur === 0.9);
[s] = await entrees();
check("porte à 0,90 : la plinthe suit dans le même pas", (await pas()) === pas2 + 1 && s.empreinte !== empreinteAvant);
await page.screenshot({ path: `${OUT}/4-porte-changee.png` });

// --- Retirer la plinthe -------------------------------------------------------------------------------------------------------
await vue.focus();
e = await viser({ ...centre, z: z0 + 0.05 });
await page.mouse.dblclick(e.x, e.y);
await panneau.waitFor();
check("panneau rouvert : longueur suivie (porte à 0,90)", Math.abs((await longueur()) - (perimetre - 0.9)) < 1e-3, String(await longueur()));
await panneau.locator("[data-planche-sol-plinthes-retirer-plinthe]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.solsPlinthes ?? {})[0]?.occurrencePlinthe === null);
[s] = await entrees();
m = await modele();
check("Retirer la plinthe : le sol reste", !!m.racine.occurrences[s.occurrenceSol] && s.hauteur === null);
// Plinthe rajoutée depuis le panneau : la hauteur attend l'épaisseur, puis les deux ensemble la génèrent en un pas.
const pasAvantAjout = await pas();
const champHauteur = panneau.locator("[data-planche-sol-plinthes-valeur='hauteur']");
await champHauteur.fill("0,08");
await champHauteur.press("Enter");
await page.waitForTimeout(200);
const enAttente = (await pas()) === pasAvantAjout && ((await page.locator("body").textContent()) ?? "").includes("tapez aussi l'autre valeur");
const champEpaisseur = panneau.locator("[data-planche-sol-plinthes-valeur='epaisseur']");
await champEpaisseur.fill("0,015");
await champEpaisseur.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.solsPlinthes ?? {})[0]?.occurrencePlinthe !== null);
[s] = await entrees();
check("plinthe rajoutée au panneau : hauteur en attente, puis les deux en un pas", enAttente && (await pas()) === pasAvantAjout + 1 && s.hauteur === 0.08 && s.epaisseur === 0.015, JSON.stringify(s));
await vue.focus();
await page.keyboard.press("Escape");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
