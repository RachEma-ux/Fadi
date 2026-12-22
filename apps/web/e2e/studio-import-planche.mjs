#!/usr/bin/env node
/**
 * Recette Studio — importer une Planche dans les cartes 01 à 04 (lot IP-1b), par l'interface réelle :
 *   1. le propriétaire enregistre une Planche (dessin synthétique, `fixtures/planche-maison-studio.json`) ;
 *   2. à l'accueil de Studio, « Importer depuis la Planche » crée une étude avec la copie (390 px) ;
 *   3. les quatre cartes montrent la ligne « Source » ; la carte 04 rappelle les formes sans quantités ;
 *   4. dans une variante vide, Inser ouvre la boîte (sans effet dans un champ), trois sections pliées ; l'ajout est un
 *      seul geste, annulable ; une Planche vide est refusée ; une Planche déjà copiée n'est pas importée deux fois ;
 *      un volume sans classe d'un dessin qui a contenu un site importé est décoché, et n'entre que coché ;
 *   5. un autre compte ne voit ni ne lit la Planche ; la boîte et son bilan sont traduits en anglais ;
 *      un fichier .planche importé dans ce compte y apparaît sans autre geste ;
 *   6. la Planche n'est pas modifiée, et aucune position ne figure dans la réponse.
 *
 * BASE_URL=http://localhost:3001 node apps/web/e2e/studio-import-planche.mjs
 */
import { chromium } from "playwright";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, ""), OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const MAISON = JSON.parse(readFileSync(new URL("./fixtures/planche-maison-studio.json", import.meta.url), "utf8"));
const VIDE = { ...MAISON, racine: { ...MAISON.racine, sommets: {}, aretes: {}, faces: {}, occurrences: {} }, definitions: {}, annotations: undefined };
const erreurs = [];
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
async function compte(nom, options) {
  const context = await browser.newContext(options);
  const r = await inscrireAvecContexte(context.request, BASE, { email: `ip1b-${nom}-${Date.now()}@example.com`, password: randomBytes(18).toString("hex"), displayName: nom });
  if (r.status !== 201) throw new Error(`inscription ${r.status}`);
  const api = async (methode, chemin, data) => {
    const x = await context.request[methode](`${BASE}${chemin}`, data === undefined ? {} : { data, headers: { origin: BASE } });
    return { status: x.status(), body: await x.json().catch(() => null) };
  };
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  return { context, page, api };
}
const photo = (page, nom) => (OUT ? page.screenshot({ path: `${OUT}/${nom}.png` }) : undefined);

