/**
 * Recette : un outil ne lit que la copie ouverte d'un composant posé plusieurs fois.
 * Composant posé deux fois, l'un tourné de 30°, l'autre loin et en miroir ; le premier est ouvert, tout y est choisi.
 * - Retourner : le plan bleu passe par le centre de la copie ouverte, la pièce symétrique reste à sa place ;
 * - la case Mesures écrit le nombre dans la langue de l'écran ;
 * - Échap et un seul Annuler rendent le dessin ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-retourner-copie LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-retourner-copie.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-retourner-copie";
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
await inscrireDansLaPage(page, `pl1ret-${Date.now()}@example.com`, "planche-pl1ret-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const texte = readFileSync(new URL("./donnees/planche-echelle-objet.json", import.meta.url), "utf8");
await semer(page, { texte, id: Object.keys(JSON.parse(texte).modele.racine.occurrences)[0] });
const [droite, miroir] = Object.keys(await page.evaluate(() => window.fadiPlanche.modele().racine.occurrences));
await page.locator("[data-planche-cadrer]").first().click();
const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();

/** Point du dessin de l'objet (repère de sa définition) à l'écran. */
const ecran = async (id, p) => {
  const q = await page.evaluate(([i, p]) => { const M = window.fadiPlanche.modele().racine.occurrences[i].transformation, l = (k) => M[k] * p[0] + M[k + 1] * p[1] + M[k + 2] * p[2] + M[k + 3]; return window.fadiPlanche.versEcran({ x: l(0), y: l(4), z: l(8) }); }, [id, p]);
  const c = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  return { x: q.x + c.x, y: q.y + c.y };
};
const photo = async (nom) => { await page.locator("[data-planche-etat]").evaluate((e) => e.scrollIntoView({ block: "center" })); await page.screenshot({ path: `${OUT}/${SUITE}-${nom}.png` }); };
const etat = () => page.evaluate((i) => {
  const m = window.fadiPlanche.modele(), M = m.racine.occurrences[i].transformation;
  const l = Object.values(m.definitions[m.racine.occurrences[i].definition].contenu.sommets).map(({ position: p }) => [0, 4, 8].map((k) => (M[k] * p.x + M[k + 1] * p.y + M[k + 2] * p.z + M[k + 3]).toFixed(6)).join(";"));
  return { pas: window.fadiPlanche.pas(), z: [...new Set(l.map((x) => Number(x.split(";")[2])))].sort((a, b) => a - b) };
}, droite);

// L'autre copie est levée de 5 m : elle fausserait le centre du plan bleu.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), miroir);
await page.keyboard.press("m");
await page.waitForFunction(() => window.fadiPlanche.outil() === "deplacer");
const c = await page.locator("[data-planche-vue] canvas").first().boundingBox();
// Au téléphone, la barre d'actions d'une sélection couvre le haut du dessin : un point de la copie que rien ne couvre.
let base = null;
for (const p of [[2, 1.5, 2], [2, 1.5, 1], [2, 1.5, 0], [1, 1.5, 0], [0, 0, 0], [4, 0, 0]]) {
  const q = await ecran(miroir, p);
  if (await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === "CANVAS", q)) { base = q; break; }
}
check("la seconde copie est dans la vue", base !== null && base.x > c.x && base.x < c.x + c.width);
await page.mouse.click(base.x, base.y);
await page.locator("#planche-mesures").fill("<0;0;5>");
await page.locator("#planche-mesures").press("Enter");
await page.waitForFunction(() => window.fadiPlanche.pas() === 1);
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
const depart = await etat(), dedans = await ecran(droite, [2, 1.5, 2]);
await page.mouse.dblclick(dedans.x, dedans.y);
await page.waitForFunction((id) => window.fadiPlanche.dans() === id, droite);
await page.keyboard.press("Control+a");
await page.evaluate(() => document.activeElement?.blur?.());
await page.locator("[data-planche-recherche]:visible").first().click();
await page.locator("[data-outils-recherche]").fill(EN ? "flip" : "retourner");
await page.locator("[data-outils-recherche]").press("Enter");
await page.waitForFunction(() => window.fadiPlanche.outil() === "retourner");
const caseMesures = await page.locator("[data-planche-mesures]").inputValue();
check("case Mesures : point décimal en anglais, virgule en français", caseMesures === (EN ? "0.00 m" : "0,00 m"), caseMesures);
await photo("1-plans");
await page.keyboard.press("ArrowUp");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, depart.pas);
const apres = await etat();
check("plan bleu : la pièce symétrique garde sa place, de 0 à 2 m", JSON.stringify(apres.z) === JSON.stringify(depart.z), JSON.stringify(apres.z));
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, depart.pas);
check("un seul Annuler rend le dessin", JSON.stringify(await etat()) === JSON.stringify(depart));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Retourner dans une copie ouverte » : tous les contrôles passent.");
