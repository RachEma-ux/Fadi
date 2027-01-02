/**
 * Recette PL1-212 : « Coller au même endroit ».
 * - un groupe copié à la racine se colle dans un groupe ouvert, tourné de 30° et étiré : mêmes coordonnées du dessin,
 *   au dixième de millimètre, un seul pas ;
 * - le menu Édition, le clic droit et le menu par familles (Ctrl+Maj+Espace, Maj+Q, Maj+V) lancent la même commande ;
 * - coupé puis collé, l'objet retrouve sa place ; l'original encore là, l'avis le dit ; « Coller » garde son décalage ;
 * - sans copie, la commande est grisée ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-coller-meme-endroit LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-coller-meme-endroit.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-coller-meme-endroit";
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
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(15_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `pl1212-${Date.now()}@example.com`, "planche-pl1212-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const texte = readFileSync(new URL("./donnees/planche-arete-groupe.json", import.meta.url), "utf8");
const [groupe, copie] = Object.keys(JSON.parse(texte).modele.racine.occurrences);
await semer(page, { texte, id: groupe });
await page.locator("[data-planche-cadrer]").first().click();
const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();

const NOM = EN ? "Paste in the same place" : "Coller au même endroit";
/** Sommets du dessin de l'objet au bout du chemin, dans l'ordre des coordonnées ; objets du contexte ; pas d'historique. */
const lire = (chemin) => page.evaluate((chemin) => {
  const m = window.fadiPlanche.modele();
  const place = ([a, b, c, d, e, f, g, h, i, j, k, l], p) => ({ x: a * p.x + b * p.y + c * p.z + d, y: e * p.x + f * p.y + g * p.z + h, z: i * p.x + j * p.y + k * p.z + l });
  let c = m.racine;
  const matrices = [];
  for (const id of chemin) { const o = c.occurrences[id]; matrices.unshift(o.transformation); c = m.definitions[o.definition].contenu; }
  return Object.values(c.sommets).map((s) => matrices.reduce((p, M) => place(M, p), s.position)).sort((p, q) => p.x - q.x || p.y - q.y || p.z - q.z);
}, chemin);
const etat = () => page.evaluate(() => ({ pas: window.fadiPlanche.pas(), dans: window.fadiPlanche.dans(), selection: window.fadiPlanche.selection(), racine: Object.keys(window.fadiPlanche.modele().racine.occurrences) }));
const ecartMax = (a, b) => (a.length === b.length && a.length > 0 ? Math.max(...a.map((p) => Math.min(...b.map((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z))))) : Infinity);
const milieu = (l) => ({ x: l.reduce((s, p) => s + p.x, 0) / l.length, y: l.reduce((s, p) => s + p.y, 0) / l.length, z: l.reduce((s, p) => s + p.z, 0) / l.length });
const ecran = async (p) => { const q = await page.evaluate((v) => window.fadiPlanche.versEcran(v), p); return { x: q.x + cadre.x, y: q.y + cadre.y }; };
const texteEtat = () => page.locator("[data-planche-etat]").innerText();
const attendrePas = (n) => page.waitForFunction((n) => window.fadiPlanche.pas() === n, n);
const clavier = async () => {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+KeyQ");
  await page.locator("[data-planche-deux-temps]").first().waitFor();
};

const original = await lire([copie]), place = await ecran(milieu(original)), ouvrir = await ecran(milieu(await lire([groupe])));
// Un point du dessin sans objet ni panneau par-dessus, cherché à chaque clic : la barre d'actions change de taille, et un
// trait à portée du doigt (22 px) donnerait le menu de l'objet.
const trouverVide = async () => {
  const coins = [];
  for (const p of [...(await lire([groupe])), ...original]) coins.push(await ecran(p));
  const objets = { g: Math.min(...coins.map((p) => p.x)) - 30, d: Math.max(...coins.map((p) => p.x)) + 30, h: Math.min(...coins.map((p) => p.y)) - 30, b: Math.max(...coins.map((p) => p.y)) + 30 };
  return page.evaluate(({ x, y, width, height, objets }) => {
    for (let v = 0.05; v < 0.95; v += 0.05) for (const u of [0.5, 0.4, 0.6, 0.3]) { const p = { x: x + width * u, y: y + height * v }; if ((p.x < objets.g || p.x > objets.d || p.y < objets.h || p.y > objets.b) && [-20, 0, 20].every((d) => document.elementFromPoint(p.x + d, p.y + d)?.tagName === "CANVAS")) return p; }
    return null;
  }, { ...cadre, objets });
};
/** Clic droit à la souris, appui long au doigt. */
const menuEn = async (p) => { await page.mouse.click(p.x, p.y, { button: "right" }); await page.getByRole("menuitem", { name: NOM, exact: true }).waitFor(); };

