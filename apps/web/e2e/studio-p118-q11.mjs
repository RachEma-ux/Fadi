#!/usr/bin/env node
/** Q11 : étude source P.118 protégée, export IFC réel, import par le dialogue puis sauvegarde et réouverture d'une copie.
 * Exécuter sur un environnement de recette et sa base dédiée : NODE_OPTIONS=--import=tsx BASE_URL=http://localhost:3001
 * node apps/web/e2e/studio-p118-q11.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { exporterStudioQ11, produitsIfcQ11 } from "./studio-p118-q11-preuves.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const portee = new URL(BASE);
assert(["http:", "https:"].includes(portee.protocol) && !portee.username && !portee.password,
  "La recette doit viser une application de recette HTTP(S), sans identifiants dans l’URL.");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const context = await browser.newContext({ viewport: { width: largeur, height: 900 }, locale: langue === "fr" ? "fr-FR" : "en-GB" });
    await context.addInitScript(l => localStorage.setItem("fadi.langue", l), langue);
    const page = await context.newPage();
    const erreurs = [];
    page.on("pageerror", e => erreurs.push(e.message));
    const suffixe = randomUUID().slice(0, 8);
    await inscrireDansLaPage(page, "studio-q11-" + suffixe + "@example.com", "studio-q11-recette-123", BASE);
    await page.waitForURL(/\/(accueil|projets)$/);
    const api = async (method, path, data) => {
      const r = await page.request[method](BASE + path, { ...(data === undefined ? {} : { data }), timeout: 120000 });
      assert(r.ok(), method + " " + path + " : HTTP " + r.status());
      return r;
    };
    const objet = async (...args) => (await api(...args)).json();
    const reference = await objet("post", "/examples/p118-exemple-complet/import");
    assert.equal(reference.exampleMode, "reference");
    const liste = "/projects/" + reference.id + "/studio/studies";
    const { studies } = await objet("get", liste);
    const etude = studies.find(x => x.name === "Exemple Studio — P.118");
    assert(etude);
    const { variants } = await objet("get", liste + "/" + etude.id + "/variants");
    const rdc = variants.find(x => x.name === "RDC");
    assert(rdc);
    const source = liste + "/" + etude.id + "/variants/" + rdc.id;
    const ctxSource = await objet("get", source);
    assert.equal(ctxSource.canWrite, false);
    const ifc = await (await api("get", source + "/export?format=ifc")).text();
    const identites = produitsIfcQ11(ifc);
    assert.deepEqual(identites.reduce((m, o) => ({ ...m, [o.type]: (m[o.type] ?? 0) + 1 }), {}),
      { IFCWALL: 39, IFCOPENINGELEMENT: 38, IFCDOOR: 16, IFCWINDOW: 22 });
    const e = identites.find(x => x.type === "IFCOPENINGELEMENT" && x.nom === "EX118-rdc-D-002");
    assert(e);
    const lignes = ifc.split("\n");
    const cibleRelation = lignes.filter(l => l.includes("=IFCRELVOIDSELEMENT(") && l.endsWith(",#" + e.n + ");"));
    assert.equal(cibleRelation.length, 1);

    const copie = await objet("post", "/projects/" + reference.id + "/copies", { name: "Q11 IFC " + suffixe });
    assert(copie.id && copie.id !== reference.id);
    const nouvelle = await objet("post", "/projects/" + copie.id + "/studio/studies", { name: "Q11 réimport " + suffixe });
    const cible = "/projects/" + copie.id + "/studio/studies/" + nouvelle.study.id + "/variants/" + nouvelle.variant.id;
    const url = BASE + "/studio/projets/" + copie.id + "/etudes/" + nouvelle.study.id + "/variantes/" + nouvelle.variant.id;
    await page.goto(url);
    await page.locator("[data-studio-domaines]").waitFor();
    const charger = async (texte, nom) => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Shift+F9");
      const champ = page.locator("[data-studio-import-ifc-fichier]");
      await champ.setInputFiles({ name: nom, mimeType: "application/x-step", buffer: Buffer.from(texte, "utf8") });
      const rapport = page.locator("[data-studio-import-ifc-rapport]");
      await rapport.waitFor();
      return rapport;
    };
    const negatif = await charger(lignes.filter(l => l !== cibleRelation[0]).join("\n"), "q11-sans-relation.ifc");
    assert.equal(await negatif.getAttribute("data-studio-import-ifc-objets"), "76");
    const boite = page.locator('[role="dialog"]').filter({ has: page.locator("[data-studio-import-ifc-fichier]") });
    await page.keyboard.press("Escape");
    await boite.waitFor({ state: "detached" });
    const avantImport = await objet("get", cible);
    assert.equal(avantImport.revision.document.architecture?.length ?? 0, 0);
    const positif = await charger(ifc, "q11-rdc-natif.ifc");
    assert.equal(await positif.getAttribute("data-studio-import-ifc-objets"), "77");
    const sauvegarde = page.waitForResponse(r => new URL(r.url()).pathname === cible + "/commands" && r.request().method() === "POST");
    await page.locator("[data-studio-import-ifc-ajouter]").click();
    await boite.waitFor({ state: "detached" });
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Control+s");
    assert((await sauvegarde).ok());
    await page.reload();
    await page.locator('[data-studio-architecture][data-studio-type="wall"]').first().waitFor({ state: "attached" });
    const ctxCible = await objet("get", cible);
    assert.equal(ctxCible.revision.document.architecture.length, 77);
    const typologie = doc => doc.architecture.map(o => JSON.stringify([o.id, o.type, o.hostId ?? null, o.kind ?? null])).sort();
    assert.deepEqual(typologie(ctxCible.revision.document), typologie(ctxSource.revision.document));
    const idx = a => a.map(({ type, nom, guid }) => JSON.stringify([type, nom, guid])).sort();
    const cleSource = etude.id + "|" + rdc.id, cleCible = nouvelle.study.id + "|" + nouvelle.variant.id;
    assert.deepEqual(idx(produitsIfcQ11(exporterStudioQ11(ctxCible.revision.document, cleSource))), idx(identites));
    const ifcCible = await (await api("get", cible + "/export?format=ifc")).text();
    assert.deepEqual(idx(produitsIfcQ11(ifcCible)), idx(produitsIfcQ11(exporterStudioQ11(ctxCible.revision.document, cleCible))));
    assert.notDeepEqual(idx(produitsIfcQ11(ifcCible)), idx(identites));
    assert.equal((await objet("get", source)).revision.id, ctxSource.revision.id);
    assert.deepEqual(erreurs, []);
    console.log("OK Q11", langue, largeur, "RDC : 39 murs, 38 baies, annulation du négatif, sauvegarde et réouverture de la copie, identités IFC par clé");
    await context.close();
  }
} finally {
  await browser.close();
}
