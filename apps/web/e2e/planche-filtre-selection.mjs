/**
 * Recette « Filtrer la sélection » de la Planche (famille F05, lots 0 et 1, maquette validée le 29 novembre 2026,
 * point 37) :
 * - Ctrl+Maj+Espace liste la porte Maj+Q « Modification » ; Maj+Q, N ouvre l'encadré sur la sélection ;
 * - comptes par type (12 faces, 24 arêtes, 1 groupe, 3 composants, 40 éléments) ; les lignes à zéro ne s'affichent pas ;
 * - « Retirer » et « Garder » changent la sélection aussitôt ; Ctrl+Z, encadré ouvert, revient au geste précédent ;
 *   Échap ferme ;
 * - le clic droit propose « Filtrer la sélection… » ;
 * - au téléphone, l'icône Filtrer est dans la barre d'actions quand la sélection mêle deux types, et la quitte dès
 *   qu'il n'en reste qu'un ; aucune erreur JavaScript.
 * Graine : `donnees/planche-filtre-selection.json` (table groupée, trois chaises d'un composant, deux poteaux libres),
 * posée comme brouillon local de la Planche.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-filtre-selection node apps/web/e2e/planche-filtre-selection.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, devices } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreDansLaPage, attendu } from "./lib-attente.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-filtre-selection";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const modele = JSON.parse(readFileSync(new URL("./donnees/planche-filtre-selection.json", import.meta.url), "utf8"));
const graine = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2026-11-29T00:00:00.000Z", modele });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });

/** Compte neuf, Planche ouverte sur la graine, tout sélectionné. */
async function session(options, nom) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `filtre-selection-${nom}-${Date.now()}@example.com`, "planche-filtre-selection-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  // Planche au repos avant de semer : sinon son propre enregistrement (dessin vide) écrase la graine (E-16, 22.12).
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  await page.evaluate(
    (v) =>
      new Promise((ok, ko) => {
        const r = indexedDB.open("fadi-local");
        r.onerror = () => ko(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction("keyValue", "readwrite");
          tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: v, updatedAt: new Date().toISOString() });
          tx.oncomplete = () => (r.result.close(), ok(null));
        };
      }),
    graine,
  );
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche && Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 4);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+a");
  await page.waitForFunction(() => window.fadiPlanche.selection().length === 40);
  return { page, erreurs, context };
}

const F = "[data-planche-filtre]";
const total = (p) => p.locator(`${F} [data-planche-filtre-total]`).getAttribute("data-planche-filtre-total");
const nombre = (p, k) => p.locator(`${F} [data-planche-filtre-nombre="${k}"]`).innerText();
const attendreTotal = (p, n) => p.waitForFunction((n) => document.querySelector("[data-planche-filtre-total]")?.getAttribute("data-planche-filtre-total") === n, n);

// ── Ordinateur ──
const { page, erreurs, context } = await session({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }, "ordi");
await page.keyboard.press("Control+Shift+Space");
await page.waitForSelector('[data-planche-deux-temps-porte="modification"]');
check("la porte Maj+Q « Modification » est listée", (await page.locator('[data-planche-deux-temps-porte="modification"]').count()) === 1);
await page.keyboard.press("Shift+Q");
await page.waitForFunction(() => /N\s*Filtrer la sélection/.test(document.querySelector("[data-planche-deux-temps]")?.textContent ?? ""));
check("Maj+Q ouvre Modification avec N Filtrer la sélection", /Modification/.test(await page.locator("[data-planche-deux-temps]").innerText()));
await page.screenshot({ path: `${OUT}/1-porte.png` });
await page.keyboard.press("n");
await page.waitForSelector(F);
check("N ouvre l'encadré sur 40 éléments", (await total(page)) === "40", await total(page));
const dessin = (p) => p.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
const dessinAvant = await dessin(page);
await page.locator(`${F} [data-planche-filtre-fermer]`).focus();
await page.keyboard.press("Delete");
check("Suppr depuis l’encadré ne supprime pas le dessin", (await dessin(page)) === dessinAvant && (await total(page)) === "40");
const types = [await nombre(page, "faces"), await nombre(page, "aretes"), await nombre(page, "groupes"), await nombre(page, "composants")].join(",");
check("comptes : 12 faces, 24 arêtes, 1 groupe, 3 composants", types === "12,24,1,3", types);
check("les lignes à zéro ne s'affichent pas (cotes)", (await page.locator(`${F} [data-planche-filtre-ligne="cotes"]`).count()) === 0);
check("aucun état : une phrase le dit", (await page.locator(`${F} [data-planche-filtre-etats="aucun"]`).count()) === 1);
await page.screenshot({ path: `${OUT}/2-encadre.png` });
await page.locator(`${F} [data-planche-filtre-retirer="aretes"]`).click();
await attendreTotal(page, "16");
check("Retirer les arêtes : 16 éléments, sélection suivie", (await page.evaluate(() => window.fadiPlanche.selection().length)) === 16);
await page.locator(`${F} [data-planche-filtre-garder="composants"]`).click();
await attendreTotal(page, "3");
check("Garder les composants : 3 éléments", (await page.evaluate(() => window.fadiPlanche.selection().length)) === 3);
const pasAvant = await page.evaluate(() => window.fadiPlanche.pas());
await page.keyboard.press("Control+z");
await attendreTotal(page, "16");
await page.keyboard.press("Control+z");
await attendreTotal(page, "40");
check("Ctrl+Z revient geste par geste (16 puis 40) sans toucher au dessin", (await page.evaluate(() => window.fadiPlanche.pas())) === pasAvant);
await page.keyboard.press("Escape");
await page.waitForSelector(F, { state: "detached" });
check("Échap ferme l'encadré", (await page.locator(F).count()) === 0);
// F20 : la même commande rejoint les récentes et se relance par le vrai bouton.
await attendreDansLaPage(page, async () => ((await (await fetch("/sandbox/preferences", { credentials: "include" })).json()).recentes ?? [])[0] === "commande:filtrer-selection");
await page.locator('[data-planche-commande="repeter-commande"]').click();
await attendreTotal(page, "40");
check("Répéter rouvre le filtre, sans toucher au dessin", (await dessin(page)) === dessinAvant);
await page.keyboard.press("Escape");
await page.waitForSelector(F, { state: "detached" });
const vue = await page.locator("[data-planche-vue]").boundingBox();
await page.mouse.click(vue.x + vue.width * 0.6, vue.y + vue.height * 0.5, { button: "right" });
await page.waitForFunction(() => window.fadiPlanche.menu() !== null);
const sousMenu = page.getByRole("menuitem", { name: "Sélectionner" }).first();
if (await sousMenu.count()) await sousMenu.hover();
const entree = page.getByRole("menuitem", { name: "Filtrer la sélection…" });
await attendu(entree.waitFor({ timeout: 5000 }), "« Filtrer la sélection… » dans le menu");
check("le clic droit propose « Filtrer la sélection… »", (await entree.count()) === 1);
await page.screenshot({ path: `${OUT}/3-clic-droit.png` });
await page.keyboard.press("Escape");
check("aucune erreur JavaScript (ordinateur)", erreurs.length === 0, erreurs.join(" | "));

