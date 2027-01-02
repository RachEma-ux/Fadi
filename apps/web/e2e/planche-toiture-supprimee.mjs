/**
 * Recette G1-007 et X-213 : murs d'une toiture supprimée, lucarne pointée.
 * - la toiture supprimée au clavier rend sa hauteur au mur qui la suivait, en un seul pas, et il se scinde ; Annuler rend tout ;
 * - le même mur sous une balise verrouillée reste tel quel, et l'avis le nomme ;
 * - lucarne : un clic hors du toit retire l'aperçu du clic précédent, « Valider » et Entrée ne posent rien ;
 * - lucarne : sous un mur verrouillé, l'aperçu est refusé avant la pose, et la barre dit pourquoi ;
 * - aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-toiture-supprimee LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-toiture-supprimee.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const P = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-toiture-supprimee";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// --- Dessin : un mur sous toiture, balise « Existant » verrouillée ; un second mur libre, raccordé en L ------------------------------
const reussi = (r) => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
const reglages = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" };
const v = (x, y) => ({ x, y, z: 0 });
const murs = reussi(P.poserMurs(P.modeleVide(), [[v(0, 0), v(4, 0)], [v(4, 0), v(4, 3)]], reglages));
const [NORD, EST] = murs.ids;
const toit = reussi(P.poserToiture(murs.modele, [v(-1, -1), v(5, -1), v(5, 1), v(-1, 1)], { type: "deux-pans", pente: 30, epaisseur: 0.2, decalage: 2.5, murs: [NORD] }, null));
let dessin = toit.modele;
const occ = (id) => dessin.annotations.murs[id].occurrence;
dessin = P.renommerOccurrence(dessin, occ(NORD), "Mur nord").modele;
dessin = P.renommerOccurrence(dessin, occ(EST), "Mur est").modele;
let BALISE = "";
dessin = P.modifierAnnotations(dessin, (a, id) => {
  BALISE = id("b");
  a.balises[BALISE] = { id: BALISE, nom: "Existant", couleur: "#8d8d8d", visible: true };
}).modele;
dessin = P.modifierBalise(P.baliserOccurrences(dessin, [occ(NORD)], BALISE).modele, BALISE, { verrouillee: true }).modele;
const brouillon = (modele) => JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2026-12-25T00:00:00.000Z", modele });
const TOIT = dessin.annotations.toitures[toit.id].occurrence;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 800 }, deviceScaleFactor: 2, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) }));
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `g1007-${Date.now()}@example.com`, "planche-g1007-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await semer(page, { texte: brouillon(dessin), id: occ(NORD) });

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
/** Fiche, groupe et forme du mur : tout ce qui ne doit pas changer. */
const forme = (id) => page.evaluate((w) => {
  const m = window.fadiPlanche.modele(), f = m.annotations.murs[w], o = m.racine.occurrences[f.occurrence];
  return JSON.stringify([f, o, m.definitions[o.definition]]);
}, id);
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
const texte = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const PHRASE = EN
  ? "Wall “Mur nord” stays as it is: its tag “Existant” is locked. Unlock it (Tags panel) to change the wall."
  : "Le mur « Mur nord » reste tel quel : sa balise « Existant » est verrouillée. Déverrouillez-la (panneau Balises) pour le modifier.";

const LIBRE = P.modifierBalise(dessin, BALISE, { verrouillee: false }).modele;
const sommet = () => page.evaluate((w) => {
  const m = window.fadiPlanche.modele(), o = m.racine.occurrences[m.annotations.murs[w].occurrence];
  return Number(Math.max(...Object.values(m.definitions[o.definition].contenu.sommets).map((s) => s.position.z)).toFixed(4));
}, NORD);
const scindable = async () => P.scinderMur(await page.evaluate(() => window.fadiPlanche.modele()), NORD, 2).ok;
const avis = page.locator("[data-planche-murs-verrouilles]");
const supprimerToit = async () => {
  await choisir([TOIT]);
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Delete");
  await page.waitForFunction((o) => !window.fadiPlanche.modele().racine.occurrences[o], TOIT);
};

