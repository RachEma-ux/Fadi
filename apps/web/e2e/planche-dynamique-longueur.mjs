/**
 * Recette DC-0 : un composant dynamique se recalcule à sa nouvelle longueur au lieu d'être étiré.
 * - outil Échelle × 3 sur une étagère de 2 m : 6,00 m, tablettes recalculées, échelle 1, un seul pas ; l'autre ne bouge pas ;
 * - les deux tailles font deux lignes de nomenclature (« Étagère », « Étagère 6,00 m ») ; Annuler rétablit tout ;
 * - axe sans option : l'objet est étiré et l'outil nomme l'axe ;
 * - dessin d'avant le lot : rien ne change à l'ouverture, le panneau l'annonce, la modification suivante reprend la
 *   taille affichée, le dit, et s'annule avec elle ;
 * - le dessin est relu tel quel depuis le serveur ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dynamique-longueur LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-dynamique-longueur.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import * as etagere from "./lib-etagere-dynamique.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dynamique-longueur";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const TELEPHONE = LARGEUR < 800;
const EN = LANGUE.startsWith("en");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: LARGEUR, height: LARGEUR < 800 ? 844 : 800 }, deviceScaleFactor: 1, locale: LANGUE, ...(LARGEUR < 800 ? { hasTouch: true, isMobile: true } : {}) }));
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `dc0-${Date.now()}@example.com`, "planche-dc0-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const ouvrir = async () => {
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
await ouvrir();
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="dynamiques"]').click();
await page.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="dynamiques"]')?.getAttribute("aria-checked") !== "false");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

const { graine } = etagere;
const semer = (g) => etagere.semer(page, g);
const etat = (id) => etagere.etat(page, id);
const agrandir = (id, axe, facteur) => etagere.agrandir(page, id, axe, facteur, TELEPHONE);

const g = graine(1);
await semer(g);
const autre = await etat(g.id);
{
  const avant = await etat("o901");
  await agrandir("o901", "x", 3);
  const e = await etat("o901");
  check("Échelle × 3 : 6 m, 13 objets, échelle 1, un seul pas", e.longueur === "6 m" && e.objets === 13 && e.echelle === 1 && e.pas === avant.pas + 1, JSON.stringify(e));
  check("la copie agrandie garde le nom d'origine suivi de sa dimension", e.nom === "Étagère 6,00 m", e.nom);
  check("l'autre copie ne bouge pas", JSON.stringify({ ...(await etat(g.id)), pas: 0 }) === JSON.stringify({ ...autre, pas: 0 }));
  await page.screenshot({ path: `${OUT}/echelle-${LARGEUR}.png` });
  await page.keyboard.press("Control+z");
  check("Annuler rétablit la copie et sa définition", (await etat("o901")).definition === avant.definition && (await etat("o901")).echelle === 1);
  await page.keyboard.press("Control+y");
  await agrandir("o901", "z", 2);
  const y = await page.evaluate(() => window.fadiPlanche.etatOutil().erreur);
  check("axe sans option : étiré, et l'outil nomme l'axe", (await etat("o901")).z === 2 && /LenZ/.test(y ?? ""), y);
  const texte = await page.locator("body").innerText();
  check("le message de l'outil est affiché dans la langue", (EN ? /stretched along LenZ, not recalculated/ : /étiré sur LenZ, pas recalculé/).test(texte));
  await page.screenshot({ path: `${OUT}/axe-sans-option-${LARGEUR}.png` });
  // Relu du serveur dans un navigateur sans brouillon.
  await attendreSynchroAuRepos(page, { envoiAccepte: true });
  const attendu = await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele().definitions[window.fadiPlanche.modele().racine.occurrences.o901.definition].dynamique.nomme));
  await page.reload();
  await page.waitForFunction(() => !!window.fadiPlanche?.modele().racine.occurrences.o901);
  check("dessin relu à l'identique", (await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele().definitions[window.fadiPlanche.modele().racine.occurrences.o901.definition].dynamique.nomme))) === attendu, attendu);
}

// Dessin d'avant le lot : une étagère étirée × 3.
await ouvrir();
await semer(graine(3));
check("ancien dessin : rien ne change à l'ouverture", (await etat(g.id)).echelle === 3 && (await etat(g.id)).objets === 5);
if (LARGEUR < 800) await page.evaluate(() => window.fadiPlanche.choisir([]));
await page.evaluate((id) => window.fadiPlanche.choisir([id]), g.id);
const icone = page.locator('[data-planche-panneau-icone="dynamique"]');
await icone.scrollIntoViewIfNeeded();
await icone.click();
const panneau = page.locator('[data-planche-dynamique="dynamique"]');
await panneau.waitFor();
const annonce = await panneau.locator("[data-planche-dynamique-avis]").innerText();
check("le panneau annonce la reprise", (EN ? /stretched to 6\.00\u00a0m/ : /étiré à 6,00\u00a0m/).test(annonce), annonce.replace(/\s+/g, " "));
check("ce n'est pas une erreur à corriger", (await panneau.locator("[data-planche-dynamique-erreurs]").count()) === 0);
await panneau.locator("[data-planche-dynamique-avis]").scrollIntoViewIfNeeded();
const boite = await panneau.locator("[data-planche-dynamique-avis]").evaluate((e) => e.scrollWidth - e.clientWidth);
check("l'avis tient dans la largeur du panneau", boite <= 1, String(boite));
await page.screenshot({ path: `${OUT}/ancien-dessin-${LARGEUR}.png` });
check("les longueurs des options suivent la langue", (await panneau.locator('[data-planche-dynamique-option="LenX"]').inputValue()) === (EN ? "2.00 m" : "2,00 m"));
const champ = panneau.locator('[data-planche-dynamique-option="Repere"]');
await champ.fill("B");
await champ.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().racine.occurrences[id].transformation[0] === 1, g.id);
const repris = await etat(g.id);
check("la modification suivante reprend 6 m et recalcule", repris.longueur === "6 m" && repris.objets === 13 && repris.nom === "Étagère 6,00 m", JSON.stringify(repris));
await page.waitForFunction((re) => new RegExp(re).test(document.body.innerText), EN ? "Displayed size applied: 6\\.00\u00a0m" : "Taille affichée reprise : 6,00\u00a0m");
check("un message dit la taille reprise", true);
await page.screenshot({ path: `${OUT}/taille-reprise-${LARGEUR}.png` });
await page.evaluate(() => document.activeElement?.blur?.());
await page.keyboard.press("Control+z");
await page.waitForFunction((id) => window.fadiPlanche.modele().racine.occurrences[id].transformation[0] === 3, g.id);
check("la reprise s'annule avec la modification", (await etat(g.id)).longueur === "2 m");
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette DC-0 : tout est conforme.");
process.exit(echecs ? 1 : 0);
