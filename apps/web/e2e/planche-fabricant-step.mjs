/** F15.3. Le STEP synthétique est un assemblage OCCT nommé, exporté en mm. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-fabricant-step";
const temoin = readFileSync(new URL("./fixtures/planche-fabricant-step.step", import.meta.url));
const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const chemin = (r) => new URL(r.url()).pathname;
const lectureStep = (r) => r.request().method() === "POST" && chemin(r) === "/sandbox/references/lire-step";
const encadre = (recu, attendu) => {
  assert.equal(recu.length, attendu.length);
  for (const [i, valeur] of attendu.entries()) assert.ok(Math.abs(recu[i] - valeur) < 1e-6, `${recu[i]} au lieu de ${valeur}`);
};

function verifierGeometrie(lu) {
  assert.deepEqual(lu.chemins, [["Assemblage", "Socle"], ["Assemblage", "Module", "Pivot"]]);
  assert.deepEqual(lu.ignores, []);
  assert.equal(lu.uniteSource.metresParUnite, 0.001);
  assert.equal(lu.lecture.uniteFichier, 1);
  assert.equal(lu.lecture.axeFichier, "z");
  const boites = lu.lecture.objets.map(({ positions, pose }) => {
    const mini = Array(3).fill(Infinity);
    const maxi = Array(3).fill(-Infinity);
    for (let i = 0; i < positions.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const p = pose[j * 4] * positions[i] + pose[j * 4 + 1] * positions[i + 1] + pose[j * 4 + 2] * positions[i + 2] + pose[j * 4 + 3];
        mini[j] = Math.min(mini[j], p);
        maxi[j] = Math.max(maxi[j], p);
      }
    }
    return [mini, maxi].flat();
  });
  assert.equal(boites.length, 2);
  encadre(boites[0], [0, 0, 0, 1, 2, 3]);
  encadre(boites[1], [2, 6, 9, 4, 6.5, 10.5]);
}

async function tester(mobile) {
  const id = `recette-step-${mobile ? "mobile" : "bureau"}`;
  const contexte = await browser.newContext({
    acceptDownloads: true,
    locale: "fr-CH",
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await contexte.newPage();
  page.setDefaultTimeout(30_000);
  const erreurs = [];
  const wasm = [];
  const archives = [];
  let dernierPut = 0;
  const actifs = new Set();
  const miseAJour = (r) => r.method() === "PUT" && new URL(r.url()).pathname === `/sandbox/planches/${id}`;
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (/\/occt-wasm[^/]*\.wasm$/.test(url.pathname)) wasm.push(r.url());
    if (r.method() === "POST" && url.pathname === "/sandbox/references") archives.push(r.url());
    if (miseAJour(r)) { actifs.add(r); dernierPut = Date.now(); }
  });
  const finPut = (r) => {
    if (actifs.delete(r)) dernierPut = Date.now();
  };
  page.on("requestfinished", finPut);
  page.on("requestfailed", finPut);
  try {
    await inscrireDansLaPage(page, `step-${id}-${Date.now()}@example.com`, `${randomBytes(18).toString("hex")}A9!`, base);
    await page.waitForURL(/\/(accueil|projets)$/);
    const modele = { racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} }, definitions: {}, prochainId: 1 };
    const initialisation = await contexte.request.put(`${base}/sandbox/planches/${id}`, { data: { nom: id, modele, versionBase: 0, operations: [] } });
    assert.equal(initialisation.status(), 200, await initialisation.text());
    await page.goto(`${base}/sandbox`);
    await page.waitForFunction(() => Boolean(window.fadiPlanche));
    const menu = page.locator("[data-planche-menu-ouvrir]");
    await menu.click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator(`[data-planche-ouvrir-compte='${id}']`).or(page.locator(`[data-planche-ouvrir='${id}']`)).first().click();
    await page.waitForFunction((nom) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") === nom, id);
    const pas = await page.evaluate(() => window.fadiPlanche.pas());
    const panneau = page.locator("[data-planche-fabricant]");
    const entree = page.locator("[data-planche-import-fabricant-entree]");
    const fichier = { name: mobile ? "assemblage.stp" : "assemblage.step", mimeType: "application/octet-stream", buffer: temoin };

    // Une analyse lente peut être annulée avant archivage, y compris sur téléphone.
    let debloquer;
    const demandeBloquee = new Promise((resolve) => { debloquer = resolve; });
    const arreterLecture = async (route) => {
      await demandeBloquee;
      await route.abort().catch(() => undefined);
    };
    await page.route("**/sandbox/references/lire-step", arreterLecture);
    try {
      await entree.setInputFiles(fichier);
      await panneau.locator("[data-planche-fabricant-step-annuler]").click();
      await panneau.locator("[data-planche-fabricant-step-annuler]").waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas);
      assert.equal(archives.length, 0);
    } finally {
      debloquer();
      await page.unroute("**/sandbox/references/lire-step", arreterLecture);
    }

    await menu.click();
    await page.locator("[data-planche-menu-item='importer']").click();
    const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-importer='step']").click()]);
    const [reponse] = await Promise.all([page.waitForResponse(lectureStep), choix.setFiles(fichier)]);
    assert.equal(reponse.status(), 200, await reponse.text());
    verifierGeometrie(await reponse.json());
    const confirmation = panneau.locator("[data-planche-fabricant-step-confirmer]");
    await confirmation.waitFor();
    const action = panneau.locator("[data-planche-commande='poser-releve']");
    assert.ok(await action.isDisabled());
    assert.equal(await panneau.locator("[data-planche-commande='importer-fabricant']").count(), 0);
    assert.equal(archives.length, 0);
    const assemblage = panneau.locator("[data-planche-fabricant-step-assemblage]");
    const chemins = await assemblage.locator("[data-planche-fabricant-step-chemin]").evaluateAll((el) => el.map((x) => x.getAttribute("data-planche-fabricant-step-chemin")));
    assert.deepEqual(chemins, ["Assemblage / Socle", "Assemblage / Module / Pivot"]);
    assert.equal(await assemblage.locator(":scope > li > ul > li > ul > li").textContent(), "Pivot");
    await confirmation.check();
    const [archive, rapport] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && chemin(r) === "/sandbox/references"),
      page.waitForEvent("download"),
      action.click(),
    ]);
    assert.ok(archive.ok(), await archive.text());
    assert.match(rapport.suggestedFilename(), /\.rapport\.txt$/);
    const texteRapport = readFileSync(await rapport.path(), "utf8");
    assert.match(texteRapport, /Import STEP/);
    assert.match(texteRapport, /Unité lue :/);
    assert.match(texteRapport, /Repère de la référence : Planche, mètres, Z vers le haut/);
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas);
    const fiche = await page.evaluate(() => {
      const m = window.fadiPlanche.modele();
      return { refs: Object.values(m.annotations.references), objets: Object.keys(m.racine.occurrences).length };
    });
    assert.equal(fiche.objets, 0);
    assert.equal(fiche.refs.length, 1);
    const [reference] = fiche.refs;
    assert.equal(reference.format, "step");
    assert.equal(reference.echelle, 1);
    assert.equal(reference.verrouille, true);
    assert.ok(reference.triangles > 0);
    await page.waitForFunction((rid) => window.fadiPlanche.referencesDessinees().includes(rid), reference.id);
    const original = await contexte.request.get(`${base}/sandbox/references/${reference.fichier.id}`);
    assert.ok(original.ok(), await original.text());
    assert.deepEqual(await original.body(), temoin);
    await page.screenshot({ path: `${out}/${mobile ? "mobile" : "bureau"}.png` });

    if (!mobile) {
      await attendreSynchroAuRepos(page);
      const limite = Date.now() + 30_000;
      while (actifs.size > 0 || Date.now() - dernierPut < 1500) {
        assert.ok(Date.now() < limite, "La Planche ne revient pas au repos.");
        await page.waitForTimeout(100);
      }
      const sceneArchivee = `/sandbox/references/${reference.fichier.id}/scene-step`;
      const [relu] = await Promise.all([page.waitForResponse((r) => chemin(r) === sceneArchivee), page.reload()]);
      assert.ok(relu.ok(), await relu.text());
      verifierGeometrie(await relu.json());
      await page.waitForFunction((rid) => window.fadiPlanche?.referencesDessinees().includes(rid), reference.id);
      await entree.setInputFiles({ name: "illisible.step", mimeType: "application/octet-stream", buffer: Buffer.from("STEP tronqué") });
      await panneau.locator("[data-planche-fabricant-erreur]").waitFor();
      await entree.setInputFiles({ name: "non-pris-en-charge.iges", mimeType: "application/octet-stream", buffer: Buffer.from("IGES non pris en charge") });
      await panneau.locator("[data-planche-fabricant-erreur]").filter({ hasText: /IGES/i }).waitFor();
      assert.equal(archives.length, 1);
    }
    assert.deepEqual(wasm, [], "OCCT ne se charge jamais dans le navigateur pour le parcours STEP.");
    assert.deepEqual(erreurs, []);
  } finally {
    await contexte.close();
  }
}

try {
  mkdirSync(out, { recursive: true });
  await tester(false);
  await tester(true);
  console.log("F15.3 : assemblage STEP reçu, unité confirmée, dimensions vérifiées, octets archivés, relecture serveur et parcours mobile sans OCCT.");
} finally {
  await browser.close();
}