// --- Toiture supprimée : le mur libre reprend sa hauteur --------------------------------------------------------------------
await semer(page, { texte: brouillon(LIBRE), id: occ(NORD) });
const haut = await sommet(), avant = await forme(NORD), pas0 = await pas();
check("au départ : mur monté sous la toiture, il ne se scinde pas", haut > 2.6 && !(await scindable()), `${haut} m`);
await supprimerToit();
check("toiture supprimée : le mur reprend 2,50 m, en un seul pas", (await sommet()) === 2.5 && (await pas()) === pas0 + 1, `${await sommet()} m`);
check("le mur se scinde de nouveau, sans avis", (await scindable()) && (await avis.count()) === 0);
await page.screenshot({ path: `${OUT}/1-mur-detache-${SUITE}.png` });
await page.keyboard.press("Control+z");
await page.waitForFunction((o) => !!window.fadiPlanche.modele().racine.occurrences[o], TOIT);
check("Annuler rend la toiture et le mur", (await forme(NORD)) === avant && (await pas()) === pas0);

// --- Lucarne pointée : un clic refusé retire l'aperçu d'avant ----------------------------------------------------------------
const barre = page.locator("[data-planche-toiture-barre]");
const etatApercu = () => barre.locator("[role='status'][data-planche-toiture-apercu]").getAttribute("data-planche-toiture-apercu");
const ouvrirLucarne = async () => {
  await choisir([TOIT]);
  await page.locator("[data-planche-cadrer]").first().click();
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.keyboard.press("o");
  await barre.waitFor();
  await barre.locator("[data-planche-toiture-mode-valeur='lucarne']").click();
  for (const [c, x] of [["largeur", "0.5"], ["profondeur", "0.3"], ["hauteur", "0.3"]]) await barre.locator(`[data-planche-lucarne-champ='${c}']`).fill(x);
};
const vuePlanche = page.locator("[data-planche-vue] canvas").first();
const cliquer = async (x, y) => { const c = await vuePlanche.boundingBox(); await page.mouse.click(c.x + c.width * x, c.y + c.height * y); };
/** Clique le toit : le champ X montre alors le point désigné. */
const pointerToit = async () => {
  // Points du modèle, au milieu de chaque pan : le clic suit le toit quelle que soit la perspective de la vue.
  for (const point of [{ x: 2, y: -0.5, z: 2.8 }, { x: 2, y: 0.5, z: 2.8 }, { x: 1, y: -0.5, z: 2.8 }]) {
    const c = await pointVisiblePlanche(page, point);
    await page.mouse.click(c.x, c.y);
    if (await barre.locator("[data-planche-lucarne-champ='x']").getAttribute("placeholder")) return true;
  }
  return false;
};
if (!TELEPHONE) {
  await ouvrirLucarne();
  check("un clic désigne un pan du toit, l'aperçu est prêt", (await pointerToit()) && (await etatApercu()) === "pret", await etatApercu());
  await cliquer(0.75, 0.25);
  check("clic hors du toit : refusé, le point d'avant n'est plus désigné", (await etatApercu()) === "refus" && !(await barre.locator("[data-planche-lucarne-champ='x']").getAttribute("placeholder")), await etatApercu());
  await page.screenshot({ path: `${OUT}/2-clic-refuse-${SUITE}.png` });
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Enter");
  check("Entrée ne pose rien", (await pas()) === pas0 && !(await page.evaluate((t) => window.fadiPlanche.modele().annotations.toitures[t].lucarnes?.length, toit.id)));
}

// --- Mur sous une balise verrouillée ------------------------------------------------------------------------------------------
await semer(page, { texte: brouillon(dessin), id: occ(NORD) });
const tenu = await forme(NORD);
if (!TELEPHONE) {
  await ouvrirLucarne();
  check("lucarne sous un mur verrouillé : un clic désigne le pan", await pointerToit());
  const dit = await texte(barre.locator("[role='status'][data-planche-toiture-apercu]"));
  check("l'aperçu est refusé avant la pose, et la barre nomme le mur", (await etatApercu()) === "refus" && dit.includes(PHRASE), dit);
  await page.screenshot({ path: `${OUT}/3-lucarne-refusee-${SUITE}.png` });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
}
await supprimerToit();
await avis.waitFor();
check("toiture supprimée : le mur verrouillé reste tel quel, l'avis le nomme", (await forme(NORD)) === tenu && (await texte(avis)) === PHRASE, await texte(avis));
await page.screenshot({ path: `${OUT}/4-mur-verrouille-${SUITE}.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette G1-007 et X-213 : tout est vert." : `Recette G1-007 et X-213 : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
