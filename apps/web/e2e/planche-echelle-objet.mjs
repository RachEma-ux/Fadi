/**
 * Recette PL1-183 : l'Échelle suit les axes d'un objet tourné.
 * - un composant tourné de 30°, puis sa copie tournée autrement et en miroir : la mesure tapée agit sur l'axe montré, les
 *   deux autres côtés et les angles droits restent, l'autre copie ne bouge pas ;
 * - Alt passe au repère Monde, la consigne, le bouton et les options le disent ; l'objet suivant retrouve « Objet » ;
 * - deux objets choisis gardent la boîte du modèle, « Objet » est grisé ; dans un groupe tourné ouvert, la boîte est la
 *   sienne ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-echelle-objet LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-echelle-objet.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { semer } from "./lib-etagere-dynamique.mjs";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-echelle-objet";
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
await inscrireDansLaPage(page, `pl1183-${Date.now()}@example.com`, "planche-pl1183-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const texte = readFileSync(new URL("./donnees/planche-echelle-objet.json", import.meta.url), "utf8");
await semer(page, { texte, id: Object.keys(JSON.parse(texte).modele.racine.occurrences)[0] });
const [droite, miroir] = Object.keys(await page.evaluate(() => window.fadiPlanche.modele().racine.occurrences));
await page.locator("[data-planche-cadrer]").first().click();
const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();

const T = EN ? { objet: "Frame: object", monde: "Frame: world", uniforme: "Shift = Uniform scale" } : { objet: "Repère : objet", monde: "Repère : monde", uniforme: "Maj = Échelle uniforme" };
/** Longueurs des trois côtés de l'objet, plus grand défaut d'équerre, et son placement. */
const lire = (id) => page.evaluate((i) => {
  const M = window.fadiPlanche.modele().racine.occurrences[i].transformation, c = [0, 1, 2].map((k) => [M[k], M[4 + k], M[8 + k]]), n = c.map((a) => Math.hypot(...a));
  const s = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
  return { cotes: [4 * n[0], 3 * n[1], 2 * n[2]].map((x) => Number(x.toFixed(6))), oblique: Math.max(s(c[0], c[1]), s(c[0], c[2]), s(c[1], c[2])) > 1e-9, M: JSON.stringify(M), pas: window.fadiPlanche.pas() };
}, id);
/** Point du dessin de l'objet (repère de sa définition) à l'écran. */
const ecran = async (id, p) => {
  const q = await page.evaluate(([i, p]) => { const M = window.fadiPlanche.modele().racine.occurrences[i].transformation, l = (k) => M[k] * p[0] + M[k + 1] * p[1] + M[k + 2] * p[2] + M[k + 3]; return window.fadiPlanche.versEcran({ x: l(0), y: l(4), z: l(8) }); }, [id, p]);
  const c = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  return { x: q.x + c.x, y: q.y + c.y };
};
const consigne = () => page.locator(".planche-consigne").first().evaluate((e) => e.textContent);
const attendreConsigne = (x) => page.waitForFunction((x) => document.querySelector(".planche-consigne")?.textContent.includes(x), x);
const alt = () => (TELEPHONE ? page.locator("[data-planche-mod='Alt']:visible").first().tap() : page.keyboard.press("Alt"));
const photo = async (nom) => { await page.locator("[data-planche-etat]").evaluate((e) => e.scrollIntoView({ block: "center" })); await page.screenshot({ path: `${OUT}/${SUITE}-${nom}.png` }); };
const choisir = async (ids) => {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.evaluate((i) => window.fadiPlanche.choisir(i), ids);
  await page.keyboard.press("s");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "echelle");
};
const presse = (valeur) => page.locator(`[data-planche-options] button[aria-pressed="true"]`).evaluateAll((l, v) => l.some((e) => e.textContent.trim() === v), valeur);
/** Poignée du milieu d'une face, puis la dimension tapée. */
const dimension = async (id, p, valeur) => {
  const avant = (await lire(id)).pas, q = await ecran(id, p);
  await page.mouse.move(q.x, q.y);
  await page.mouse.click(q.x, q.y);
  await page.waitForFunction(() => document.querySelector("#planche-mesures") && !document.querySelector("#planche-mesures").disabled);
  const champ = page.locator("#planche-mesures");
  await champ.fill(valeur);
  await champ.press("Enter");
  await attendu(page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, avant, { timeout: 5000 }), `mesure ${valeur} appliquée`);
};

