/**
 * Recette « Niveau brut et niveau fini » de la Planche (cas 4 du catalogue, lot C1, étape 1b : D4-F5-041 ; maquette
 * `c1-etape-1b-brut-fini.png`) :
 * - le tableau Niveaux montre le brut, l'épaisseur de sol fini saisie dans le tableau, le fini et le fini absolu calculés ;
 *   sans sol fini saisi, « non évalué » ;
 * - le tableau Locaux reçoit le faux plafond saisi au local et la hauteur libre = brut du niveau au-dessus − dalle (lue sur
 *   l'objet dalle rattaché au niveau au-dessus) − faux plafond − sol fini ; une donnée absente : « non évaluée » ;
 * - chaque saisie est un pas d'annulation ; une saisie négative est refusée avec son motif ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-brut-fini node apps/web/e2e/planche-brut-fini.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-brut-fini";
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
await inscrireDansLaPage(page, `brut-fini-${Date.now()}@example.com`, "planche-brut-fini-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const vue = page.locator("[data-planche-vue]");
const niveauxP = page.locator("[data-planche-niveaux]");
const locauxP = page.locator("[data-planche-locaux]");
const fermer = (id) => page.locator(`[data-planche-panneau='${id}'] .canevas-fermer`).evaluate((b) => b.click());
const ouvrir = async (id, panneau) => {
  if ((await panneau.count()) === 0) await page.locator(`[data-planche-panneau-icone='${id}']`).click();
  await panneau.waitFor();
};

// --- Sol de 4 × 3 m au ±0,00 et son local ----------------------------------------------------------------------------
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
const sol = Object.keys(m.racine.faces)[0];
const solAretes = Object.keys(m.racine.aretes);
const sommets = Object.values(m.racine.sommets).map((v) => v.position);
const xMin = Math.min(...sommets.map((p) => p.x));
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
const yMax = Math.max(...sommets.map((p) => p.y));
const centre = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2 };
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+D");
await locauxP.waitFor();
const local = Object.values((await modele()).annotations?.locaux ?? {})[0];
check("local créé sur le sol", local?.face === sol, JSON.stringify(local));
await fermer("locaux");

// --- Niveaux RDC ±0,00 et R+1 +2,85, niveau de référence 375,20 --------------------------------------------------------
await ouvrir("niveaux", niveauxP);
await niveauxP.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await niveauxP.locator("[data-planche-niveau-champ='altitude']").fill("0");
await niveauxP.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await niveauxP.locator("[data-planche-commande='ajouter-niveau']").click();
await niveauxP.locator("[data-planche-niveau]").first().waitFor();
await niveauxP.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
await niveauxP.locator("[data-planche-niveaux-reference]").fill("375,20");
await niveauxP.locator("[data-planche-niveaux-reference]").press("Enter");
await page.waitForFunction(() => document.querySelector("[data-planche-niveau-ngf]")?.getAttribute("data-planche-niveau-ngf") !== "non-evaluee");
const niveaux = Object.values((await modele()).annotations?.niveaux ?? {});
const rdc = niveaux.find((n) => n.nom === "RDC");
const r1 = niveaux.find((n) => n.nom === "R+1");
const entetes = await niveauxP.locator("thead th").evaluateAll((l) => l.map((x) => x.textContent.trim()));
check("colonnes Brut, Sol fini, Fini, Fini absolu, Hauteur d'étage", entetes.slice(0, 6).join("|") === "Niveau|Brut|Sol fini|Fini|Fini absolu|Hauteur d'étage", entetes.join("|"));
check("sans sol fini saisi : fini et fini absolu « non évalué »", (await niveauxP.locator(`[data-planche-niveau='${rdc.id}'] [data-planche-niveau-fini]`).getAttribute("data-planche-niveau-fini")) === "non-evalue" && (await niveauxP.locator(`[data-planche-niveau='${rdc.id}'] [data-planche-niveau-fini-ngf]`).getAttribute("data-planche-niveau-fini-ngf")) === "non-evaluee");

// --- Dalle de R+1 : rectangle au niveau de travail R+1, poussé de 0,25 m vers le bas, groupé -------------------------
await niveauxP.locator(`[data-planche-niveau='${r1.id}']`).click();
await niveauxP.locator("[data-planche-commande='travailler-niveau']").click();
await fermer("niveaux");
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("r");
const a = await ecran({ x: xMin - 1, y: yMin - 1, z: 2.85 });
const b = await ecran({ x: xMax + 1, y: yMax + 1, z: 2.85 });
await page.mouse.move(a.x, a.y, { steps: 4 });
await page.mouse.click(a.x, a.y);
await page.mouse.move(b.x, b.y, { steps: 6 });
await page.keyboard.type("6;5");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 2);
await page.keyboard.press("Space");
m = await modele();
const dessus = Object.keys(m.racine.faces).find((f) => f !== sol);
await page.keyboard.press("Escape");
await page.keyboard.press("p");
const c = await ecran({ ...centre, z: 2.85 });
await page.mouse.move(c.x, c.y, { steps: 4 });
await page.mouse.click(c.x, c.y);
await page.mouse.move(c.x, c.y + 40, { steps: 4 });
await page.keyboard.type("-0,25");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 7);
await page.keyboard.press("Space");
m = await modele();
const zs = Object.values(m.racine.sommets).map((v) => v.position.z).filter((z) => z > 1);
check("dalle de 0,25 m sous +2,85 m", Math.abs(Math.max(...zs) - 2.85) < 1e-6 && Math.abs(Math.min(...zs) - 2.6) < 1e-6, `${Math.min(...zs)} → ${Math.max(...zs)}`);
await page.evaluate(({ sol: s, aretes }) => {
  const r = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(r.faces).filter((f) => f !== s), ...Object.keys(r.aretes).filter((x) => !aretes.includes(x))]);
}, { sol, aretes: solAretes });
await vue.focus();
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
m = await modele();
const occ = Object.values(m.racine.occurrences)[0];
check("la dalle groupée est rattachée à R+1 (niveau de travail)", occ.niveau === r1.id && !!m.racine.faces[sol] && !!dessus, String(occ.niveau));
await page.keyboard.press("Escape");

// --- Sol fini saisi dans le tableau Niveaux -------------------------------------------------------------------------
await ouvrir("niveaux", niveauxP);
const pas0 = await pas();
const solFini = niveauxP.locator(`[data-planche-niveau-sol-fini='${rdc.id}']`);
await solFini.fill("0,08");
await solFini.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
const ligneRdc = niveauxP.locator(`[data-planche-niveau='${rdc.id}']`);
check("sol fini 0,08 enregistré au RDC en un pas", (await modele()).annotations.niveaux[rdc.id].solFini === 0.08);
check("fini +0,08 m et fini absolu 375,28 m calculés", Math.abs(Number(await ligneRdc.locator("[data-planche-niveau-fini]").getAttribute("data-planche-niveau-fini")) - 0.08) < 1e-9 && Math.abs(Number(await ligneRdc.locator("[data-planche-niveau-fini-ngf]").getAttribute("data-planche-niveau-fini-ngf")) - 375.28) < 1e-9 && ((await ligneRdc.textContent()) ?? "").includes("375,28 m"), (await ligneRdc.textContent()) ?? "");
check("aide du tableau : brut et fini", ((await niveauxP.locator("[data-planche-niveaux-fini-aide]").textContent()) ?? "").includes("niveau fini ajoute l'épaisseur de sol"));
await page.screenshot({ path: `${OUT}/1-niveaux-brut-fini.png` });
await niveauxP.locator(`[data-planche-niveau-sol-fini='${r1.id}']`).fill("-0,1");
await niveauxP.locator(`[data-planche-niveau-sol-fini='${r1.id}']`).press("Enter");
await niveauxP.locator("[data-planche-niveaux-erreur='sol-fini']").waitFor();
check("un sol fini négatif est refusé avec son motif, sans pas", (await pas()) === pas0 + 1 && (await modele()).annotations.niveaux[r1.id].solFini === undefined);
await niveauxP.locator(`[data-planche-niveau-sol-fini='${r1.id}']`).fill("");
await niveauxP.locator(`[data-planche-niveau-sol-fini='${r1.id}']`).press("Enter");
await fermer("niveaux");

// --- Faux plafond saisi au local, hauteur libre ----------------------------------------------------------------------
await ouvrir("locaux", locauxP);
const ligne = locauxP.locator(`[data-planche-local='${local.id}']`);
const libre = () => ligne.locator("[data-planche-local-hauteur-libre]").getAttribute("data-planche-local-hauteur-libre");
check("sans faux plafond saisi : hauteur libre « non évaluée »", (await libre()) === "non-evaluee" && ((await ligne.textContent()) ?? "").includes("non évaluée"));
const fp = locauxP.locator(`[data-planche-local-faux-plafond='${local.id}']`);
const pas1 = await pas();
await fp.fill("0,22");
await fp.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
check("hauteur libre 2,30 m = 2,85 − 0,25 − 0,22 − 0,08", Math.abs(Number(await libre()) - 2.3) < 1e-9 && ((await ligne.textContent()) ?? "").includes("2,30 m"), String(await libre()));
check("aide : dalle lue sur l'objet, aucune hauteur minimale contrôlée", ((await locauxP.locator("[data-planche-locaux-libre-aide]").textContent()) ?? "").includes("Aucune hauteur minimale"));
await page.screenshot({ path: `${OUT}/2-locaux-hauteur-libre.png` });
await fp.fill("0");
await fp.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 2, pas1);
check("faux plafond 0,00 saisi : hauteur libre 2,52 m", Math.abs(Number(await libre()) - 2.52) < 1e-9, String(await libre()));
await fp.fill("-1");
await fp.press("Enter");
await locauxP.locator("[data-planche-locaux-erreur='faux-plafond']").waitFor();
check("un faux plafond négatif est refusé avec son motif, sans pas", (await pas()) === pas1 + 2);
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
// État observable : le tableau et le champ sont redessinés après le retour d'historique (jamais lus avant).
await attendu(page.waitForFunction((id) => {
  const champ = document.querySelector(`[data-planche-local-faux-plafond='${id}']`);
  const l = document.querySelector(`[data-planche-local='${id}'] [data-planche-local-hauteur-libre]`);
  return champ?.value === "0,22" && Math.abs(Number(l?.getAttribute("data-planche-local-hauteur-libre")) - 2.3) < 1e-9;
}, local.id, { timeout: 10000 }), "faux plafond et hauteur libre rendus par Annuler");
check("Annuler rend 0,22 et 2,30 m", Math.abs(Number(await libre()) - 2.3) < 1e-9 && (await fp.inputValue()) === "0,22");

// --- Dalle détachée de R+1 : la hauteur libre n'est plus évaluée ----------------------------------------------------
await page.evaluate((id) => window.fadiPlanche.choisir([id]), occ.id);
await fermer("locaux");
await ouvrir("niveaux", niveauxP);
await niveauxP.locator(`[data-planche-niveau='${rdc.id}']`).click();
await niveauxP.locator("[data-planche-commande='rattacher-niveau']").click();
await page.waitForFunction(({ o, n }) => window.fadiPlanche.modele().racine.occurrences[o]?.niveau === n, { o: occ.id, n: rdc.id });
await fermer("niveaux");
await ouvrir("locaux", locauxP);
check("dalle rattachée à un autre niveau : hauteur libre « non évaluée »", (await libre()) === "non-evaluee");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette brut / fini : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette brut / fini : tous les contrôles passent.");
