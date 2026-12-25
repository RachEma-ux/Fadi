/**
 * Recette « objets disparus » de la Planche (O70) : un plan de vol accepté vise un local supprimé, des parois confirmées
 * ont bougé ou perdu leur local.
 * - Plan de vol : la phrase nomme les plans touchés, un seul ou plusieurs ; « Recalculer » propose un plan sans eux et ne
 *   remplace pas le plan accepté ;
 * - Locaux, Parois : résumé plié en alerte, compte par local, « Oublier ces confirmations » n'oublie que les confirmations
 *   sans paroi, en un pas ; Annuler les rend.
 *
 *   BASE_URL=http://localhost:3001 LARGEUR=390 LANGUE=en-GB node apps/web/e2e/planche-objets-disparus.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-objets-disparus";
const LARGEUR = Number(process.env.LARGEUR ?? 1280), EN = (process.env.LANGUE ?? "").startsWith("en"), TEL = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
mkdirSync(out, { recursive: true });
const M = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const ok = (r) => { assert(r.ok !== false, JSON.stringify(r)); return r; };
const v = (x, y, z = 0) => ({ x, y, z });
const sol = (m, x, y, l, p) => { const r = M.ajouterRectangle(m, v(x, y), v(l, 0), v(0, p)).modele; return { m: r, face: Object.keys(r.racine.faces).find((f) => !m.racine.faces[f]) }; };

// Trois locaux, plan de vol accepté, parois confirmées ; puis le Bureau est supprimé et le Séjour change de sol.
let m = ok(M.ajouterNiveau(M.modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
m = ok(M.poserMurs(m, [[v(0, 0), v(12, 0), v(12, 4), v(0, 4), v(0, 0)], [v(4, 0), v(4, 4)], [v(8, 0), v(8, 4)]], { epaisseur: 0.2, hauteur: 2.8, reference: "axe" })).modele;
const L = {};
for (const [nom, x] of [["Séjour", 0.1], ["Bureau", 4.1], ["Chambre", 8.1]]) {
  const s = sol(m, x, 0.1, 3.8, 3.8), r = ok(M.creerLocal(s.m, s.face, { numero: M.numeroSuivant(s.m), nom, hauteur: 2.6 }));
  m = r.modele;
  L[nom] = r.id;
}
m = M.accepterPlanDeVol(m, M.proposerPlanDeVol(m).plan);
m = M.ecrireDonneesZones(m, M.confirmerPropositions(M.donneesZones(m), M.paroisDesLocaux(m, M.donneesZones(m))));
m = ok(M.supprimerLocal(m, L.Bureau)).modele;
const deplace = sol(m, 0.1, -9.9, 3.8, 3);
m = M.modifierAnnotations(deplace.m, (a) => { a.locaux[L.Séjour] = { ...a.locaux[L.Séjour], face: deplace.face }; }).modele;
const deux = ok(M.supprimerLocal(m, L.Chambre)).modele;
const absents = (x) => M.plansOrphelins(x, x.annotations.planDeVol).map((i) => i + 1);
assert.equal(absents(m).length, 1);
assert.equal(absents(deux).length, 2);

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const erreurs = [];
  const contexte = await navigateur.newContext({ viewport: { width: LARGEUR, height: TEL ? 844 : 900 }, deviceScaleFactor: 2, locale: EN ? "en-GB" : "fr-CH", ...(TEL ? { hasTouch: true, isMobile: true } : {}) });
  if (EN) await contexte.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await contexte.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `objets-disparus-${Date.now()}@example.com`, "planche-objets-disparus-ci-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  const poser = (modele) => semer(page, { texte: JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele }), id: M.mursDuModele(modele)[0].occurrence });
  const lire = () => page.evaluate(() => window.fadiPlanche.modele());
  const vol = async () => {
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
    await page.keyboard.press("f");
    await page.locator("[data-planche-plan-de-vol]").waitFor();
  };
  const dit = async (s) => (await page.locator(s).innerText()).replace(/\s+/g, " ").trim();

  // Plan de vol : un plan touché.
  await poser(m);
  await vol();
  const [un] = absents(m);
  assert.equal(await dit("[data-planche-vol-absents='1']"), EN
    ? `Stop ${un} targets an object that is no longer in the drawing. It still plays at its former place. “Recalculate” proposes a new flight plan.`
    : `Le plan ${un} vise un objet qui n'est plus dans le dessin. Il se lit encore à son ancienne place. « Recalculer » propose un nouveau plan de vol.`);
  assert.equal(await page.locator("[data-planche-vol-plan] small svg").count(), 1);
  assert.equal(await page.locator(`[data-planche-vol-plan='${un}'] small svg`).count(), 1);
  await page.screenshot({ path: `${out}/1-plan-de-vol-${SUITE}.png` });
  const accepte = (await lire()).annotations.planDeVol;
  await page.locator("[data-planche-commande='recalculer-plan-de-vol']").evaluate((e) => e.click());
  await page.locator("[data-planche-vol-absents]").waitFor({ state: "detached" });
  assert.deepEqual((await lire()).annotations.planDeVol, accepte, "« Recalculer » ne remplace pas le plan accepté");

  // Parois : résumé plié, compte par local, oubli en un pas.
  await page.evaluate(() => document.querySelector("[data-planche-panneau] .canevas-fermer")?.click());
  await page.locator("[data-planche-panneau-icone='locaux']").evaluate((e) => e.click());
  const parois = "[data-section-pliable='parois']";
  await page.locator(parois).waitFor();
  assert.equal(await page.locator(parois).getAttribute("open"), null, "la section reste pliée");
  assert.equal(await dit(`${parois} .planche-section-resume`), EN ? "12 unmatched · 6 to confirm" : "12 sans paroi · 6 à confirmer");
  await page.locator(parois).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/2-parois-pliee-${SUITE}.png` });
  await page.locator(`${parois} summary`).evaluate((e) => e.click());
  await page.locator("[data-planche-parois-perdues='12']").waitFor();
  assert.equal(await dit(`[data-planche-parois-perdues-local='${L.Séjour}']`), EN ? "1 · Séjour: 6, to confirm again" : "1 · Séjour : 6, à confirmer de nouveau");
  assert.equal(await dit("[data-planche-parois-perdues-local='supprime']"), EN ? "Deleted room: 6" : "Local supprimé : 6");
  await page.locator(`${parois} summary`).evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${out}/3-parois-ouverte-${SUITE}.png` });
  const confirmations = async () => Object.keys(M.donneesZones(await lire()).confirmations).sort();
  const avant = await confirmations(), pas = await page.evaluate(() => window.fadiPlanche.pas());
  await page.locator("[data-planche-parois-oublier]").evaluate((e) => e.click());
  await page.locator("[data-planche-parois-perdues]").waitFor({ state: "detached" });
  const apres = await confirmations();
  assert.equal(avant.length, 18);
  assert.deepEqual(apres, avant.filter((k) => k.startsWith(`${L.Chambre}|`)), "les six confirmations qui ont leur paroi restent");
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas + 1);
  assert.equal(await dit(`${parois} .planche-section-resume`), EN ? "6 surfaces · 6 to confirm" : "6 parois · 6 à confirmer");
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await page.locator("[data-planche-parois-perdues='12']").waitFor();
  assert.deepEqual(await confirmations(), avant, "Annuler rend les confirmations");

  // Deux plans touchés : une seule phrase.
  await page.evaluate(() => document.querySelector("[data-planche-panneau] .canevas-fermer")?.click());
  await poser(deux);
  await vol();
  const [a, b] = absents(deux);
  assert((await dit("[data-planche-vol-absents='2']")).startsWith(EN ? `Stops ${a} and ${b} target an object` : `Les plans ${a} et ${b} visent un objet`));
  await page.screenshot({ path: `${out}/4-deux-plans-${SUITE}.png` });
  assert.deepEqual(erreurs, []);
  console.log("Objets disparus : plans nommés, plan accepté gardé, 12 confirmations oubliées en un pas et rendues par Annuler, 6 gardées ; aucune erreur JavaScript.");
} finally {
  await navigateur.close();
}
