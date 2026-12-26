/** F10.C2.1 : feuille A3 de l'objet choisi, aperçu pur, catalogue PDF multipage, restauration et Annuler. */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-fiches-objets";
mkdirSync(OUT, { recursive: true });
const donnees = JSON.parse(readFileSync(new URL("./fixtures/planche-fiches-objets.json", import.meta.url), "utf8"));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  await inscrireDansLaPage(page, `fiches-objets-${Date.now()}@example.com`, "planche-fiches-objet-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  // La Sandbox ouvre le brouillon de ce navigateur : la fixture est une autre Planche du compte, ouverte par la liste.
  const sauve = await context.request.put(`${BASE}/sandbox/planches/recette-fiches`, {
    data: { nom:"Recette fiches", modele:donnees.modele, versionBase:0, operations:[] },
  });
  assert(sauve.ok(), `fixture : ${sauve.status()} ${await sauve.text()}`);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForFunction(() => Boolean(window.fadiPlanche));
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator("[data-planche-ouvrir-compte='recette-fiches']").click();
  await page.waitForFunction(id => Boolean(window.fadiPlanche?.modele().racine.occurrences[id]), donnees.banquette);
  const snapshot = () => page.evaluate(() => ({ modele: window.fadiPlanche.modele(), pas: window.fadiPlanche.pas() }));
  const vue = page.locator("[data-planche-vue]");
  await page.evaluate(id => window.fadiPlanche.choisir([id]), donnees.banquette);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space"); await page.keyboard.press("Shift+S"); await page.keyboard.press("i");
  const fiche = page.locator("[data-planche-fiche-objet]");
  await fiche.waitFor();
  assert(await fiche.locator("[data-planche-fiche-verifier]").isDisabled(), "un plan doit être confirmé");
  await fiche.locator("[data-planche-fiche-plan]").selectOption(donnees.plan);
  const avant = await snapshot();
  await fiche.locator("[data-planche-fiche-verifier]").click();
  await fiche.locator("[data-planche-fiche-apercu]").waitFor();
  const svg = decodeURIComponent(await fiche.locator("[data-planche-fiche-apercu]").getAttribute("src"));
  assert(svg.includes('width="420mm" height="297mm"') && svg.includes("Banquette test") && svg.includes("1200 mm") && !svg.includes("Voisin exclu"));
  assert.equal((await snapshot()).pas, avant.pas, "vérifier ne crée aucune feuille");
  await fiche.locator("[data-planche-fiche-preparer]").click();
  await page.waitForFunction(n => window.fadiPlanche.pas() === n + 1, avant.pas);
  const un = await snapshot();
  assert.deepEqual(un.modele.racine, avant.modele.racine);
  assert.deepEqual(Object.values(un.modele.annotations.feuilles)[0].fenetres.map(w => w.ficheObjet.genre), ["face","dessus","coupe","isometrique"]);
  await fiche.locator("[data-planche-fiche-mode]").selectOption("catalogue");
  await fiche.locator(`[data-planche-fiche-composant="${donnees.console}"]`).check();
  await fiche.locator("[data-planche-fiche-verifier]").click();
  await fiche.locator("[data-planche-fiche-page]").selectOption("1");
  const deux = decodeURIComponent(await fiche.locator("[data-planche-fiche-apercu]").getAttribute("src"));
  assert(deux.includes("Console test") && !deux.includes("Voisin exclu"));
  await fiche.locator("[data-planche-fiche-preparer]").click();
  await page.waitForFunction(n => window.fadiPlanche.pas() === n + 1, un.pas);
  const enCours = page.waitForEvent("download");
  await fiche.locator("[data-planche-fiche-pdf]").click();
  const quandMeme = page.getByRole("button", { name: "Émettre quand même" });
  // facultatif : l'avertissement n'apparaît que si la fiche a une réserve ; le téléchargement attendu juste après fait foi.
  const special = quandMeme.waitFor({ timeout: 5000 }).then(() => quandMeme.click()).catch(() => {});
  const pdf = await enCours;
  await special;
  assert.equal(pdf.suggestedFilename(),"fiches-objets.pdf");
  assert.match(readFileSync(await pdf.path(),"latin1"), /\/Type \/Pages[^\n]*\/Count 2\b/);
  await page.screenshot({ path:`${OUT}/catalogue.png` });
  await vue.focus(); await page.keyboard.press("Control+z");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
  // Lecture du serveur hors de la page : un fetch de la page peut être servi par le cache et ne jamais voir l'envoi.
  for (const fin = Date.now() + 30000; ; await page.waitForTimeout(500)) {
    const r = await context.request.get(`${BASE}/sandbox/planches/recette-fiches`, { headers: { "Cache-Control": "no-cache" } });
    const fs = r.ok() ? Object.values((await r.json()).modele.annotations?.feuilles ?? {}) : [];
    if (fs.length === 1 && fs[0].fenetres?.length === 4) break;
    assert(Date.now() < fin, `serveur : Annuler non enregistré (${fs.length} feuille(s))`);
  }
  await page.reload();
  await page.waitForFunction(() => {
    const fs = Object.values(window.fadiPlanche?.modele().annotations?.feuilles ?? {});
    return fs.length === 1 && fs[0].fenetres.every(w => Boolean(w.ficheObjet));
  });
  assert.deepEqual(erreurs,[]);
  console.log("C2.1 : source isolée, sélection, aperçu pur, catalogue 2 pages et annulation vérifiés.");
} finally { await browser.close(); }
