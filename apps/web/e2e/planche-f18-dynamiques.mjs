/**
 * Recette F18 « Paramétrique, génératif, scripts », lot 1 (maquettes `analyses/familles/F18-Parametrique/maquettes/`
 * f18-lot1a, 1b, 1c) sur l'étagère dynamique du jeu d'essai, posée deux fois, avec deux paramètres du projet :
 * - 1a : la largeur lit « =Projet!module * 2 » ; « vaut 1,20 m · lit Projet!module = 0,60 m » ; aide des paramètres ;
 *   l'option s'affiche dans l'unité du projet ;
 * - 1b : deux composants sélectionnés : vue groupée, « Redessiner les 2 », option commune changée pour les deux en un pas,
 *   avis du changement ; un Annuler rétablit les deux ;
 * - 1c : module passe à 0,70 m dans Info modèle : le composant qui le lit est redessiné dans le même pas, l'avis le nomme ;
 *   module supprimé : l'avis nomme le composant en erreur ;
 *   aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f18-dynamiques node apps/web/e2e/planche-f18-dynamiques.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f18-dynamiques";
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
await inscrireDansLaPage(page, `f18-${Date.now()}@example.com`, "planche-f18-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
const r = page.locator("body");

// Extension « Composants dynamiques » activée, puis l'étagère du jeu d'essai posée deux fois, module = 0,60 m, hsp = 2,50 m.
await r.locator("[data-planche-menu-ouvrir]").click();
await r.locator('[data-planche-menu-item="extensions"]').click();
await r.locator("[data-planche-extensions]").waitFor();
await r.locator('[data-planche-extension-interrupteur="dynamiques"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const et = JSON.parse(readFileSync(new URL("./donnees/sandbox-etagere-dynamique.json", import.meta.url), "utf8"));
const [premiere] = Object.values(et.modele.racine.occurrences);
const id1 = premiere.id;
et.modele.racine.occurrences.o901 = { ...premiere, id: "o901", transformation: [1, 0, 0, 1.5, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
et.modele.annotations = et.modele.annotations ?? {};
et.modele.annotations.reglages = { ...(et.modele.annotations.reglages ?? {}), parametres: { p1: { id: "p1", nom: "module", valeur: 0.6 }, p2: { id: "p2", nom: "hsp", valeur: 2.5 } } };
// Planche au repos avant de semer : sinon son propre enregistrement (dessin vide) écrase la graine (E-16, 22.12).
await attendreSynchroAuRepos(page, { envoiAccepte: true });
await page.evaluate((valeur) => new Promise((ok, ko) => {
  const q = indexedDB.open("fadi-local");
  q.onerror = () => ko(q.error);
  q.onsuccess = () => {
    const tx = q.result.transaction("keyValue", "readwrite");
    tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: valeur, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => { q.result.close(); ok(null); };
    tx.onerror = () => ko(tx.error);
  };
}), JSON.stringify(et));
await page.reload();
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);
await r.locator('[data-planche-panneau-icone="dynamique"]').click();
await r.locator('[data-planche-outil="selection"]').first().click();
await page.evaluate((id) => window.fadiPlanche.choisir([id]), id1);
const dyn = r.locator('[data-planche-panneau="dynamique"]');
await dyn.locator('[data-planche-dynamique="dynamique"]').waitFor();

// 1a : unités et paramètre du projet.
await dyn.locator("[data-planche-dynamique-parametres] summary").click();
const valeurLargeur = dyn.locator('[data-planche-dynamique-parametre="Largeur"] [data-planche-dynamique-valeur]');
await valeurLargeur.fill("=Projet!module * 2");
await valeurLargeur.press("Enter");
await page.waitForTimeout(400);
const vaut = await dyn.locator('[data-planche-dynamique-vaut="Largeur"]').innerText();
check("1a : la largeur lit Projet!module, affichée dans l'unité du projet", /vaut 1,20 m · lit Projet!module = 0,60 m/.test(vaut), vaut);
check("1a : l'aide des paramètres nomme Projet!nom, Nom et Balise", /Projet!nom.*Nom.*Balise/s.test(await dyn.locator("[data-planche-dynamique-parametres-aide]").innerText()));
const optionLargeur = await dyn.locator('[data-planche-dynamique-option="Largeur"]').inputValue();
check("1a : l'option Largeur s'affiche « 1,20 m »", optionLargeur === "1,20 m", optionLargeur);
await page.screenshot({ path: `${OUT}/1a-unites-parametres-projet.png` });

// 1b : édition groupée.
await page.evaluate((id) => window.fadiPlanche.choisir([id, "o901"]), id1);
await dyn.locator('[data-planche-dynamique="groupe"]').waitFor();
check("1b : deux composants sélectionnés, vue groupée", (await dyn.locator("[data-planche-dynamique-groupe]").getAttribute("data-planche-dynamique-groupe")) === "2");
const redessiner = await dyn.locator('[data-planche-commande="redessiner-composant"]').innerText();
check("1b : « Redessiner les 2 »", /Redessiner les 2/.test(redessiner), redessiner);
const essence = dyn.locator('select[data-planche-dynamique-option="Essence"]');
const avant = await essence.inputValue();
const autre = await essence.locator("option:not([disabled])").evaluateAll((os, c) => os.map((o) => o.value).find((v) => v !== c), avant);
const pasAvant = await page.evaluate(() => window.fadiPlanche.pas());
await essence.selectOption(autre);
await page.waitForTimeout(400);
const avis = await dyn.locator("[data-planche-dynamique-groupe-avis]").innerText();
check("1b : avis du changement groupé", /passée de .* à .* : les 2 composants sont redessinés/.test(avis), avis);
check("1b : un seul pas d'historique", (await page.evaluate(() => window.fadiPlanche.pas())) === pasAvant + 1);
check("1b : la valeur commune est montrée", (await essence.inputValue()) === autre);
await page.screenshot({ path: `${OUT}/1b-edition-groupee.png` });

// 1c : un paramètre du projet change, puis est supprimé.
await page.evaluate((id) => window.fadiPlanche.choisir([id]), id1);
await r.locator('[data-planche-panneau-icone="info-modele"]').click();
await r.locator('[data-planche-parametre="module"]').click();
await r.locator("[data-planche-parametre-valeur]").fill("0,7");
await r.locator("[data-planche-parametre-renommer]").click();
await page.waitForTimeout(400);
const avisC = await r.locator("[data-planche-parametres-avis]").innerText();
check("1c : module passe à 0,70 m, son lecteur redessiné dans le même pas, aucun en erreur", /module : passe de 0,60 m à 0,70 m\. 1 composant dynamique lit ce paramètre .*Aucun en erreur\./s.test(avisC), avisC);
await r.locator("[data-planche-parametres-avis]").scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/1c-parametre-projet-change.png` });
await r.locator("[data-planche-parametre-supprimer]").click();
await page.waitForTimeout(400);
const avisS = await r.locator("[data-planche-parametres-avis]").innerText();
check("1c : module supprimé, l'avis nomme le composant en erreur", /supprimé\. 1 composant dynamique lit ce paramètre \(Étagère\).*En erreur : Étagère\./s.test(avisS), avisS);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette F18 lot 1 : tout est conforme.");
process.exit(echecs ? 1 : 0);