try {
  const a = await compte("Proprietaire", { viewport: { width: 390, height: 844 }, hasTouch: true, locale: "fr-CH" });
  const { page, api } = a;
  check("1. Planches enregistrées", (await api("put", "/sandbox/planches/maison", { nom: "Maison", modele: MAISON, versionBase: 0, operations: [] })).status === 200
    && (await api("put", "/sandbox/planches/vide", { nom: "Esquisse neuve", modele: VIDE, versionBase: 0, operations: [] })).status === 200);
  const avant = JSON.stringify((await api("get", "/sandbox/planches/maison")).body);
  const projet = (await api("post", "/projects", { code: `P.IP.${Date.now() % 1e6}`, name: "Import de la Planche (recette)" })).body;
  const reponse = JSON.stringify((await api("get", "/studio/api/planches/maison/import")).body);
  check("6a. aucune position dans la réponse", !/latitude|longitude|epsg|"terrain"|"parcelle"/i.test(reponse));

  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  const boite = page.locator("[data-studio-import-planche]");
  await boite.locator('[data-studio-planche="maison"]').check();
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  check("2a. trois sections pliées", (await boite.locator("details").count()) === 3 && (await boite.locator("details[open]").count()) === 0);
  check("2a bis. avertissement avant de valider", await boite.locator("[data-studio-import-planche-site]").isVisible());
  await photo(page, "accueil-boite-390");
  const debord = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("2b. aucun débordement à 390 px", debord <= 0, `${debord} px`);
  const cible = await boite.locator("[data-studio-import-planche-ajouter]").boundingBox();
  check("2c. bouton d’au moins 44 px", (cible?.height ?? 0) >= 44);
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  await page.waitForURL(/\/variantes\//);
  await page.locator("[data-studio-plan-un-niveau]", { hasText: "Le plan montre un seul niveau : « Rez »" }).waitFor();
  check("2d. étude créée et ouverte, plan cadré sur un seul niveau", true);
  const adresse = new URL(page.url()).pathname;
  for (const [i, domaine] of ["dessin", "bim", "visualisation", "documentation"].entries()) {
    await page.goto(`${BASE}${adresse}?domaine=${domaine}`);
    const source = page.locator('[data-studio-source-planche="maison"]');
    await source.waitFor();
    check(`3. carte 0${i + 1} : ligne « Source »`, /^Source : Planche Maison ?copie du /.test((await source.innerText()).replace(/\s+/g, " ").trim()));
    if (domaine === "documentation") check("3b. carte 04 : formes sans quantités", (await page.locator("[data-studio-metre-sans-quantites]").getAttribute("data-studio-metre-sans-quantites")) === "1");
    if (domaine === "visualisation") {
      const decompte = page.locator("[data-studio-vue3d-decompte]", { hasText: "mur" });
      await decompte.waitFor();
      check("3c. carte 03 : le décompte nomme murs et formes", /\d+ murs? · .*\d+ formes?/.test(await decompte.innerText()), await decompte.innerText());
      check("3d. carte 03 : aucune phrase de plan sous la 3D", (await page.locator("[data-studio-plan-un-niveau]").count()) === 0);
    }
    await photo(page, `carte-0${i + 1}-390`);
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  const etude = (await api("post", `/projects/${projet.id}/studio/studies`, { name: "Variante vide" })).body;
  await page.goto(`${BASE}/studio/projets/${projet.id}/etudes/${etude.study.id}/variantes/${etude.variant.id}?domaine=dessin`);
  await page.locator("[data-studio-canevas]").waitFor();
  const champ = page.locator('[data-studio-panneaux] input:visible:not([type="checkbox"]):not([disabled])').first();
  await champ.focus();
  await page.keyboard.press("Insert");
  check("4a. Inser sans effet dans un champ", (await boite.count()) === 0);
  await champ.blur();
  await page.keyboard.press("Insert");
  await boite.locator('[data-studio-planche="vide"]').check();
  await boite.locator('[data-studio-import-planche-message="vide"]').waitFor();
  check("4b. Planche vide refusée", await boite.locator("[data-studio-import-planche-ajouter]").isDisabled());
  await boite.locator('[data-studio-planche="maison"]').check();
  await boite.locator('[data-studio-bilan="converti"]').waitFor();
  await photo(page, "boite-1280");
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  const source = page.locator("[data-studio-source-planche]");
  await source.waitFor();
  check("4c. copie dans le brouillon, un seul niveau en plan", (await page.locator("[data-studio-plan-un-niveau]", { hasText: "Le plan montre un seul niveau : « Rez »" }).count()) === 1);
  await page.keyboard.press("Control+z");
  await source.waitFor({ state: "detached" });
  check("4d. un seul Annuler retire tout l’import", true);
  await page.keyboard.press("Control+Shift+z");
  await source.waitFor();
  await page.keyboard.press("Insert");
  await boite.locator('[data-studio-planche="maison"]').check();
  await boite.locator('[data-studio-import-planche-message="deja"]').waitFor();
  check("4e. pas de second import de la même Planche", await boite.locator("[data-studio-import-planche-ajouter]").isDisabled());
  await page.keyboard.press("Escape");

  // Le même dessin, qui a contenu un site importé : seul le bâtiment prouvé entre d'office.
  const SITE = { ...MAISON, annotations: { ...MAISON.annotations, reglages: { ...MAISON.annotations?.reglages, donneesExtensions: { "origine-objets": { "site-importe": true } } } } };
  await api("put", "/sandbox/planches/jardin", { nom: "Maison et jardin", modele: SITE, versionBase: 0, operations: [] });
  for (const cocher of [false, true]) {
    await page.setViewportSize(cocher ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    await page.goto(`${BASE}/studio`);
    await page.locator("[data-studio-importer-planche]").click();
    await boite.locator('[data-studio-planche="jardin"]').check();
    const ligne = boite.locator('[data-studio-import-planche-verifier="3"]');
    await ligne.waitFor();
    if (!cocher) check("4f. éléments sans preuve : comptés dans « Ne passe pas », décochés", !(await ligne.locator("input").isChecked()) && /Copier aussi 3 éléments sans classe[\s\S]*Étage, Groupe, Entrée/.test(await ligne.innerText()) && /3 éléments sans classe/.test(await boite.locator('[data-studio-bilan="absent"] summary').innerText()), await ligne.innerText());
    else {
      // Un appui sur le texte, boîte défilée : la ligne reste sous le doigt et se coche.
      await ligne.click();
      check("4h. appui sur la ligne : cochée", await ligne.locator("input").isChecked());
    }
    await photo(page, `verifier-${cocher ? "coche-390" : "decoche-1280"}`);
    await boite.locator("[data-studio-import-planche-ajouter]").click();
    await page.waitForURL(/\/variantes\//);
    await page.locator("[data-studio-source-planche]").waitFor();
    const [, etudeId, varianteId] = new URL(page.url()).pathname.match(/etudes\/([^/]+)\/variantes\/([^/]+)/);
    const doc = (await api("get", `/projects/${projet.id}/studio/studies/${etudeId}/variants/${varianteId}`)).body.revision.document;
    check(cocher ? "4i. cochés : volume, scène et niveau entrent" : "4g. non cochés : ils restent dans la Planche", [doc.subdivisions, doc.scenes, doc.niveaux].map((l) => l?.length ?? 0).join() === (cocher ? "1,1,2" : "0,0,1") && doc.sources?.length === 1);
  }
  await page.setViewportSize({ width: 1280, height: 900 });

  await a.context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  await boite.locator('[data-studio-planche="maison"]').check();
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  await boite.locator("summary").evaluateAll((l) => l.forEach((x) => x.click()));
  const anglais = await boite.innerText();
  const reste = anglais.match(/[^\n]*\b(mur|murs|niveaux|dalle|forme|formes|sans|Enregistrée|vide|Ne passe|une|les)\b[^\n]*/g) ?? [];
  check("5b. boîte et bilan en anglais", reste.length === 0 && anglais.includes("Carried over as is"), reste.join(" | "));
  await photo(page, "boite-en-1280");

  const b = await compte("Autre", { viewport: { width: 1280, height: 900 } });
  check("5a. un autre compte ne voit ni ne lit la Planche", (await b.api("get", "/studio/api/planches")).body.planches.length === 0 && (await b.api("get", "/studio/api/planches/maison/import")).status === 404);
  // Le cas du propriétaire d'une copie : fichier .planche reçu, importé dans la Planche de son propre compte.
  const texteModele = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele: MAISON });
  const fichier = { format: "fadi-planche/1", nom: "Maison reçue", exporteLe: new Date().toISOString(), empreinte: createHash("sha256").update(texteModele).digest("hex"), modele: texteModele };
  await b.page.goto(`${BASE}/sandbox`);
  await b.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await b.page.waitForFunction(() => !!window.fadiPlanche);
  await b.page.locator("[data-planche-vue]").focus();
  await b.page.keyboard.press("Alt+F1");
  const [choix] = await Promise.all([b.page.waitForEvent("filechooser"), b.page.locator("[data-planche-natif-importer]").click()]);
  const enregistree = b.page.waitForResponse((x) => x.request().method() === "PUT" && x.url().includes("/sandbox/planches/") && x.ok() && (x.request().postData() ?? "").includes("Maison reçue"), { timeout: 45000 });
  await choix.setFiles({ name: "maison.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  // La Planche s'enregistre seule : on attend l'envoi accepté par le serveur, pas une durée.
  await enregistree;
  const recue = (await b.api("get", "/studio/api/planches")).body.planches.find((x) => x.nom === "Maison reçue");
  check("5c. un fichier .planche importé apparaît seul dans la liste de Studio", !!recue && (await b.api("get", `/studio/api/planches/${recue.id}/import`)).body?.statut === "pret");
  check("6b. la Planche est inchangée", JSON.stringify((await api("get", "/sandbox/planches/maison")).body) === avant);
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("recette menée à son terme", false, String(e?.stack ?? e));
} finally {
  await browser.close();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette réussie");
process.exit(echecs ? 1 : 0);
