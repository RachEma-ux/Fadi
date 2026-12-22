/** F11.5 : recette dans la Planche native, avec fichier .planche de synthèse, sans données de projet. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-trouver-pieces";
const { ajouterNiveau, modeleVide, mursDuModele, poserMurs, rattacherAuNiveau } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };
const rdc = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
const haut = ok(ajouterNiveau(rdc.modele, { nom: "R+1", altitude: 3, hauteur: 3 }));
const trace = (z, ...pts) => pts.map(([x,y]) => ({ x,y,z }));
const poser = (m, n, ...traces) => {
  const r = ok(poserMurs(m, traces, { epaisseur: 0.1, hauteur: 2.8, reference: "axe" }));
  const lie = rattacherAuNiveau(r.modele, mursDuModele(r.modele).filter((w) => r.ids.includes(w.id)).map((w) => w.occurrence), n);
  assert(lie.modele);
  return lie.modele;
};
const bas = poser(haut.modele, rdc.id,
  trace(0,[0,0],[8,0],[8,4],[0,4],[0,0]), trace(0,[4,0],[4,4]),
  trace(0,[11.08,0],[15,0],[15,4],[11,4],[11,0]));
const modele = poser(bas, haut.id, trace(3,[11,0],[15,0],[15,4],[11,4],[11,0]));
const horodatage = new Date().toISOString();
const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele });
const fichier = JSON.stringify({ format: "fadi-planche/1", nom: "Recette recherche de pièces", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  mkdirSync(out, { recursive: true });
  const page = await browser.newPage({ locale: "fr-CH", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `trouver-pieces-${Date.now()}@example.com`, "planche-trouver-pieces-ci-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  const vue = page.locator("[data-planche-vue]");
  await vue.locator("canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await vue.focus();
  await page.keyboard.press("Alt+F1");
  const [dialogue] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-natif-importer]").click()]);
  await dialogue.setFiles({ name: "recherche-pieces.planche", mimeType: "application/json", buffer: Buffer.from(fichier) });
  await page.waitForSelector('[data-planche-natif-reimport="conforme"]');
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 2);
  const avant = await page.evaluate(() => ({ pas: window.fadiPlanche.pas(), modele: JSON.stringify(window.fadiPlanche.modele()) }));
  // La commande par le menu par familles (Maj+B, Maj+7), puis fermée et reprise par la barre du panneau.
  const recherche = page.locator("[data-planche-recherche-locaux]");
  await vue.focus();
  for (const t of ["Control+Shift+Space", "Shift+B", "Shift+Digit7"]) await page.keyboard.press(t);
  await recherche.waitFor();
  await page.locator("[data-planche-fermer-recherche-locaux]").click();
  await recherche.waitFor({ state: "detached" });
  await page.locator("[data-planche-commande='trouver-pieces']").click();
  const choisirNiveau = (label) => page.locator("[data-planche-recherche-niveau]").selectOption({ label });
  const chercher = () => page.locator("[data-planche-lancer-recherche-locaux]").click();
  const candidats = page.locator("[data-planche-candidat-local]");
  const contours = page.locator("[data-planche-contour-local]");
  await choisirNiveau("R+1");
  await chercher();
  await candidats.first().waitFor();
  assert.equal(await candidats.count(), 1);
  await choisirNiveau("RDC");
  await chercher();
  await candidats.nth(1).waitFor();
  assert.equal(await candidats.count(), 2);
  assert.equal(await contours.count(), 2);
  assert.equal(await page.locator("[data-planche-ouverture-locale]").count(), 2);
  assert.match(await page.locator("[data-planche-recherche-locaux]").innerText(), /11,08\s*;\s*0/);
  assert(await page.locator("[data-planche-valider-recherche-locaux]").isDisabled());
  assert.equal(await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), avant.modele);
  await candidats.first().check();
  await page.screenshot({ path: `${out}/1-apercu.png` });
  await page.locator("[data-planche-valider-recherche-locaux]").click();
  await page.waitForSelector("[data-planche-local]");
  assert.equal(await page.locator("[data-planche-local]").count(), 1);
  const surface = Number(await page.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface"));
  assert(Math.abs(surface - 15.21) < 1e-5);
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), avant.pas + 1);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((m) => JSON.stringify(window.fadiPlanche.modele()) === m, avant.modele);
  assert.deepEqual(erreurs, []);
  console.log("F11.5 : 1 contour R+1, 2 contours RDC, 2 extrémités ouvertes, 1 local créé aux nus, 1 pas annulé, aucune erreur JavaScript.");
} finally {
  await browser.close();
}
