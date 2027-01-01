/**
 * Recette F17, heure légale du lieu donnée par le serveur et changements d'heure signalés (panneau Ombres) :
 * - lieu fictif au fuseau de Casablanca, navigateur réglé sur Tokyo : midi le 19 puis le 21 septembre 2026, de part et
 *   d'autre du changement marocain ; l'heure solaire suit la table du serveur, une heure plus tard après le changement ;
 * - fuseau de Zurich : 2:30 le 25 octobre existe deux fois, 2:30 le 29 mars n'existe pas ; le motif reste lisible section
 *   pliée et aucune valeur du soleil n'est donnée ;
 * - serveur muet : heure « non évaluée », jamais remplacée par l'heure solaire ni par la base du navigateur ; la lecture manquée est
 *   dite, et refaite par « Réessayer », au retour du réseau et à la réouverture du panneau ;
 * - fuseau ambigu d'un ancien dessin (« CST ») : dit, jamais interprété ; la liste ne propose que des lieux ;
 * - lieu au pôle : azimut « non évalué », hauteur donnée ;
 * - aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-heure-legale LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-heure-legale.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-heure-legale";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 800 }, deviceScaleFactor: 2, locale: LANGUE, timezoneId: "Asia/Tokyo", ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `heure-legale-${Date.now()}@example.com`, "planche-heure-legale-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);

await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="emplacement"]')?.getAttribute("aria-checked") !== "false");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const icone = async (id) => {
  const b = page.locator(`[data-planche-panneau-icone="${id}"]`);
  await b.scrollIntoViewIfNeeded();
  await b.click();
};
/** Déplie ou replie une section du panneau par son titre. */
const regle = async (nom, ouverte) => {
  const d = page.locator(`details[data-section-pliable="${nom}"]`);
  if ((await d.evaluate((e) => e.open)) !== ouverte) await d.locator("summary").first().click();
};
const deplier = (nom) => regle(nom, true);
const plier = (nom) => regle(nom, false);
await icone("emplacement");
const lieu = page.locator("[data-planche-lieu]");
await lieu.waitFor();
for (const [champ, valeur] of [["lieu", "Lieu fictif"], ["latitude", "33"], ["longitude", "-7,5"], ["nord", "0"]]) {
  const c = lieu.locator(`[data-planche-lieu-champ="${champ}"]`);
  if (!(await c.isVisible())) for (const b of await lieu.locator("details:not([open]) > summary").all()) await b.click();
  await c.fill(valeur);
}
const poserLatitude = async (valeur) => {
  await lieu.waitFor();
  const c = lieu.locator('[data-planche-lieu-champ="latitude"]');
  if (!(await c.isVisible())) for (const b of await lieu.locator("details:not([open]) > summary").all()) await b.click();
  await c.fill(valeur);
  await lieu.locator("[data-planche-lieu-enregistrer]").click();
};
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await icone("ombres");
const ombres = page.locator("[data-planche-ombres]");
await ombres.waitFor();
const regler = async ({ zone, date, heure }) => {
  await deplier("date-heure");
  if (zone) await ombres.locator("[data-planche-ombres-fuseau]").selectOption(zone);
  await ombres.locator('[data-planche-option="date"]').fill(date);
  await ombres.locator('[data-planche-option="heure"]').fill(String(heure));
};
const etat = (attendu) => page.waitForFunction((e) => document.querySelector("[data-planche-ombres]")?.getAttribute("data-planche-ombres-heure") === e, attendu, { timeout: 10_000 }).then(() => true, () => false);
const solaire = async () => Number(await ombres.locator("[data-planche-ombres-solaire]").getAttribute("data-planche-ombres-solaire"));

