/**
 * Recette « Menuiserie générée depuis la baie » de la Planche (famille F07, lot 5, point 99 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot5a-pose.png` et `f07-lot5b-rouverte.png`) :
 * - un mur droit de 4 m et une fenêtre F1 posée à l'outil Baie ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+F choisit l'outil Menuiserie ; la famille Bâtiment le liste ;
 * - barre d'options : nom et raccourci, champs vides (Fadi ne fournit aucune valeur) ; un clic sur F1 sans valeurs est
 *   refusé avec son motif, rien n'entre dans l'historique ;
 * - valeurs saisies : la baie visée est surlignée, un clic génère la menuiserie en un pas, liée à F1 ;
 * - double-clic : le panneau de la menuiserie s'ouvre (pas d'entrée dans le groupe), baie lue, valeurs ; dormant changé :
 *   régénérée en un pas, même identifiant ;
 * - largeur de F1 changée dans Info entité : la menuiserie suit sa baie dans le même pas ;
 * - Retirer la menuiserie : groupe et lien retirés, la baie reste ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-menuiserie node apps/web/e2e/planche-menuiserie.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-menuiserie";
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
await inscrireDansLaPage(page, `menuiserie-${Date.now()}@example.com`, "planche-menuiserie-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const menuiseries = async () => Object.values((await modele()).annotations?.menuiseriesGenerees ?? {});
const vue = page.locator("[data-planche-vue]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.3;
const cy = boite.y + boite.height * 0.6;
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
/** Étendue (monde) des sommets du groupe d'une occurrence, le long de x. */
const etendueX = (m, occ) => {
  const o = m.racine.occurrences[occ];
  const xs = Object.values(m.definitions[o.definition].contenu.sommets).map((s) => s.position.x);
  return Math.max(...xs) - Math.min(...xs);
};