await page.locator("[data-planche-cadrer]").first().click();
if (TELEPHONE) {
  await page.mouse.move(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 120);
}
await page.waitForTimeout(400);
const autre = await lire(miroir);
await choisir([droite]);
await attendreConsigne(T.objet);
check("un seul objet : la consigne dit le repère Objet et garde l'échelle uniforme", (await consigne()).includes(T.uniforme), await consigne());
await photo("1-boite");
await dimension(droite, [2, 1.5, 2], "3m");
const haut = await lire(droite);
check("poignée du dessus, 3 m : 4 × 3 × 3", JSON.stringify(haut.cotes) === "[4,3,3]" && !haut.oblique, JSON.stringify(haut.cotes));
await choisir([droite]);
await dimension(droite, [2, 0, 1], "2m");
const profond = await lire(droite);
check("côté tourné de 30°, 2 m : 4 × 2 × 3, angles droits gardés, un seul pas", JSON.stringify(profond.cotes) === "[4,2,3]" && !profond.oblique && profond.pas === haut.pas + 1, JSON.stringify(profond));
check("l'autre copie du composant ne bouge pas", (await lire(miroir)).M === autre.M);
await photo("2-mesure");
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, haut.pas);
check("un seul Annuler rend le côté", JSON.stringify((await lire(droite)).cotes) === "[4,3,3]");

await choisir([droite]);
await attendreConsigne(T.objet);
await alt();
await attendreConsigne(T.monde);
check("Alt : repère Monde, dit par la consigne et par les options", await presse(EN ? "World" : "Monde"));
await photo("3-monde");
await choisir([miroir]);
await attendreConsigne(T.objet);
check("l'objet suivant retrouve le repère Objet", await presse(EN ? "Object" : "Objet"));
// La face x = 0 du miroir : le sens et la dimension restent justes.
await dimension(miroir, [2, 1.5, 2], "1m");
const bas = await lire(miroir);
check("copie en miroir, 1 m : 4 × 3 × 1, dimensions positives", JSON.stringify(bas.cotes) === "[4,3,1]" && !bas.oblique, JSON.stringify(bas.cotes));

await choisir([droite, miroir]);
await page.waitForFunction((x) => !document.querySelector(".planche-consigne")?.textContent.includes(x), T.objet);
const grise = await page.locator("[data-planche-options] button").filter({ hasText: new RegExp(`^${EN ? "Object" : "Objet"}$`) }).first().isDisabled();
check("deux objets : boîte du modèle, « Objet » grisé", grise && (await presse(EN ? "World" : "Monde")));
await photo("4-deux-objets");

// Groupe tourné ouvert : la boîte de ses faces suit ses axes, la mesure aussi.
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
const dedans = await ecran(droite, [2, 1.5, 2]);
await page.mouse.dblclick(dedans.x, dedans.y);
await page.waitForFunction((id) => window.fadiPlanche.dans() === id, droite);
await page.keyboard.press("Control+a");
await page.keyboard.press("s");
await page.waitForFunction(() => window.fadiPlanche.outil() === "echelle");
check("groupe ouvert : la boîte est celle du groupe", await presse(EN ? "Group" : "Groupe"));
const y = () => page.evaluate((i) => { const m = window.fadiPlanche.modele(), l = Object.values(m.definitions[m.racine.occurrences[i].definition].contenu.sommets).map((s) => s.position); return ["x", "y", "z"].map((k) => Number((Math.max(...l.map((p) => p[k])) - Math.min(...l.map((p) => p[k]))).toFixed(6))); }, droite);
await photo("5-groupe-ouvert");
await dimension(droite, [2, 0, 1], "2m");
check("dans le groupe ouvert, 2 m sur le côté montré : seul ce côté change", JSON.stringify(await y()) === "[4,2,2]", JSON.stringify(await y()));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Échelle sur les axes de l'objet » : tous les contrôles passent.");
