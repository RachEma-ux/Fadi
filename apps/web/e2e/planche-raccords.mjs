/**
 * Recette « Raccord des murs » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 7 : D4-F5-027 ; maquettes
 * `cas-4/maquettes/c1-etape-7a-raccords.png` et `c1-etape-7b-couches.png`) :
 * - champ Couches de la barre de l'outil Mur : l'épaisseur devient leur somme, lue ; un mur en L posé en couches, un groupe
 *   par couche ; Info entité liste les couches ;
 * - trois murs non alignés au même point : jonction non résolue, marquée sur le dessin avec son motif et dans Info entité ;
 * - un mur déplacé dans le plan reprend son axe, ses jonctions et celles de ses voisins sont recalculées (la marque part),
 *   en un pas ; Annuler revient ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-raccords node apps/web/e2e/planche-raccords.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-raccords";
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
await inscrireDansLaPage(page, `raccords-${Date.now()}@example.com`, "planche-raccords-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const nbMurs = (n) => page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n, n);
const vue = page.locator("[data-planche-vue]");
const barre = page.locator("[data-planche-mur-barre]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.4;
const cy = boite.y + boite.height * 0.6;

// --- Couches saisies : l'épaisseur devient leur somme ----------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await barre.waitFor();
await barre.locator("[data-planche-mur-champ='couches']").fill("enduit 0,02 ; brique 0,20 ; isolant 0,12");
await page.waitForFunction(() => document.querySelector("[data-planche-mur-champ='epaisseur']")?.value === "0,34");
const ep = barre.locator("[data-planche-mur-champ='epaisseur']");
check("couches saisies : épaisseur 0,34 lue (somme des couches), champ figé", (await ep.inputValue()) === "0,34" && (await ep.isDisabled()) && (await barre.locator("[data-planche-mur-somme]").count()) === 1);
await barre.locator("[data-planche-mur-champ='couches']").fill("enduit ; 0,20");
check("couches illisibles : signalées, pose bloquée", (await barre.locator("[data-planche-mur-erreur]").count()) === 1 && ((await barre.locator("[data-planche-mur-erreur]").textContent()) ?? "").includes("Couches"));
await barre.locator("[data-planche-mur-champ='couches']").fill("enduit 0,02 ; brique 0,20 ; isolant 0,12");
await page.waitForFunction(() => !document.querySelector("[data-planche-mur-erreur]"));

// --- Mur en L, en couches (4 m puis 3 m) ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 120, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("4");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.mouse.move(cx + 120, cy - 120, { steps: 6 });
await page.keyboard.press("ArrowLeft");
await page.keyboard.type("3");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("Enter");
await nbMurs(1);
let m = await modele();
const [a] = await murs();
const sous = Object.values(m.definitions[m.racine.occurrences[a.occurrence].definition].contenu.occurrences);
check("mur en L posé en couches : trois couches, épaisseur 0,34, un groupe par couche nommé", a.couches?.length === 3 && Math.abs(a.epaisseur - 0.34) < 1e-9 && sous.length === 3 && sous.map((o) => m.definitions[o.definition].nom).sort().join(",") === "brique,enduit,isolant", JSON.stringify(a.couches));
await page.screenshot({ path: `${OUT}/1-mur-en-couches.png` });

await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await info.locator("[data-planche-info-mur]").waitFor({ state: "attached" });
check("Info entité : trois couches listées, épaisseur lue (somme des couches)", (await info.locator("[data-planche-info-mur-couches]").getAttribute("data-planche-info-mur-couches")) === "3" && ((await info.locator("[data-planche-info-mur-epaisseur]").textContent()) ?? "").includes("somme des couches"), (await info.textContent()) ?? "");
await info.screenshot({ path: `${OUT}/2-info-couches.png` });
await page.locator("[data-planche-panneau='info-entite'] .canevas-fermer").evaluate((b) => b.click());

// --- Nœud : trois murs sans couche partant du même point, non alignés ---------------------------------------------------
// Le premier part d'un point libre ; les deux autres partent de son extrémité (milieu de son arête d'about = point d'axe).
await barre.locator("[data-planche-mur-champ='couches']").fill("");
// Épaisseur 0,60 : les coins de l'about restent hors de la tolérance d'accrochage autour du point d'axe.
await barre.locator("[data-planche-mur-champ='epaisseur']").fill("0,60");
const tracer = async (depart, orienter) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  if ((await page.evaluate(() => window.fadiPlanche.outil())) !== "mur") await page.keyboard.press("Control+Shift+M");
  await barre.waitFor();
  await page.mouse.move(depart.x, depart.y, { steps: 4 });
  await page.mouse.click(depart.x, depart.y);
  await orienter(depart);
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
};
await tracer(await pointVisiblePlanche(page, { x: a.axe[0].x - 4, y: a.axe[0].y - 4.5, z: 0 }), async (p) => {
  await page.mouse.move(p.x - 120, p.y, { steps: 6 });
  await page.keyboard.press("ArrowRight");
});
await nbMurs(2);
await page.keyboard.press("ArrowRight");
const premier = (await murs()).find((w) => w.id !== a.id);
const noeud = premier.axe[0];
await tracer(await pointVisiblePlanche(page, noeud), async (p) => {
  await page.mouse.move(p.x + 90, p.y + 120, { steps: 6 });
});
await nbMurs(3);
await tracer(await pointVisiblePlanche(page, noeud), async (p) => {
  await page.mouse.move(p.x + 100, p.y - 110, { steps: 6 });
});
await nbMurs(4);
const marque = page.locator("[data-planche-marque-jonction]");
await page.waitForFunction(() => document.querySelectorAll("[data-planche-marque-jonction='noeud']").length === 1);
check("nœud de trois murs non alignés : une marque sur le dessin, motif au survol", (await marque.count()) === 1 && ((await marque.getAttribute("title")) ?? "").includes("non résolue"));
await page.screenshot({ path: `${OUT}/3-noeud-signale.png` });
const c = (await murs()).find((w) => w.id !== a.id && w.id !== premier.id);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), c.occurrence);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
await deplierInfo(page, "mur");
await info.locator("[data-planche-info-mur-non-resolues]").waitFor();
check("Info entité : jonction non résolue avec son lieu", ((await info.locator("[data-planche-info-mur-non-resolue='noeud']").textContent()) ?? "").includes("non alignés"));
await page.locator("[data-planche-panneau='info-entite'] .canevas-fermer").evaluate((b) => b.click());

// --- Déplacer le mur droit d'un mètre : le nœud se défait, les jonctions sont recalculées, en un pas ------------------
const b = (await murs()).find((w) => w.id === premier.id);
const pas0 = await pas();
await page.evaluate((id) => window.fadiPlanche.choisir([id]), b.occurrence);
await vue.focus();
await page.keyboard.press("Escape");
await page.evaluate((id) => window.fadiPlanche.choisir([id]), b.occurrence);
await page.keyboard.press("m");
const milieu = { x: (b.axe[0].x + b.axe[1].x) / 2, y: (b.axe[0].y + b.axe[1].y) / 2, z: b.axe[0].z };
const pm = await pointVisiblePlanche(page, milieu);
await page.mouse.move(pm.x, pm.y, { steps: 4 });
await page.mouse.click(pm.x, pm.y);
await page.mouse.move(pm.x - 80, pm.y, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("1");
await page.keyboard.press("Enter");
await page.waitForFunction(({ id, x }) => Math.abs(Math.abs((window.fadiPlanche.modele().annotations?.murs?.[id]?.axe[0].x ?? x) - x) - 1) < 1e-6, { id: b.id, x: b.axe[0].x });
m = await modele();
const b2 = m.annotations.murs[b.id];
const t = m.racine.occurrences[b2.occurrence].transformation;
check("mur déplacé : son axe a suivi, son groupe reconstruit sans transformation, en un pas", (await pas()) === pas0 + 1 && Math.abs(t[3]) < 1e-9 && Math.abs(t[7]) < 1e-9, JSON.stringify({ pas: (await pas()) - pas0, axe: b2.axe }));
const sel = await page.evaluate(() => window.fadiPlanche.selection());
check("la sélection suit le mur reconstruit (nouvelle occurrence, aucune occurrence effacée)", sel.includes(b2.occurrence) && sel.every((id) => !!m.racine.occurrences[id]), JSON.stringify({ sel, occ: b2.occurrence }));
await page.waitForFunction(() => document.querySelectorAll("[data-planche-marque-jonction]").length === 0);
check("le nœud défait : la marque est partie, le L restant est raccordé", (await marque.count()) === 0);
await page.screenshot({ path: `${OUT}/4-mur-deplace.png` });

await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-marque-jonction='noeud']").length === 1);
check("Annuler : le mur revient, la marque aussi", Math.abs((await modele()).annotations.murs[b.id].axe[0].x - b.axe[0].x) < 1e-9);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du raccord des murs : tous les contrôles passent.");
