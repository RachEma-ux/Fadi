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
    await page.waitForURL(/\/(accueil|projets)$/);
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
  await page.close();

  // Deux vrais imports en anglais : un refus de validation et un refus de simulation, sans écrire le modèle.
  const anglais = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, locale: "en-GB" });
  anglais.setDefaultTimeout(15000);
  await anglais.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  if (!fixture) {
    const { inscrireDansLaPage } = await import("./lib-inscription.mjs");
    await inscrireDansLaPage(anglais, `planche-propositions-en-${Date.now()}@example.com`, "planche-propositions-ci-123", base);
    await anglais.waitForURL(/\/(accueil|projets)$/);
  }
  await anglais.goto(base + (fixture ?? "/sandbox"));
  const vueAnglaise = anglais.locator("[data-planche-vue]");
  await vueAnglaise.locator("canvas").waitFor();
  await anglais.waitForFunction(() => !!window.fadiPlanche);
  const photoAnglaise = () => anglais.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
  const avantAnglais = await photoAnglaise();
  await vueAnglaise.focus();
  await anglais.keyboard.press("Control+Shift+Space");
  await anglais.keyboard.press("Shift+L");
  await anglais.locator("[data-planche-deux-temps-commande='propositions']").waitFor();
  await anglais.keyboard.press("p");
  const panneauAnglais = anglais.locator("[data-planche-panneau='propositions']");
  await panneauAnglais.waitFor();
  const refus = join(exemples, "refus.json");
  for (const [action, message] of [
    [{ action: "HORS_CATALOGUE_TEST", params: {} }, "This proposal does not follow the Drawing Board catalogue. Action 1: This action is not in the catalogue."],
    [{ action: "deplacer", params: { elements: ["f-inexistante"], vecteur: [1, 0, 0] } }, "Proposal refused. Nothing changed. Action 1: The element was not found in the open drawing context."],
  ]) {
    await writeFile(refus, JSON.stringify({ contrat: "planche-actions/1", nom: "Refusal fixture", actions: [action] }));
    await panneauAnglais.locator("input[type='file']").setInputFiles(refus);
    const alerte = panneauAnglais.getByRole("alert").filter({ hasText: message });
    await alerte.waitFor({ timeout: 10000 });
    assert.equal(await alerte.textContent(), message);
    assert.equal(await photoAnglaise(), avantAnglais, "un refus en anglais ne change pas le modèle");
  }
  await anglais.close();
  console.log("F23 : refus de validation et de simulation en anglais, modèle inchangé.");

} finally {
  await navigateur.close();
  await rm(exemples, { recursive: true, force: true });
}
