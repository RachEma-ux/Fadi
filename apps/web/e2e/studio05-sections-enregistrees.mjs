// E44 · Studio 05 contre le vrai serveur : une section retirée du dossier s'enregistre, et une section remise aussi ; une
// révision ancienne est dite comme telle. Compte jetable, aucune donnée réelle ; 1 280 px FR et 390 px EN.
//   API lancée avec son journal : API_LOG (ou MAILPIT_URL) ; BASE_URL=http://localhost:3001 node apps/web/e2e/studio05-sections-enregistrees.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const API = `${BASE}/studio05/api/studies`;
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [largeur, hauteur, en] of [[1280, 900, false], [390, 844, true]]) {
    const t = (fr, anglais) => (en ? anglais : fr);
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, serviceWorkers: "block" });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), en ? "en" : "fr");
    const compte = await inscrireAvecContexte(contexte.request, BASE, { email: `sections-${randomUUID()}@example.test`, password: `${randomUUID()}-Aa1`, displayName: "Recette" });
    assert.equal(compte.status, 201);
    const configuration = {
      schema: "studio05-brouillon/1", cadre: { nom: "Étude d’exemple", question: "Q", territoire: "T", phase: "Faisabilité", scenario: "A" }, revision: 1,
      references: [], poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e4e5dc" }, recit: [],
    };
    const creee = await contexte.request.post(API, { headers: { origin: BASE }, data: { configuration, sources: [], creationId: randomUUID() } });
    assert.equal(creee.status(), 201);
    const { id } = await creee.json();
    const sectionsAuServeur = async () => (await (await contexte.request.get(`${API}/${id}`)).json()).configuration.sectionsRetirees;

    const page = await contexte.newPage();
    page.setDefaultTimeout(15_000);
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const module = page.locator(".analyse-sites");
    const etudes = module.locator("[data-etudes-section]");
    const recit = module.locator("[data-section-dossier='recit']");
    const etat = (fr, anglais) => module.locator("[data-etat-etude]").filter({ hasText: t(fr, anglais) }).waitFor();
    const aller = (o) => module.locator(`nav a[href$='onglet=${o}']`).click();
    const ouvrir = async (revision) => {
      await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
      await etudes.locator("> summary").click();
      await etudes.locator("select").first().selectOption(String(id));
      const boutons = etudes.getByRole("button", { name: t("Ouvrir", "Open"), exact: true });
      if (revision) { await etudes.locator("input[type=number]").fill(String(revision)); await boutons.nth(1).click(); }
      else await boutons.first().click();
    };
    const enregistrer = async () => {
      await aller("cadrer");
      if (await etudes.getAttribute("open") === null) await etudes.locator("> summary").click();
      const reponse = page.waitForResponse((r) => r.request().method() === "PUT" && r.url().startsWith(API));
      await etudes.getByRole("button", { name: t("Enregistrer", "Save"), exact: true }).click();
      assert.equal((await reponse).status(), 200);
      await etat(/^Révision \d+ enregistrée$/, /^Revision \d+ saved$/);
    };

    await ouvrir();
    await etat(/^Révision \d+ enregistrée$/, /^Revision \d+ saved$/);
    await aller("livrer");
    await module.getByText(t("Ce choix vaut pour l’aperçu et l’impression. La publication garde toute l’étude.", "This choice applies to the preview and to printing. The publication keeps the whole study."), { exact: true }).waitFor();
    await recit.uncheck();
    await etat("modifications non enregistrées", "unsaved changes");
    await enregistrer();
    assert.deepEqual(await sectionsAuServeur(), ["recit"]);
    // Remise dans la même séance.
    await aller("livrer");
    await recit.check();
    await etat("modifications non enregistrées", "unsaved changes");
    await enregistrer();
    assert.equal(await sectionsAuServeur(), undefined, "la section remise est enregistrée");
    // Retirée, rouverte, puis remise.
    await aller("livrer");
    await recit.uncheck();
    await enregistrer();
    await ouvrir();
    await etat(/^Révision \d+ enregistrée$/, /^Revision \d+ saved$/);
    await aller("livrer");
    assert.equal(await recit.isChecked(), false);
    await recit.check();
    await etat("modifications non enregistrées", "unsaved changes");
    await enregistrer();
    assert.equal(await sectionsAuServeur(), undefined);
    await ouvrir();
    await etat(/^Révision \d+ enregistrée$/, /^Revision \d+ saved$/);
    await aller("livrer");
    assert.equal(await recit.isChecked(), true);
    // Révision ancienne, ouverte sans rien toucher : jamais « modifiée ».
    await ouvrir(1);
    await etat(", ancienne", ", superseded");
    await module.locator("[data-outil-etude='etat']").click();
    await module.locator("dialog[open]").getByText(t("Révision ancienne, lecture seule", "Earlier revision, read-only"), { exact: true }).waitFor();
    assert.deepEqual(erreurs, []);
    await contexte.close();
    console.log(`OK ${largeur} px, ${en ? "anglais" : "français"}`);
  }
} finally {
  await navigateur.close();
}