// --- Un mur droit de 4 m (0,20 × 2,50) et une fenêtre F1 au milieu ----------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 120, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("4");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
let [w] = await murs();
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:baie']").waitFor();
await page.keyboard.press("b");
await page.locator("[data-planche-baie-barre]").waitFor();
const milieu = await pointVisiblePlanche(page, { x: (w.axe[0].x + w.axe[1].x) / 2, y: (w.axe[0].y + w.axe[1].y) / 2, z: 2.5 });
await page.mouse.move(milieu.x - 20, milieu.y, { steps: 4 });
await page.mouse.move(milieu.x, milieu.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.click(milieu.x, milieu.y);
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = await murs();
const f1 = w.baies[0];
check("fenêtre F1 posée", f1.id === "F1" && f1.genre === "fenetre", JSON.stringify(f1));
// Centre de F1 (monde) : le long de l'axe, à mi-hauteur de la baie.
const u = { x: w.axe[1].x - w.axe[0].x, y: w.axe[1].y - w.axe[0].y };
const L = Math.hypot(u.x, u.y);
const surAxe = (s, z) => ({ x: w.axe[0].x + (u.x / L) * s, y: w.axe[0].y + (u.y / L) * s, z });
const centreF1 = surAxe(f1.distance + f1.largeur / 2, w.axe[0].z + f1.allege + f1.hauteur / 2);

// --- Outil Menuiserie par le menu par familles ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entreeMenu = page.locator("[data-planche-deux-temps-commande='outil:menuiserie']");
await entreeMenu.waitFor();
check("famille Bâtiment : l'outil Menuiserie est listé", ((await entreeMenu.textContent()) ?? "").includes("Menuiserie"), (await entreeMenu.textContent()) ?? "");
await page.keyboard.press("Shift+F");
const barre = page.locator("[data-planche-menuiserie-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Maj+F choisit l'outil Menuiserie", (await page.evaluate(() => window.fadiPlanche.outil())) === "menuiserie");
const texteBarre = (await barre.textContent()) ?? "";
const vides = await barre.locator("[data-planche-menuiserie-champ]").evaluateAll((l) => l.filter((x) => x.value === "").map((x) => x.getAttribute("data-planche-menuiserie-champ")));
check("barre : nom et raccourci, champs de valeurs vides au départ", (await barre.locator('.planche-options-tete[title="Menuiserie (Ctrl+Maj+Espace, Maj+B, Maj+F)"]').count()) === 1 && ["dormant", "profondeur", "ouvrant", "vitrage", "seuil", "decalage", "petitBois"].every((c) => vides.includes(c)), `${texteBarre} | ${vides.join(",")}`);
const pasSans = await pas();
let e = await viser(centreF1);
await page.mouse.click(e.x, e.y);
await page.waitForFunction(() => document.body.textContent.includes("Dormant : tapez une largeur positive."));
check("sans valeurs : refusé avec son motif, rien dans l'historique", (await pas()) === pasSans && (await menuiseries()).length === 0);

// --- Valeurs saisies : génération dans F1 -----------------------------------------------------------------------------------
const valeurs = { dormant: "0,07", profondeur: "0,07", ouvrant: "0,06", vitrage: "0,024", seuil: "0", decalage: "0,05", colonnes: "2", rangees: "3", petitBois: "0,03" };
for (const [c, v] of Object.entries(valeurs)) await barre.locator(`[data-planche-menuiserie-champ='${c}']`).fill(v);
await vue.focus();
e = await viser(centreF1);
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.cible?.baie === "F1");
check("survol : F1 visée et surlignée", true);
await page.screenshot({ path: `${OUT}/1-survol.png` });
await page.mouse.click(e.x, e.y);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.menuiseriesGenerees ?? {}).length === 1);
let [g] = await menuiseries();
[w] = await murs();
check("clic : menuiserie générée en un pas, liée à F1", (await pas()) === pasSans + 1 && w.baies[0].menuiserie === g.id && g.baie === "F1" && (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Menuiserie");
await page.screenshot({ path: `${OUT}/2-generee.png` });

// --- Double-clic : panneau de la menuiserie ---------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
// Traverse haute du dormant, du côté de poussée (le côté de la baie posée vers le curseur).
const dormantHaut = surAxe(f1.distance + f1.largeur / 2, w.axe[0].z + f1.allege + f1.hauteur - 0.035);
e = await viser(dormantHaut);
await page.mouse.dblclick(e.x, e.y);
const panneau = page.locator("[data-planche-panneau='menuiserie']");
await panneau.waitFor();
check("double-clic : panneau ouvert, pas d'entrée dans le groupe", (await page.evaluate(() => window.fadiPlanche.dans())) === undefined && (await panneau.locator("[data-planche-menuiserie]").getAttribute("data-planche-menuiserie")) === g.id);
const textePanneau = (await panneau.textContent()) ?? "";
check(
  "panneau : Menuiserie de F1, baie lue, valeurs, Régénérer, Retirer",
  ["Menuiserie de F1", "(rouverte par double-clic)", "lus, jamais saisis ici", "État : suit sa baie.", "Régénérer", "Retirer la menuiserie"].every((x) => textePanneau.includes(x)) &&
    (await panneau.locator("[data-planche-menuiserie-valeur='dormant']").inputValue()) === "0,07",
  textePanneau.slice(0, 400),
);
await page.screenshot({ path: `${OUT}/3-rouverte.png` });
const pas1 = await pas();
const dormant = panneau.locator("[data-planche-menuiserie-valeur='dormant']");
await dormant.fill("0,08");
await dormant.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.menuiseriesGenerees[id].dormant === 0.08, g.id);
check("dormant 0,08 : régénérée en un pas, même identifiant", (await pas()) === pas1 + 1 && (await menuiseries()).length === 1);

// --- La baie s'élargit dans Info entité : la menuiserie suit, dans le même pas ---------------------------------------------
[w] = await murs();
await page.evaluate((occ) => window.fadiPlanche.choisir([occ]), w.occurrence);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "mur");
await info.locator("[data-planche-baies]").waitFor();
const largeurAvant = etendueX(await modele(), (await menuiseries())[0].occurrence);
const pas2 = await pas();
const largeurF1 = info.locator("[data-planche-baie='F1'] [data-planche-baie-cellule='largeur']");
await largeurF1.fill("1,60");
await largeurF1.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies[0].largeur === 1.6);
[g] = await menuiseries();
const largeurApres = etendueX(await modele(), g.occurrence);
check("F1 élargie à 1,60 : la menuiserie suit dans le même pas", (await pas()) === pas2 + 1 && Math.abs(largeurApres - largeurAvant - 0.4) < 1e-6, `${largeurAvant} → ${largeurApres}`);
await page.screenshot({ path: `${OUT}/4-baie-elargie.png` });

// --- Retirer la menuiserie -------------------------------------------------------------------------------------------------
await page.evaluate((occ) => window.fadiPlanche.choisir([occ]), g.occurrence);
await vue.focus();
e = await viser(surAxe(f1.distance + 0.8, w.axe[0].z + f1.allege + f1.hauteur - 0.04));
await page.mouse.dblclick(e.x, e.y);
await panneau.waitFor();
await panneau.locator("[data-planche-menuiserie-retirer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.menuiseriesGenerees ?? {}).length === 0);
[w] = await murs();
const m = await modele();
check("Retirer : groupe et lien retirés, la baie reste", !m.racine.occurrences[g.occurrence] && w.baies.length === 1 && w.baies[0].menuiserie === undefined);
await vue.focus();
await page.keyboard.press("Escape");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette de la menuiserie : tout est conforme.");