// --- Maroc : les tables du serveur, jamais un décalage fixe ---------------------------------------------------------------
await regler({ zone: "Africa/Casablanca", date: "2026-09-19", heure: 12 });
check("Casablanca : heure légale évaluée", await etat("legale"));
const avant = await solaire();
await regler({ date: "2026-09-21", heure: 12 });
await page.waitForFunction((a) => Math.abs(Number(document.querySelector("[data-planche-ombres-solaire]").getAttribute("data-planche-ombres-solaire")) - a) > 0.5, avant);
const apres = await solaire();
check("Casablanca, midi les 19 et 21 septembre 2026 : une heure solaire de plus après le changement", Math.abs(apres - avant - 1) < 0.03, `${avant.toFixed(3)} puis ${apres.toFixed(3)}`);
check("19 septembre à +1 h, sans suivre le fuseau du navigateur", Math.abs(avant - (12 - 1 - 0.5 + 0.105)) < 0.02, avant.toFixed(3));
await page.screenshot({ path: `${OUT}/casablanca-${LARGEUR}-${EN ? "en" : "fr"}.png` });

// --- Heure répétée, puis heure sautée --------------------------------------------------------------------------------------
for (const [motif, date, mots] of [
  ["repetee", "2026-10-25", EN ? "occurs twice that day" : "existe deux fois ce jour-là"],
  ["sautee", "2026-03-29", EN ? "does not exist that day" : "n'existe pas ce jour-là"],
]) {
  await regler({ zone: "Europe/Zurich", date, heure: 2.5 });
  check(`${date}, 2:30 : heure non évaluée`, await etat("non-evaluee"));
  const valeurs = await ombres.locator("[data-planche-ombres-soleil] dd").allInnerTexts();
  check(`${date} : aucune valeur du soleil n'est donnée`, valeurs.length === 4 && valeurs.every((v) => v === (EN ? "Not assessed" : "Non évalué")), valeurs.join(" | "));
  await plier("date-heure");
  const avis = page.locator(`[data-planche-f17-fuseau="${motif}"]`);
  check(`${date} : le motif reste lisible section pliée`, (await avis.isVisible()) && (await avis.innerText()).includes(mots), await avis.innerText());
  const resume = (await page.locator('details[data-section-pliable="date-heure"]').innerText()).replace(/\s+/g, " ");
  check(`${date} : le résumé plié le dit`, resume.endsWith(EN ? "to be specified" : "à préciser"), resume);
  const place = await avis.evaluate((e) => e.previousElementSibling?.getAttribute("data-section-pliable"));
  check(`${date} : l'avis suit « Date et heure », avec son icône`, place === "date-heure" && (await avis.locator("svg").count()) === 1, String(place));
  const ligne = await page.locator('details[data-section-pliable="date-heure"] .planche-section-resume').evaluate((e) => {
    const [i, s] = [e.querySelector("svg").getBoundingClientRect(), e.querySelector("span").getBoundingClientRect()];
    return { memeLigne: i.top < s.bottom && s.top < i.bottom, coupe: e.querySelector("span").scrollWidth - e.querySelector("span").clientWidth };
  });
  check(`${date} : résumé entier, à côté de son icône`, ligne.memeLigne && ligne.coupe <= 1, JSON.stringify(ligne));
  const deborde = await avis.evaluate((e) => e.scrollWidth - e.clientWidth);
  check(`${date} : l'avis tient dans le panneau`, deborde <= 1, String(deborde));
  await avis.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${motif}-${LARGEUR}-${EN ? "en" : "fr"}.png` });
}

// --- Serveur muet ------------------------------------------------------------------------------------------------------
let lectures = 0;
let muetServeur = true;
await page.route("**/sandbox/preferences/fuseau-solaire*", (r) => { lectures++; return muetServeur ? r.abort() : r.continue(); });
const muet = page.locator('[data-planche-f17-fuseau="non-lue"]');
const parti = () => page.waitForFunction(() => !document.querySelector("[data-planche-f17-fuseau]"), undefined, { timeout: 10_000 }).then(() => true, () => false);
await regler({ date: "2028-06-21", heure: 12 });
await muet.waitFor();
check("serveur muet : heure non évaluée, pas de repli", await etat("non-evaluee"));
check("serveur muet : lecture manquée dite, avec « Réessayer »", (await muet.innerText()).includes(EN ? "Legal time not read" : "Heure légale non lue") && (await muet.locator("button").innerText()) === (EN ? "Try again" : "Réessayer"), await muet.innerText());
await muet.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/non-lue-${LARGEUR}-${EN ? "en" : "fr"}.png` });
const tenue = await muet.evaluate((e) => ({ deborde: e.scrollWidth - e.clientWidth, haut: e.querySelector("button").getBoundingClientRect().height }));
check("serveur muet : l'avis tient dans le panneau, bouton assez haut au doigt", tenue.deborde <= 1 && tenue.haut >= (TELEPHONE ? 44 : 32), JSON.stringify(tenue));
let vues = lectures;
await muet.locator("button").focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => document.querySelector("[data-planche-f17-reessayer]")?.getAttribute("aria-disabled") === "false");
check("toujours muet : un seul nouvel essai, le motif et le focus restent", lectures === vues + 1 && (await page.evaluate(() => document.activeElement?.hasAttribute("data-planche-f17-reessayer"))), String(lectures - vues));
muetServeur = false;
await muet.locator("button").click();
check("« Réessayer » : l'heure légale revient", (await etat("legale")) && (await parti()));
// Retour du réseau, sans aucun geste.
muetServeur = true;
await regler({ date: "2027-06-21", heure: 12 });
await muet.waitFor();
muetServeur = false;
await page.evaluate(() => window.dispatchEvent(new Event("online")));
check("retour du réseau : l'heure légale revient seule", (await etat("legale")) && (await parti()));
// Panneau fermé puis rouvert.
muetServeur = true;
await regler({ date: "2025-06-21", heure: 12 });
await muet.waitFor();
await icone("ombres");
await ombres.waitFor({ state: "detached" });
muetServeur = false;
await icone("ombres");
await ombres.waitFor();
check("panneau rouvert : l'heure légale revient", (await etat("legale")) && (await parti()));
vues = lectures;
await regler({ date: "2027-06-21", heure: 13 });
check("une année déjà lue n'est pas relue", (await etat("legale")) && lectures === vues, String(lectures - vues));
await page.unroute("**/sandbox/preferences/fuseau-solaire*");
// --- Fuseau ambigu, puis pôle ------------------------------------------------------------------------------------------
const choix = await ombres.locator("[data-planche-ombres-fuseau] option").evaluateAll((l) => l.map((o) => o.value).filter(Boolean));
check("la liste ne propose que des fuseaux de lieux", choix.length > 100 && choix.every((z) => z === "UTC" || (z.includes("/") && !z.startsWith("Etc/"))), String(choix.length));
// Un ancien dessin porte « CST » : la liste ne le propose plus, la valeur est donc glissée dans le champ.
await ombres.locator("[data-planche-ombres-fuseau]").evaluate((e) => e.add(new Option("CST", "CST")));
await ombres.locator("[data-planche-ombres-fuseau]").selectOption("CST");
check("CST : heure non évaluée", await etat("non-evaluee"));
const ambigu = page.locator('[data-planche-f17-fuseau="ambigu"]');
check("CST : l'avis demande un fuseau Région/Ville", (await ambigu.innerText()).includes(EN ? "Region/City" : "Région/Ville"), await ambigu.innerText());
await ambigu.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/ambigu-${LARGEUR}-${EN ? "en" : "fr"}.png` });
await ombres.locator("[data-planche-ombres-fuseau]").selectOption("Europe/Zurich");
check("fuseau précisé : l'heure légale revient", await etat("legale"));
await icone("emplacement");
await poserLatitude("90");
if (!(await ombres.isVisible())) await icone("ombres");
await deplier("date-heure");
const pole = page.locator('[data-planche-f17-fuseau="pole"]');
await pole.waitFor();
check("pôle : l'avis le dit", (await pole.innerText()).includes(EN ? "azimuth is undefined" : "l'azimut du soleil n'est pas défini"));
const auPole = await ombres.locator("[data-planche-ombres-soleil] dd").allInnerTexts();
check("pôle : azimut non évalué, hauteur donnée", auPole[2] === (EN ? "Not assessed" : "Non évalué") && /^23[.,]\d°$/.test(auPole[3]), auPole.join(" | "));
await pole.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/pole-${LARGEUR}-${EN ? "en" : "fr"}.png` });
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette F17, heure légale : tout est conforme.");
process.exit(echecs ? 1 : 0);
