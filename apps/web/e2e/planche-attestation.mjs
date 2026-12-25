/**
 * Recette « attestation de surfaces » du lot d'échange, sur l'API réelle (cas 4, C3.4 et C5) : aucune réponse simulée.
 *
 * Trois locaux dont un au contour ouvert, un jalon « Permis ». Texte cité saisi, attestation du dessin courant, puis
 * attestation scellée du jalon : le PDF dit « partiel » et le motif, le serveur refait le paquet avant de l'accepter.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log NODE_OPTIONS=--import=tsx node apps/web/e2e/planche-attestation.mjs
 *   QUATRE_VUES=1 : 390 et 1280 px, en français et en anglais.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { ajouterRectangle, creerLocal, lireZip, modeleVide, poserJalon, poserRevision, registreCompte, registreVide, saisirSurface, v3 } from "@parcours/sandbox-planche-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/planche-attestation";
mkdirSync(OUT, { recursive: true });
const CITE = "Seule la surface intérieure de chaque pièce est comptée.";
const TEXTES = {
  fr: { detail: "3 locaux, 1 non évalué", alerte: "1 local non évalué : total partiel", change: /Le dessin a changé depuis le jalon «\u00a0Permis\u00a0»/, telecharger: "Télécharger le jeu préparé" },
  en: { detail: "3 rooms, 1 not assessed", alerte: "1 room not assessed: partial total", change: /The drawing has changed since the milestone “Permis”/, telecharger: "Download prepared set" },
};

function dessin() {
  let m = modeleVide();
  const locaux = [["101", "Séjour", 5], ["102", "Cuisine", 3], ["103", "Bureau", 4]].map(([numero, nom, largeur], i) => {
    const suite = ajouterRectangle(m, v3(i * 6, 0, 0), v3(largeur, 0, 0), v3(0, 4, 0)).modele;
    const face = Object.keys(suite.racine.faces).find((f) => !m.racine.faces[f]);
    const r = creerLocal(suite, face, { numero, nom });
    assert.ok(r.ok);
    m = r.modele;
    return { id: r.id, face };
  });
  [100, 50, 100].forEach((pourcentage, i) => {
    m = saisirSurface(m, `essai-${i}`, { genre: "part", categorie: "Surface d'essai", source: "Texte d'essai, art. 2", local: locaux[i].id, pourcentage });
  });
  // Contour ouvert : la face du troisième local n'existe plus.
  const { [locaux[2].face]: _ouverte, ...faces } = m.racine.faces;
  return poserRevision({ ...m, racine: { ...m.racine, faces } }, { indice: "A", statut: "Partagé" }).modele;
}
const pdfDe = async (telechargement) => {
  const fichiers = lireZip(new Uint8Array(readFileSync(await telechargement.path())));
  const pdf = fichiers.find((f) => f.nom.endsWith("attestation-surfaces.pdf"));
  assert.ok(pdf, fichiers.map((f) => f.nom).join());
  return { octets: pdf.donnees, texte: Buffer.from(pdf.donnees).toString("latin1"), manifeste: Buffer.from(fichiers.find((f) => f.nom === "manifeste.txt").donnees).toString("utf8") };
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [largeur, langue] of [[1280, "fr"], [390, "en"], ...(process.env.QUATRE_VUES ? [[1280, "en"], [390, "fr"]] : [])]) {
    const dit = TEXTES[langue], suffixe = `${largeur}-${langue}`, T = `${Date.now()}-${suffixe}`;
    const contexte = await navigateur.newContext({ serviceWorkers: "block", viewport: { width: largeur, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const r = await inscrireAvecContexte(contexte.request, BASE, { email: `attestation-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: "Essai" });
    assert.equal(r.status, 201, JSON.stringify(r));
    const appel = async (methode, chemin, data) => {
      const x = await contexte.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE }, data });
      assert.ok(x.ok(), `${chemin} : ${x.status()} ${await x.text()}`);
      return x.json().catch(() => null);
    };
    const projet = (await appel("POST", "/projects", { code: `P.AT-${T}`, name: "Maison d'essai" })).id;
    const modele = dessin(), cle = `attestation-${T}`;
    const j = poserJalon(registreVide(), modele, { id: "j1", nom: "Permis", date: "2026-12-20T09:10:00.000Z" });
    await appel("PUT", `/sandbox/planches/${cle}`, { nom: "Maison d'essai", modele, versionBase: 0, operations: [] });
    await appel("PUT", `/sandbox/planches/${cle}/versions`, { infos: { altitudeRef: null }, registre: registreCompte(j.registre) });
    await appel("PUT", `/sandbox/planches/${cle}/jalons/j1`, { contenu: j.contenu });

    const page = await contexte.newPage(), erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(`${BASE}/sandbox?planche=${cle}`);
    await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().annotations?.locaux ?? {}).length === 3);
    await page.locator("[data-planche-vue]").focus();
    for (const touche of ["Control+Shift+Space", "Shift+I", "l"]) await page.keyboard.press(touche);
    const lot = page.locator("[data-planche-lot]");
    for (const s of ["ifc", "dxf", "pdf", "csv"]) await lot.locator(`[data-planche-lot-sortie='${s}']`).uncheck();
    await lot.locator("[data-planche-lot-sortie='surfaces']").check();
    const libelle = lot.locator("label:has([data-planche-lot-sortie='surfaces'])");
    assert.ok((await libelle.innerText()).includes(dit.detail), await libelle.innerText());
    const [bCase, bDetail] = [await libelle.locator("input").boundingBox(), await libelle.locator("small").boundingBox()];
    assert.equal(bDetail.y >= bCase.y + bCase.height - 2, largeur < 600, "au téléphone, le détail passe sous le libellé");
    const section = lot.locator('[data-section-pliable="attestation-surfaces"]');
    assert.ok((await section.locator("summary").innerText()).includes(dit.alerte));
    await section.locator("summary").click();
    assert.equal(await section.locator("[data-attestation-categorie]").inputValue(), "Surface d'essai", "une seule catégorie : elle est choisie");

    // --- Attestation du dessin courant, sans puis avec texte cité -------------------------------------------------------
    await lot.locator("[data-planche-lot-nom]").fill("Permis");
    const emettre = async () => {
      const [t] = await Promise.all([page.waitForEvent("download"), lot.locator("[data-planche-commande='emettre-lot']").click()]);
      return pdfDe(t);
    };
    const sans = await emettre();
    assert.match(sans.texte, /partiel : 1 local non/);
    assert.match(sans.texte, /contour ouvert/);
    assert.doesNotMatch(sans.texte, /Texte cit/);
    const pas = await page.evaluate(() => window.fadiPlanche.pas());
    await section.locator("[data-attestation-texte]").fill(CITE);
    const avec = await emettre();
    assert.match(avec.texte, /Texte cit/);
    assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), pas + 1, "texte cité : un seul pas");
    console.log(`✓ ${suffixe} : attestation du dessin, partielle et motivée ; texte cité seulement s'il est saisi`);
    await section.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/panneau-${suffixe}.png` });

    // --- Attestation scellée du jalon -----------------------------------------------------------------------------------
    await attendreSynchroAuRepos(page, { envoiAccepte: true });
    const emission = lot.locator("[data-emission-jalon]");
    if (!(await emission.locator("[data-jalon-source]").isVisible())) await emission.locator('[data-section-pliable="preparer-jalon"] > summary').click();
    await emission.locator("[data-jalon-source]").selectOption("j1");
    assert.match(await emission.locator("[data-attestation-change]").innerText(), dit.change);
    await emission.locator("[data-preparer-jalon]").click();
    const telecharger = emission.getByRole("button", { name: dit.telecharger });
    const [t] = await Promise.all([page.waitForEvent("download"), telecharger.click()]);
    const scelle = await pdfDe(t);
    assert.ok(scelle.texte.includes(j.jalon.empreinte) && scelle.manifeste.includes(j.jalon.empreinte), "même empreinte dans le PDF et le manifeste");
    assert.doesNotMatch(scelle.texte, /Texte cit/, "le jalon ne connaît pas le texte saisi après lui");
    writeFileSync(`${OUT}/attestation-${suffixe}.pdf`, avec.octets);
    await emission.locator("[data-attestation-change]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/jalon-${suffixe}.png` });
    if (!(await emission.locator("[data-projet-emission]").isVisible())) await emission.locator('[data-section-pliable="publier-jalon"] > summary').click();
    await emission.locator("[data-projet-emission]").selectOption(projet);
    const [depot] = await Promise.all([
      page.waitForResponse((x) => x.request().method() === "POST" && new URL(x.url()).pathname === `/sandbox/planches/emissions/projets/${projet}`),
      emission.locator("[data-partager-jalon]").click(),
    ]);
    assert.equal(depot.status(), 200, await depot.text());
    assert.deepEqual(erreurs, []);
    console.log(`✓ ${suffixe} : attestation du jalon scellée, refaite à l'identique et acceptée par le serveur`);
    await contexte.close();
  }
  console.log("Attestation de surfaces : recette verte");
} finally {
  await navigateur.close();
}
