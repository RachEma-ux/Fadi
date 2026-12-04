/** F23 : recette manuelle sur application de test jetable ou montage local de la Planche avec données fictives. */
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const fixture = process.env.F23_FIXTURE_ROUTE;
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const exemples = await mkdtemp(join(tmpdir(), "fadi-e2e-propositions-"));
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
  if (!fixture) {
    const { inscrireDansLaPage } = await import("./lib-inscription.mjs");
    await inscrireDansLaPage(page, `planche-propositions-${Date.now()}@example.com`, "planche-propositions-ci-123", base);
  }
  await page.goto(base + (fixture ?? "/sandbox"));
  const vue = page.locator("[data-planche-vue]");
  await vue.locator("canvas").waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  const snapshot = () => page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
  const avant = await snapshot();
  const ouvrir = async () => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+L");
    await page.locator("[data-planche-deux-temps-commande='propositions']").waitFor();
    await page.keyboard.press("p");
    const panneau = page.locator("[data-planche-panneau='propositions']");
    await panneau.waitFor();
    return panneau;
  };
  const fichier = join(exemples, "proposition.json");
  await writeFile(fichier, JSON.stringify({ contrat: "planche-actions/1", nom: "Rectangle de test", actions: [
    { action: "rectangle", params: { coin: [0, 0, 0], cote1: [3, 0, 0], cote2: [0, 2, 0] } },
  ], hypotheses: [{ texte: "3 m par 2 m", motif: "fixture F23" }] }));
  const importer = async (panneau) => {
    await panneau.locator("input[type='file']").setInputFiles(fichier);
    await panneau.locator("[data-planche-proposition-apercu]").waitFor();
    assert.equal(await snapshot(), avant, "l'aperçu ne change pas le dessin");
  };

  let panneau = await ouvrir();
  await importer(panneau);
  await panneau.getByRole("button", { name: "Rejeter" }).click();
  await panneau.waitFor({ state: "hidden" });
  assert.equal(await snapshot(), avant, "le rejet n'écrit rien");

  panneau = await ouvrir();
  await importer(panneau);
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "hidden" });
  assert.equal(await snapshot(), avant, "Échap n'écrit rien");

  panneau = await ouvrir();
  await importer(panneau);
  const appliquer = panneau.locator("[data-planche-proposition-appliquer]");
  await appliquer.evaluate((b) => b.click());
  assert.equal(await snapshot(), avant, "un clic synthétique n'accorde rien");
  await appliquer.click();
  await panneau.getByRole("status").filter({ hasText: "Proposition appliquée" }).waitFor();
  assert.notEqual(await snapshot(), avant, "le clic humain applique le dessin");
  await panneau.locator("input[type='file']").setInputFiles(fichier);
  await panneau.getByRole("alert").filter({ hasText: "déjà été appliquées" }).waitFor();
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "hidden" });
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((modele) => JSON.stringify(window.fadiPlanche.modele()) === modele, avant);
  assert.equal(await snapshot(), avant, "un seul Annuler restaure exactement le modèle");
  console.log("F23 : raccourci, aperçu, rejet, Échap, clic synthétique, accord explicite, rejeu et Annuler vérifiés.");
} finally {
  await navigateur.close();
  await rm(exemples, { recursive: true, force: true });
}