await page.keyboard.press("Escape");
await menuEn(await trouverVide());
check("sans copie, la commande du clic droit est grisée", await page.getByRole("menuitem", { name: NOM, exact: true }).isDisabled());
await page.keyboard.press("Escape");

await page.mouse.click(place.x, place.y);
check("le groupe à copier est choisi", (await etat()).selection[0] === copie);
await page.keyboard.press("Control+c");
const depart = await etat();

// Dans le groupe tourné et étiré.
await page.mouse.dblclick(ouvrir.x, ouvrir.y);
await page.waitForFunction((id) => window.fadiPlanche.dans() === id, groupe);
if (TELEPHONE) {
  await menuEn(await trouverVide());
  await page.screenshot({ path: `${OUT}/${SUITE}-1-menu.png` });
  await page.getByRole("menuitem", { name: NOM, exact: true }).click();
} else {
  await page.getByRole("button", { name: EN ? "Edit" : "Édition", exact: true }).or(page.getByRole("menuitem", { name: EN ? "Edit" : "Édition", exact: true })).first().click();
  const entree = page.locator("[data-planche-menu-bandeau-entree='coller-meme-endroit']");
  await entree.waitFor();
  await page.screenshot({ path: `${OUT}/${SUITE}-1-menu.png` });
  await entree.click();
}
await attendrePas(depart.pas + 1);
const dedans = await etat(), colle = await lire([groupe, dedans.selection[0]]);
check("collé dans le groupe ouvert, au même endroit du dessin à 0,1 mm près, un seul pas", dedans.dans === groupe && dedans.selection.length === 1 && ecartMax(original, colle) < 1e-4, `${ecartMax(original, colle)} m`);
const dit = await texteEtat();
const lisible = await page.locator("[data-planche-message]").evaluate((e) => { const r = e.getBoundingClientRect(), p = e.closest("[data-planche-etat]").getBoundingClientRect(); return r.width > 0 && r.right <= p.right + 1 && r.bottom <= p.bottom + 1; });
check("l'avis dit où c'est collé, lisible en entier", lisible && dit.includes(EN ? "Pasted in the same place." : "Collé au même endroit."), dit);
await page.screenshot({ path: `${OUT}/${SUITE}-2-colle.png` });
await page.keyboard.press("Control+z");
await attendrePas(depart.pas);
check("un seul Annuler le retire", (await etat()).racine.length === depart.racine.length);

// À la racine, par-dessus l'original, par le menu par familles.
await page.keyboard.press("Escape");
await page.keyboard.press("Shift+Escape");
await page.waitForFunction(() => !window.fadiPlanche.dans());
await clavier();
await page.screenshot({ path: `${OUT}/${SUITE}-3-familles.png` });
await page.keyboard.press("Shift+KeyV");
await attendrePas(depart.pas + 1);
const dessus = await etat();
check("menu par familles : collé par-dessus l'original, et c'est dit", ecartMax(original, await lire([dessus.selection[0]])) < 1e-9 && (await texteEtat()).includes(EN ? "on top of the original" : "par-dessus l'original"), await texteEtat());
await page.keyboard.press("Control+z");
await attendrePas(depart.pas);

// Couper, puis remettre en place.
await page.mouse.click(place.x, place.y);
await page.keyboard.press("Control+x");
await attendrePas(depart.pas + 1);
await clavier();
await page.keyboard.press("Shift+KeyV");
await attendrePas(depart.pas + 2);
check("coupé puis collé : l'objet retrouve sa place exacte", ecartMax(original, await lire([(await etat()).selection[0]])) < 1e-9);
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Control+v");
await attendrePas(depart.pas + 3);
const decale = await lire([(await etat()).selection[0]]);
check("« Coller » garde son décalage de 1 m", Math.abs(milieu(decale).x - milieu(original).x - 1) < 1e-9);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Coller au même endroit » : tous les contrôles passent.");
