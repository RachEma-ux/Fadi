import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3001";
const out = process.env.OUT ?? "atelier-captures/studio05-rattachement";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [lang, width] of [["fr", 1280], ["en", 390]]) {
    const fr = lang === "fr";
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(12000);
    await page.addInitScript(l => localStorage.setItem("fadi.langue", l), lang);
    const api = page.request;
    const compte = await inscrireAvecContexte(api, base, {
      email: "studio05-" + randomUUID() + "@example.com", password: randomUUID() + "Az1!",
    });
    assert.equal(compte.status, 201);
    const envoyer = async (path, data, status = 201, method = "POST") => {
      const r = await api.fetch(base + path, { method, headers: { origin: base }, data });
      assert.equal(r.status(), status, method + " " + path + " " + r.status());
      if (status !== 204) return r.json();
    };
    const etudes = "/studio05/api/studies";
    const configuration = {
      schema: "studio05-brouillon/1",
      cadre: { nom: "Essai V02", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
      revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true,
      mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
      recit: [],
    };
    const creer = () => envoyer(etudes, { creationId: randomUUID(), configuration });
    const { id, revision } = await creer();
    const chemin = etudes + "/" + id;
    const lien = chemin + "/project";
    const lire = async path => {
      const r = await api.get(base + path);
      assert.equal(r.status(), 200);
      return r.json();
    };
    const avant = await lire(chemin);
    const avantVersion = await lire(chemin + "/versions/1");
    const panneau = page.locator(".analyse-sites details").filter({ has: page.locator("[data-etude-projet]") }).last();
    const bloc = panneau.locator("[data-etude-projet]");
    const choix = bloc.locator("select");
    const confirmer = bloc.getByRole("button", { name: fr ? "Confirmer le rattachement" : "Confirm link", exact: true });
    const sommaire = page.locator(".analyse-sites summary").filter({ hasText: fr ? /^Études$/ : /^Studies$/ });
    const section = sommaire.locator("xpath=..");
    const ouvrir = section.getByRole("button", { name: fr ? "Ouvrir" : "Open", exact: true });
    const relire = async () => {
      await page.goto(base + "/studio/analyse-sites?onglet=cadrer");
      await sommaire.click();
      await section.getByLabel(fr ? "Choisir une étude" : "Choose a study", { exact: true }).selectOption(String(id));
      await ouvrir.first().click();
      await bloc.waitFor();
    };
    const capture = async etat => {
      await bloc.scrollIntoViewIfNeeded();
      assert(await bloc.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1));
      await bloc.screenshot({ path: out + "/" + lang + "-" + etat + ".png" });
    };
    let ecritures = 0;
    page.on("request", r => { if (r.method() === "PUT" && r.url() === base + lien) ecritures++; });
    await relire();
    await bloc.getByText(fr ? /Autorisation non évaluée/ : /Permission not assessed/).waitFor();
    assert(await confirmer.isDisabled());
    await capture("refus");
    const projet = await envoyer("/projects", { code: "V02", name: "Site V02" });
    const data = { projectId: projet.id, expectedRevision: revision };
    await envoyer(lien, { ...data, expectedRevision: revision + 1 }, 409, "PUT");
    await relire();
    await choix.locator("option").nth(1).waitFor({ state: "attached" });
    assert.equal(await choix.inputValue(), "");
    assert(await confirmer.isDisabled());
    await capture("vide");
    await choix.focus();
    await choix.press("ArrowDown");
    assert.equal(await choix.inputValue(), projet.id);
    await bloc.getByRole("button", { name: fr ? "Annuler le rattachement" : "Cancel", exact: true }).click();
    assert(await sommaire.evaluate(e => e === document.activeElement));
    assert.equal(ecritures, 0);
    assert.equal((await lire(lien)).project, null);
    await sommaire.click();
    await choix.selectOption(projet.id);
    // Simuler uniquement la perte du droit après le choix. Vérifier le lien sur le serveur réel.
    await page.route(base + lien, r => {
      assert.equal(r.request().method(), "PUT");
      return r.fulfill({ status: 403, json: { error: "project_access_unavailable" } });
    }, { times: 1 });
    await confirmer.click();
    await bloc.getByText(fr ? /Autorisation non évaluée/ : /Permission not assessed/).waitFor();
    assert(await confirmer.isDisabled());
    assert.equal(await choix.inputValue(), "");
    assert.equal(await bloc.getByText("V02 / Site V02").count(), 0);
    assert.equal((await lire(lien)).project, null);
    await relire();
    await choix.selectOption(projet.id);
    await capture("confirmation");
    await confirmer.click();
    const lie = bloc.getByText(fr ? "Étude rattachée à" : "Study linked to", { exact: true });
    await lie.waitFor();
    assert.equal(ecritures, 2);
    await relire();
    await lie.waitFor();
    await capture("lie");
    assert.equal(await choix.count(), 0);
    assert.equal((await lire(lien)).project.id, projet.id);
    assert.equal((await lire(lien)).revision, revision + 1);
    data.expectedRevision = revision + 1;
    await envoyer(lien, data, 200, "PUT");
    const autre = await envoyer("/projects", { code: "V03", name: "Site V03" });
    await envoyer(lien, { ...data, projectId: autre.id }, 409, "PUT");
    assert.equal((await lire(lien)).project.id, projet.id);
    assert.deepEqual(await lire(chemin), { ...avant, revision: revision + 1 });
    assert.deepEqual(await lire(chemin + "/versions/1"), avantVersion);
    const detacher = bloc.getByRole("button", { name: fr ? "Détacher du projet" : "Unlink from project", exact: true });
    const valider = bloc.getByRole("button", { name: fr ? "Confirmer le détachement" : "Confirm unlinking", exact: true });
    let retraits = 0;
    page.on("request", r => { if (r.method() === "DELETE" && r.url() === base + lien) retraits++; });
    await detacher.click();
    await valider.waitFor();
    await capture("detacher");
    await bloc.getByRole("button", { name: fr ? "Annuler le détachement" : "Cancel unlinking", exact: true }).click();
    await lie.waitFor();
    assert.equal(retraits, 0);
    await envoyer(lien, { expectedRevision: revision }, 409, "DELETE");
    assert.equal((await lire(lien)).project.id, projet.id);
    // Seul le GET initial est simulé ici. La révocation réelle est testée dans la suite API.
    await page.route(base + lien, r => {
      assert.equal(r.request().method(), "GET");
      return r.fulfill({ json: { revision: revision + 1, project: { indisponible: true }, choices: [] } });
    }, { times: 1 });
    await relire();
    await bloc.getByText(fr ? "Projet indisponible" : "Project unavailable", { exact: true }).waitFor();
    assert(!(await bloc.innerText()).includes(projet.name));
    assert(!(await bloc.innerHTML()).includes(projet.id));
    assert.equal(await choix.count(), 0);
    await capture("indisponible");
    await detacher.click();
    const [suppression] = await Promise.all([
      page.waitForResponse(r => r.url() === base + lien && r.request().method() === "DELETE"),
      valider.click(),
    ]);
    assert.equal(suppression.status(), 200);
    assert.deepEqual(suppression.request().postDataJSON(), { expectedRevision: revision + 1 });
    await choix.locator("option").nth(1).waitFor({ state: "attached" });
    assert.equal(await choix.inputValue(), "");
    assert.equal(retraits, 1);
    assert.equal((await lire(lien)).project, null);
    assert.deepEqual(await lire(chemin + "/versions/1"), avantVersion);
    await envoyer(lien, { expectedRevision: revision + 2, projectId: autre.id }, 200, "PUT");
    await envoyer(lien, { expectedRevision: revision + 1 }, 409, "DELETE");
    assert.equal((await lire(lien)).project.id, autre.id);
    await relire();
    await lie.waitFor();
    await detacher.click();
    await valider.click();
    await choix.locator("option").nth(1).waitFor({ state: "attached" });
    assert.equal(retraits, 2);
    assert.equal((await lire(lien)).project, null);
    await section.locator('input[type="number"]').fill("1");
    await ouvrir.nth(1).click();
    const dupliquer = section.getByRole("button", { name: fr ? "Dupliquer" : "Duplicate", exact: true });
    await dupliquer.waitFor();
    assert.equal(await bloc.count(), 0);
    const [creation] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && r.url() === base + etudes),
      dupliquer.click(),
    ]);
    assert.equal(creation.status(), 201);
    const copie = await creation.json();
    assert.notEqual(copie.id, id);
    assert.equal((await lire(etudes + "/" + copie.id + "/project")).project, null);
    const course = await Promise.all([projet, autre].map(async p => {
      const r = await api.put(base + etudes + "/" + copie.id + "/project", {
        headers: { origin: base }, data: { projectId: p.id, expectedRevision: copie.revision },
      });
      return r.status();
    }));
    assert.deepEqual(course.sort(), [200, 409]);
    await envoyer(chemin + "/archive", { expectedRevision: revision + 4 }, 204);
    await envoyer(lien, data, 404, "PUT");
    await page.context().close();
    console.log("Studio 05 rattachement OK", lang, width);
  }
} finally {
  await browser.close();
}