// Le portail s'ouvre dans un autre document ; Ctrl+Z et Échap doivent y rester locaux.
const ouverture = context.waitForEvent("page", { timeout: 10000 });
await page.locator("[data-planche-bandeau-droite] [data-planche-detacher]").click();
const fenetre = await ouverture;
await fenetre.locator("[data-planche-vue]").focus();
await fenetre.keyboard.press("Control+a");
await fenetre.keyboard.press("Control+Shift+Space");
await fenetre.keyboard.press("Shift+Q");
await fenetre.keyboard.press("n");
await fenetre.waitForSelector(F);
await attendreTotal(fenetre, "40");
const dessinDetache = await dessin(page);
await fenetre.locator(`${F} [data-planche-filtre-fermer]`).focus();
await fenetre.keyboard.press("Delete");
check("fenêtre détachée : Suppr dans le filtre ne touche pas au dessin", (await dessin(page)) === dessinDetache);
await page.evaluate(() => window.addEventListener("keydown", (e) => { document.body.dataset.f05ToucheOrigine = e.key; }, { once: true }));
await page.keyboard.press("Delete");
check("fenêtre d’origine : Suppr pendant le filtre détaché ne touche pas au dessin",
  (await page.locator("body").getAttribute("data-f05-touche-origine")) === "Delete" && (await dessin(page)) === dessinDetache);
await fenetre.locator(`${F} [data-planche-filtre-garder="composants"]`).click();
await attendreTotal(fenetre, "3");
await fenetre.keyboard.press("Control+z");
await attendreTotal(fenetre, "40");
check("fenêtre détachée : Ctrl+Z ne défait que le filtre", (await total(fenetre)) === "40" && (await dessin(page)) === dessinDetache);
await fenetre.locator(`${F} [data-planche-filtre-garder="composants"]`).click();
await attendreTotal(fenetre, "3");
await fenetre.keyboard.press("Meta+z");
await attendreTotal(fenetre, "40");
check("fenêtre détachée : Cmd+Z ne défait que le filtre", (await total(fenetre)) === "40" && (await dessin(page)) === dessinDetache);
await fenetre.keyboard.press("Escape");
await fenetre.waitForSelector(F, { state: "detached" });
check("fenêtre détachée : Échap ferme le filtre", (await fenetre.locator(F).count()) === 0);
await fenetre.locator("[data-planche-vue]").focus();
await fenetre.keyboard.press("Control+Shift+Space");
await fenetre.keyboard.press("Shift+Q");
await fenetre.keyboard.press("n");
await fenetre.waitForSelector(F);
await fenetre.locator(`${F} [data-planche-filtre-garder="composants"]`).click();
await attendreTotal(fenetre, "3");
await fenetre.evaluate(() => window.close());
await page.waitForSelector(F);
await page.keyboard.press("Control+z");
await attendreTotal(page, "40");
check("rattachement avec filtre ouvert : Ctrl+Z suit le portail", (await total(page)) === "40" && (await dessin(page)) === dessinDetache);
await page.keyboard.press("Escape");
await page.waitForSelector(F, { state: "detached" });
await context.close();

// ── Téléphone ──
const t = await session({ ...devices["iPhone 13"], locale: "fr-CH" }, "tel");
const bouton = t.page.locator('[data-barre-actions] [data-action="filtrer-selection"]');
await bouton.waitFor();
check("téléphone : l'icône Filtrer est dans la barre d'actions (sélection mêlée)", (await bouton.count()) === 1);
await t.page.screenshot({ path: `${OUT}/4-barre-telephone.png` });
await bouton.click();
await t.page.waitForSelector(F);
check("téléphone : l'icône ouvre l'encadré", (await t.page.locator(F).count()) === 1);
await t.page.screenshot({ path: `${OUT}/5-encadre-telephone.png` });
await t.page.locator(`${F} [data-planche-filtre-garder="faces"]`).click();
await attendreTotal(t.page, "12");
await t.page.locator(`${F} [data-planche-filtre-fermer]`).click();
await bouton.waitFor({ state: "detached" });
check("téléphone : un seul type sélectionné, l'icône quitte la barre", (await bouton.count()) === 0);
check("aucune erreur JavaScript (téléphone)", t.erreurs.length === 0, t.erreurs.join(" | "));

await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette verte");
process.exit(echecs ? 1 : 0);
