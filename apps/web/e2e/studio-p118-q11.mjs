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
      { IFCWALL: 39, IFCOPENINGELEMENT: 38, IFCDOOR: 16, IFCWINDOW: 22, IFCSLAB: 1 });
    const e = identites.find(x => x.type === "IFCOPENINGELEMENT" && x.nom === "EX118-rdc-D-002");
    assert(e);
    const lignes = ifc.split("\n");
    const cibleRelation = lignes.filter(l => l.includes("=IFCRELVOIDSELEMENT(") && l.endsWith(",#" + e.n + ");"));
    assert.equal(cibleRelation.length, 1);

    const copie = await objet("post", "/projects/" + reference.id + "/copies", { name: "Q11 IFC " + suffixe });
    assert(copie.id && copie.id !== reference.id);
    const nouvelleCible = async (libelle) => {
      const etudes = "/projects/" + copie.id + "/studio/studies";
      const nouvelle = await objet("post", etudes, { name: libelle + " " + suffixe });
      const chemin = nouvelle.study.id + "/variants/" + nouvelle.variant.id;
      const url = BASE + "/studio/projets/" + copie.id + "/etudes/" + chemin.replace("/variants/", "/variantes/");
      await page.goto(url);
      await page.locator("[data-studio-domaines]").waitFor();
      // La navigation précède le chargement de la variante. Maj+F9 attend le dessin de cette révision.
      await page.locator(`[data-studio-revision-affichee="${nouvelle.revision.id}"]`).waitFor({ state: "attached" });
      return { ...nouvelle, api: etudes + "/" + chemin };
    };
    const champ = page.locator("[data-studio-import-ifc-fichier]");
    const boite = page.locator('[role="dialog"]').filter({ has: champ });
    const charger = async (texte, nom) => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Shift+F9");
      await champ.setInputFiles({ name: nom, mimeType: "application/x-step", buffer: Buffer.from(texte, "utf8") });
      const rapport = page.locator("[data-studio-import-ifc-rapport]");
      await rapport.waitFor();
      return rapport;
    };
    const sauver = async (chemin, base) => {
      const enAttente = page.waitForResponse(r => new URL(r.url()).pathname === chemin + "/commands" && r.request().method() === "POST");
      await page.locator("[data-studio-import-ifc-ajouter]").click();
      await boite.waitFor({ state: "detached" });
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Control+s");
      const http = await enAttente;
      assert(http.ok(), "La sauvegarde Studio est refusée : " + http.status());
      const { revision } = await http.json();
      assert(revision?.id && revision.parentRevisionId === base && revision.id !== base);
      const lu = (await objet("get", chemin)).revision;
      assert.equal(lu.id, revision.id, "La tête persistée doit être cette sauvegarde exacte avant rechargement");
      assert.deepEqual(lu.document, revision.document);
      return lu;
    };
    const relire = async (chemin, revision) => {
      await page.reload();
      await page.locator('[data-studio-architecture][data-studio-type="wall"]').first().waitFor({ state: "attached" });
      const relu = await objet("get", chemin);
      assert.equal(relu.revision.id, revision.id, "La tête n'a pas changé au rechargement");
      assert.deepEqual(relu.revision.document, revision.document);
      return relu;
    };
    const fichiersSansRelation = lignes.filter(l => l !== cibleRelation[0]).join("\n");
    const cibleRefus = await nouvelleCible("Q11 négatif");
    const negatif = await charger(fichiersSansRelation, "q11-sans-relation.ifc");
    assert.equal(await negatif.getAttribute("data-studio-import-ifc-objets"), "77");
    await page.keyboard.press("Escape");
    await boite.waitFor({ state: "detached" });
    const avantRefus = await objet("get", cibleRefus.api);
    assert.equal(avantRefus.revision.id, cibleRefus.revision.id);
    assert.equal(avantRefus.revision.document.architecture?.length ?? 0, 0);
    await charger(fichiersSansRelation, "q11-sans-relation.ifc");
    const refusSauve = await sauver(cibleRefus.api, avantRefus.revision.id);
    const motifRefus = doc => {
      assert.equal(doc.architecture.length, 77);
      assert(!doc.architecture.some(o => o.id === e.nom));
      const retenu = doc.nonNatifs.filter(o => o.origine.entite === "IfcOpeningElement" && o.origine.identifiant === e.guid);
      assert.equal(retenu.length, 1);
      assert.equal(retenu[0].detail, "Relation IfcRelVoidsElement absente ou ambiguë.");
      assert.equal(doc.architecture.filter(o => o.hostId === "EX118-rdc-W-009").length,
        ctxSource.revision.document.architecture.filter(o => o.hostId === "EX118-rdc-W-009").length - 1);
    };
    motifRefus(refusSauve.document);
    motifRefus((await relire(cibleRefus.api, refusSauve)).revision.document);

    const nouvelle = await nouvelleCible("Q11 réimport");
    const cible = nouvelle.api;
    const positif = await charger(ifc, "q11-rdc-natif.ifc");
    // La source compte 78 objets natifs : 39 murs, 38 baies et la dalle percée reprise par LOD-S2.
    const parType = doc => ["wall", "opening", "slab"].map(t => doc.architecture.filter(o => o.type === t).length);
    assert.deepEqual(parType(ctxSource.revision.document), [39, 38, 1]);
    assert.equal(await positif.getAttribute("data-studio-import-ifc-objets"), "78");
    const revisionCible = await sauver(cible, nouvelle.revision.id);
    const ctxCible = await relire(cible, revisionCible);
    assert.equal(ctxCible.revision.document.architecture.length, 78);
    assert.deepEqual(parType(ctxCible.revision.document), [39, 38, 1]);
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
    console.log("OK Q11", langue, largeur, "RDC : 39 murs, 38 baies, 1 dalle, annulation puis sauvegarde séparée du négatif, motif exact avant/après rechargement, révision positive et identités IFC par clé");
    await context.close();
  }
} finally {
  await browser.close();
}
