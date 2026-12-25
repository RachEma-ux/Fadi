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
 *   7. la Planche change (porte élargie, mur retiré) et l'étude aussi (porte rétrécie) : « Mettre à jour » apparaît, un
 *      désaccord garde Studio, le bouton reste atteignable à 390 px, l'écriture se fait une fois, le désaccord ne revient
 *      pas, un autre compte est refusé, « Annuler la dernière fusion » rend la version d'avant ;
 *      un import coupé se termine depuis sa ligne, sans doublon, ses éléments à vérifier n'entrent que cochés, et une
 *      seconde ligne « Source » est refusée ;
 *   8. deux ouvrages au même endroit : la carte 04 signale la superposition, « Montrer » ouvre la fiche de l'ouvrage ;
 *   9. trois locaux : plan de leur niveau, fiche, section « Locaux » pliée des quantités, mise à jour d'un nom et d'une hauteur ;
 *  12. « Envoyer vers Studio » depuis « Contenus du projet » et depuis le menu de la Planche (1280 et 390 px) ;
 *  13. la même Planche envoyée de nouveau : « Déjà dans ce projet », cinq copies puis le reste, mise à jour dans une nouvelle
 *      variante, origine changée entre-temps, lecteur et autre compte ;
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
const LOCAUX = JSON.parse(readFileSync(new URL("./fixtures/planche-locaux-studio.json", import.meta.url), "utf8"));
const IFC = JSON.parse(readFileSync(new URL("./fixtures/planche-ifc-studio.json", import.meta.url), "utf8"));
const ANGLES = JSON.parse(readFileSync(new URL("./fixtures/planche-angles-studio.json", import.meta.url), "utf8"));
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
  let avant = JSON.stringify((await api("get", "/sandbox/planches/maison")).body);
  const projet = (await api("post", "/projects", { code: `P.IP.${Date.now() % 1e6}`, name: "Import de la Planche (recette)" })).body;
  const reponse = JSON.stringify((await api("get", "/studio/api/planches/maison/import")).body);
  check("6a. aucune position dans la réponse", !/latitude|longitude|epsg|"terrain"|"parcelle"/i.test(reponse));

  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  const boite = page.locator("[data-studio-import-planche]");
  await boite.locator('[data-studio-planche="maison"]').check();
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  check("2a. sections pliées, « Converti » absente quand rien ne l’est", (await boite.locator("details").count()) === 2 && (await boite.locator("details[open]").count()) === 0);
  check("2a bis. avertissement avant de valider", await boite.locator("[data-studio-import-planche-site]").isVisible());
  await photo(page, "accueil-boite-390");
  const debord = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check("2b. aucun débordement à 390 px", debord <= 0, `${debord} px`);
  const cible = await boite.locator("[data-studio-import-planche-ajouter]").boundingBox();
  check("2c. bouton d’au moins 44 px", (cible?.height ?? 0) >= 44);
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  await page.waitForURL(/\/variantes\//);
  const etage = page.locator("[data-studio-etage-plan]"), montre = () => etage.locator("option:checked").textContent();
  await etage.waitFor();
  check("2d bis. le plan dit son étage, à portée du doigt", (await montre()) === "Rez" && ((await etage.boundingBox())?.height ?? 0) >= 44);
  check("2d. étude créée et ouverte, plan cadré sur un seul niveau", true);
  const adresse = new URL(page.url()).pathname;
  for (const [i, domaine] of ["dessin", "bim", "visualisation", "documentation"].entries()) {
    await page.goto(`${BASE}${adresse}?domaine=${domaine}`);
    const source = page.locator('[data-studio-source-planche="maison"]');
    await source.waitFor();
    check(`3. carte 0${i + 1} : ligne « Source »`, /^Source : Planche Maison ?copie du /.test((await source.innerText()).replace(/\s+/g, " ").trim()));
    if (domaine === "documentation") {
      const ouvrages = page.locator("[data-studio-ouvrages]");
      await ouvrages.waitFor();
      check("3b. carte 04 : ouvrages comptés à part, repliés", (await ouvrages.getAttribute("data-studio-ouvrages")) === "1" && (await ouvrages.getAttribute("open")) === null && (await page.locator("[data-studio-metre-sans-quantites]").count()) === 0);
      await ouvrages.locator("summary").click();
      check("3b bis. sans classe dans la Planche : « Classe non déclarée »", /Classe non déclarée/.test(await ouvrages.locator('[data-studio-ouvrages-classe=""]').innerText()));
    }
    if (domaine === "visualisation") {
      const decompte = page.locator("[data-studio-vue3d-decompte]", { hasText: "mur" });
      await decompte.waitFor();
      check("3c. carte 03 : le décompte nomme murs et ouvrages", /\d+ murs? · .*\d+ ouvrages?/.test(await decompte.innerText()), await decompte.innerText());
      check("3d. carte 03 : aucun étage du plan sous la 3D", (await page.locator("[data-studio-etage-plan]").count()) === 0);
    }
    await photo(page, `carte-0${i + 1}-390`);
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  const etude = (await api("post", `/projects/${projet.id}/studio/studies`, { name: "Variante vide" })).body;
  await page.goto(`${BASE}/studio/projets/${projet.id}/etudes/${etude.study.id}/variantes/${etude.variant.id}?domaine=dessin`);
  await page.locator("[data-studio-canevas]").waitFor();
  await page.locator("[data-studio-calques-repli] > summary").click();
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
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  await photo(page, "boite-1280");
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  const source = page.locator("[data-studio-source-planche]");
  await source.waitFor();
  check("4c. copie dans le brouillon, un seul niveau en plan", (await page.locator("[data-studio-etage-plan] option:checked").textContent()) === "Rez");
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

  // 7. Mettre à jour depuis la Planche (IP-2), dans l'étude créée à l'accueil.
  await a.context.addInitScript(() => localStorage.setItem("fadi.langue", "fr"));
  await page.setViewportSize({ width: 390, height: 844 });
  const [, , , projetId, , studyId, , variantId] = adresse.split("/"), V = `/projects/${projetId}/studio/studies/${studyId}/variants/${variantId}`, portee = { projectId: projetId, studyId, variantId };
  const tete = async () => (await api("get", V)).body.revision, porteDe = (r) => r.document.architecture.find((x) => x.kind === "porte");
  const majs = async () => (await api("get", `/studio/api/planches/mises-a-jour?${new URLSearchParams(portee)}`)).body.planches;
  const bouton = page.locator("[data-studio-source-maj]"), ouvrir = async () => { await page.goto(`${BASE}${adresse}?domaine=dessin`); await page.locator('[data-studio-source-planche="maison"]').waitFor(); };
  await ouvrir();
  check("7a. copie à jour : rien à proposer, pas de bouton", (await majs()).length === 0 && (await bouton.count()) === 0);
  const murs = Object.fromEntries(Object.entries(MAISON.annotations.murs).filter(([, w]) => w.baies?.length).map(([k, w]) => [k, { ...w, baies: w.baies.map((x) => (x.genre === "porte" ? { ...x, largeur: 1.1 } : x)) }]));
  const refend = Object.values(MAISON.annotations.murs).find((w) => !w.baies?.length).occurrence;
  const DEUX = { ...MAISON, annotations: { ...MAISON.annotations, murs }, racine: { ...MAISON.racine, occurrences: Object.fromEntries(Object.entries(MAISON.racine.occurrences).filter(([k]) => k !== refend)) } };
  const v1 = (await api("get", "/sandbox/planches/maison")).body;
  const ecrite = await api("put", "/sandbox/planches/maison", { nom: "Maison", modele: DEUX, versionBase: v1.version ?? v1.planche?.version ?? 1, operations: [] });
  avant = JSON.stringify((await api("get", "/sandbox/planches/maison")).body);
  const r1 = await tete();
  const change = await api("post", `${V}/commands`, { contractVersion: "studio-commands/1", requestId: `recette-${Date.now()}`, baseRevisionId: r1.id, commands: [
    { toolId: "studio.architecture.modifier", params: { ...porteDe(r1), width: 0.8 } },
    { toolId: "studio.architecture.mur", params: { id: "mur-studio", type: "wall", axis: [{ x: 0, y: -4 }, { x: 4, y: -4 }], thickness: 0.2, height: 3, base: 0, justification: "center" } }] });
  check("7b. la Planche et l’étude ont changé", ecrite.status === 200 && change.status === 200, `${ecrite.status} ${change.status} ${JSON.stringify(change.body?.error ?? ecrite.body?.error ?? "")}`);
  await ouvrir();
  await bouton.waitFor();
  check("7c. « Mettre à jour » sur la ligne « Source », au doigt", ((await bouton.boundingBox())?.height ?? 0) >= 44);
  const ligne = await page.locator("[data-studio-source-planche]").first().evaluate((p) => { const [nom, date] = [...p.children].filter((x) => x.tagName === "SPAN").map((x) => x.getBoundingClientRect()); const b = p.querySelector("button").getBoundingClientRect(); return { dessous: date.top >= nom.bottom - 1, uneLigne: date.height < 24, droite: b.left >= Math.max(nom.right, date.right) }; });
  check("7c bis. nom puis date l’un sous l’autre, bouton à droite", ligne.dessous && ligne.uneLigne && ligne.droite, JSON.stringify(ligne));
  await photo(page, "maj-ligne-390");
  await bouton.click();
  const maj = page.locator("[data-studio-maj-planche]");
  await maj.locator('[data-studio-maj="trancher"]').waitFor();
  const lisible = async () => (await maj.innerText()).replace(/\s+/g, " ");
  check("7d. trois sections pliées", (await maj.locator("details").count()) === 3 && (await maj.locator("details[open]").count()) === 0);
  check("7e. résumés", /1 mur retiré/.test(await lisible()) && /1 mur dessiné dans Studio/.test(await lisible()) && /1 désaccord : Studio est gardé/.test(await lisible()), await lisible());
  await photo(page, "maj-boite-390");
  await maj.locator("summary").evaluateAll((l) => l.forEach((x) => x.click()));
  const appliquer = maj.locator("[data-studio-maj-appliquer]");
  const place = await appliquer.evaluate((e) => { const r = e.getBoundingClientRect(), d = e.closest("[role=dialog]"), vu = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { h: r.height, dans: r.bottom <= innerHeight && r.top >= 0, vu: e.contains(vu), debord: d.scrollWidth - d.clientWidth }; });
  check("7f. 390 px, tout déplié : bouton visible, atteignable, sans débordement", place.h >= 44 && place.dans && place.vu && place.debord <= 0, JSON.stringify(place));
  const derniere = maj.locator('[data-studio-maj-choix="planche"]').last();
  await derniere.scrollIntoViewIfNeeded();
  await maj.evaluate((e) => { const d = e.closest("[role=dialog]"); d.scrollTop = d.scrollHeight; });
  check("7g. le bouton ne masque pas le dernier choix", await derniere.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; }));
  await photo(page, "maj-deplie-390");
  check("7h. valeurs des deux côtés", /Garder Studio : 0,80 m/.test(await lisible()) && /Prendre la Planche : 1,10 m/.test(await lisible()));
  await derniere.check();
  await maj.locator('[data-studio-maj-choix="studio"]').check();
  await page.locator("[data-studio-maj-appliquer]:not([disabled])").waitFor();
  await page.setViewportSize({ width: 1280, height: 900 });
  await photo(page, "maj-deplie-1280");
  await appliquer.click();
  await maj.waitFor({ state: "detached" });
  const r2 = await tete();
  check("7i. mise à jour écrite : refend retiré, mur de Studio et porte de Studio gardés", porteDe(r2).width === 0.8 && r2.document.architecture.some((x) => x.id === "mur-studio") && r2.document.architecture.filter((x) => x.type === "wall").length === r1.document.architecture.filter((x) => x.type === "wall").length);
  await bouton.waitFor({ state: "detached" });
  // La mesure se prend aussi à l'instant du redimensionnement, avant que l'écran ne passe à sa forme de téléphone.
  await page.evaluate(() => {
    window.__debords = [];
    window.__nommerDebord = () => {
      const largeur = document.documentElement.scrollWidth;
      if (largeur <= innerWidth) return null;
      const coupe = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== "visible") return true; return false; };
      const fautifs = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !coupe(e));
      return { ecran: innerWidth, page: largeur, elements: fautifs.slice(0, 4).map((e) => `${e.tagName.toLowerCase()} de ${e.closest("[class]")?.getAttribute("class")} : ${(e.textContent ?? "").trim().slice(0, 40)}`) };
    };
    addEventListener("resize", () => { const d = window.__nommerDebord(); if (d) window.__debords.push(d); });
  });
  for (const width of [360, 1280]) { await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(300); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 5000 }).catch(() => {}); // Canevas redimensionné ; sinon la mesure le dit.
  const avis = await page.locator(".studio-canevas-avis").evaluate((z) => { z.scrollIntoView({ block: "end" }); const l = [...z.querySelectorAll(":scope > :is(.studio-info, .studio-etage-plan)")].map((x) => x.getBoundingClientRect()), r = z.getBoundingClientRect(); return { n: l.length, empiles: l.slice(1).every((x, i) => x.top >= l[i].bottom), entiers: l.every((x) => x.top >= r.top - 1 && x.bottom <= r.bottom + 1 && x.right <= r.right + 1), debord: document.documentElement.scrollWidth - innerWidth, fautifs: window.__nommerDebord() }; });
  check("7i bis. le message et l’étage du plan empilés, en entier", avis.n === 2 && avis.empiles && avis.entiers && avis.debord <= 0, JSON.stringify(avis));
  const debords = await page.evaluate(() => window.__debords);
  check("7i ter. aucun débordement au passage à 360 ou 390 px", debords.length === 0, JSON.stringify(debords));
  await photo(page, "maj-messages-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  const suite = await api("post", "/studio/api/planches/maison/mise-a-jour/apercu", { ...portee, prendre: [] });
  check("7j. plus de bouton, et le désaccord ne revient pas", (await majs()).length === 0 && suite.body.desaccords.length === 0 && suite.body.plancheChangee === false);
  const annule = await api("post", `${V}/fusion/annulation`, { requestId: `annule-${Date.now()}`, revisionId: r2.id });
  check("7k. « Annuler la dernière fusion » rend la version d’avant", annule.status === 200 && JSON.stringify((await tete()).document) === JSON.stringify(change.body.revision.document) && (await majs()).length === 1);
  // Import coupé : seuls les premiers lots sont écrits, comme après la fermeture de l'onglet.
  const coupee = (await api("post", `/projects/${projet.id}/studio/studies`, { name: "Import coupé" })).body, W = `/projects/${projet.id}/studio/studies/${coupee.study.id}/variants/${coupee.variant.id}`;
  const lot = (await api("get", "/studio/api/planches/jardin/import")).body, teteW = async () => (await api("get", W)).body.revision;
  const envoyerW = async (commands) => api("post", `${W}/commands`, { contractVersion: "studio-commands/1", requestId: `coupe-${Date.now()}`, baseRevisionId: (await teteW()).id, commands });
  const partiel = await envoyerW(lot.commandes.slice(0, -1));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/studio/projets/${projet.id}/etudes/${coupee.study.id}/variantes/${coupee.variant.id}?domaine=dessin`);
  const ligneCoupee = page.locator('[data-studio-source-interrompue="jardin"]');
  await ligneCoupee.waitFor();
  await photo(page, "coupe-ligne-390");
  await ligneCoupee.locator("button").click();
  const caseCoupee = maj.locator('[data-studio-maj-verifier="3"]');
  await caseCoupee.waitFor();
  check("7o. import coupé : annoncé, les éléments à vérifier comptés, nommés et décochés", partiel.status === 200 && (await maj.locator("[data-studio-maj-interrompu]").count()) === 1 && !(await caseCoupee.locator("input").isChecked()) && /Étage, Groupe, Entrée/.test(await caseCoupee.innerText()));
  await photo(page, "coupe-boite-390");
  await caseCoupee.click();
  await page.locator("[data-studio-maj-appliquer]:not([disabled])").waitFor();
  await page.waitForFunction(() => document.querySelector("[data-studio-maj-planche]")?.getAttribute("aria-busy") !== "true");
  const placeCoupee = await appliquer.evaluate((e) => { const d = e.closest("[role=dialog]"), r = e.getBoundingClientRect(); return { h: r.height, vu: r.top >= 0 && r.bottom <= innerHeight, debord: d.scrollWidth - d.clientWidth, texte: e.textContent }; });
  await appliquer.click();
  await maj.waitFor({ state: "detached" });
  await page.locator('[data-studio-source-planche="jardin"]').waitFor();
  const finie = (await teteW()).document, ouvrages = (l) => [...l].sort().join();
  const attendus = lot.commandes.filter((c) => /^studio\.(architecture|structure)\./.test(c.toolId)).map((c) => c.params.id);
  check("7p. « Terminer l’import » : tout y est une fois, avec la ligne « Source »", placeCoupee.h >= 44 && placeCoupee.vu && placeCoupee.debord <= 0 && placeCoupee.texte === "Terminer l’import" && ouvrages(finie.architecture.map((x) => x.id)) === ouvrages(attendus) && [finie.subdivisions, finie.scenes, finie.niveaux, finie.sources].map((l) => l?.length ?? 0).join() === "1,1,2,1" && (await ligneCoupee.count()) === 0, JSON.stringify({ ...placeCoupee, architecture: finie.architecture.length, attendue: attendus.length, reste: [finie.subdivisions, finie.scenes, finie.niveaux, finie.sources].map((l) => l?.length ?? 0), ligne: await ligneCoupee.count() }));
  const seconde = await envoyerW([{ toolId: "studio.source.declarer", params: { ...finie.sources[0], id: "seconde" } }]);
  check("7q. seconde ligne « Source » de la même Planche refusée", seconde.status === 400 && (await teteW()).document.sources.length === 1, `${seconde.status}`);
  await page.setViewportSize({ width: 1280, height: 900 });
  await a.context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  await ouvrir();
  await page.keyboard.press("Insert");
  await boite.locator('[data-studio-planche="maison"]').check();
  await maj.locator('[data-studio-maj="trancher"]').waitFor();
  check("7l. Inser sur une Planche déjà copiée : la même boîte, à la place du refus", (await boite.locator('[data-studio-import-planche-message="deja"], [data-studio-import-planche-ajouter]').count()) === 0);
  await maj.locator("summary").evaluateAll((l) => l.forEach((x) => x.click()));
  const majAnglais = await maj.innerText(), resteFr = majAnglais.match(/[^\n]*\b(mur|murs|porte|largeur|retiré|dessiné|Garder|Prendre|désaccord|dans|une|les|copie)\b[^\n]*/g) ?? [];
  check("7m. mise à jour en anglais", resteFr.length === 0 && majAnglais.includes("Will follow the Planche") && /copied on/.test(await page.locator("[data-studio-source-planche]").innerText()), resteFr.join(" | "));
  await photo(page, "maj-en-1280");

  const b = await compte("Autre", { viewport: { width: 1280, height: 900 } });
  check("5a. un autre compte ne voit ni ne lit la Planche", (await b.api("get", "/studio/api/planches")).body.planches.length === 0 && (await b.api("get", "/studio/api/planches/maison/import")).status === 404);
  check("7n. un autre compte ne met rien à jour", (await b.api("get", `/studio/api/planches/mises-a-jour?${new URLSearchParams(portee)}`)).status === 404 && (await b.api("post", "/studio/api/planches/maison/mise-a-jour/apercu", { ...portee, prendre: [] })).status === 404);
  // Le cas du propriétaire d'une copie : fichier .planche reçu, importé dans la Planche de son propre compte.
  const texteModele = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele: MAISON });
  const fichier = { format: "fadi-planche/1", nom: "Maison reçue", exporteLe: new Date().toISOString(), empreinte: createHash("sha256").update(texteModele).digest("hex"), modele: texteModele };
  await b.page.goto(`${BASE}/sandbox`);
  await b.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await b.page.waitForFunction(() => !!window.fadiPlanche);
  await b.page.locator("[data-planche-vue]").focus();
  await b.page.keyboard.press("Alt+F1");
  const [choix] = await Promise.all([b.page.waitForEvent("filechooser"), b.page.locator("[data-planche-natif-importer]").click()]);
  // Le corps de l'envoi part en Blob (illisible ici) : la Planche est relue sur le serveur après chaque envoi accepté.
  const enregistree = b.page.waitForResponse(async (x) => x.request().method() === "PUT" && x.url().includes("/sandbox/planches/") && x.ok() && (await b.api("get", "/studio/api/planches")).body.planches.some((p) => p.nom === "Maison reçue"), { timeout: 45000 });
  await choix.setFiles({ name: "maison.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  // La Planche s'enregistre seule : on attend l'envoi accepté par le serveur, pas une durée.
  await enregistree;
  const recue = (await b.api("get", "/studio/api/planches")).body.planches.find((x) => x.nom === "Maison reçue");
  check("5c. un fichier .planche importé apparaît seul dans la liste de Studio", !!recue && (await b.api("get", `/studio/api/planches/${recue.id}/import`)).body?.statut === "pret");
  // 9. Locaux (IP-4b) : trois pièces, un vide, une hauteur saisie, deux inconnues.
  const planL = page.locator("[data-studio-local-plan]"), ficheL = page.locator("[data-studio-fiche-local]"), texteDe = async (l) => (await l.innerText()).replace(/\s+/g, " ");
  const langue = (l) => a.context.addInitScript((x) => localStorage.setItem("fadi.langue", x), l);
  const v0 = (await api("put", "/sandbox/planches/locaux", { nom: "Logement", modele: LOCAUX, versionBase: 0, operations: [] })).body;
  await langue("fr");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  await boite.locator('[data-studio-planche="locaux"]').check();
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  check("9a. locaux repris, hauteurs inconnues dites", /3 locaux/.test(await boite.locator('[data-studio-bilan="repris"]').innerText()) && /2 hauteurs de locaux non évaluées/.test(await boite.locator('[data-studio-bilan="absent"]').innerText()));
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  await page.waitForURL(/\/variantes\//);
  const L = new URL(page.url()).pathname, etageL = page.locator("[data-studio-etage-plan]");
  await etageL.waitFor();
  await etageL.selectOption({ label: "Rez" });
  await planL.filter({ hasText: "02 Bureau" }).waitFor();
  check("9b. le plan ne montre que les locaux de son niveau, avec leur surface", (await planL.count()) === 2 && /01 Séjour\s*23,00 m²/.test((await planL.filter({ hasText: "Séjour" }).textContent()).replace(/\u00a0|\u202f/g, " ")), (await planL.allTextContents()).join(" | "));
  await photo(page, "locaux-plan-390");
  // Les deux vues : un étage écrit ses noms ; tous les étages à la fois n'en écrivent aucun, et le disent.
  const nomsL = planL.locator("text"), avisL = page.locator("[data-studio-noms-caches]");
  check("9b bis. un étage : chaque local a son nom, aucun avis", (await nomsL.count()) === 2 && (await avisL.count()) === 0);
  await etageL.selectOption("");
  await avisL.waitFor();
  check("9b ter. « Tous les étages » : trois contours, aucun nom l’un sur l’autre, et une phrase le dit", (await planL.count()) === 3 && (await nomsL.count()) === 0 && /Choisissez un étage pour lire les noms des locaux/.test(await avisL.innerText()));
  await photo(page, "locaux-tous-etages-390");
  await etageL.selectOption({ label: "Rez" });
  await planL.filter({ hasText: "02 Bureau" }).waitFor();
  await planL.filter({ hasText: "Séjour" }).locator("text").click();
  await ficheL.waitFor();
  const ficheSejour = await texteDe(ficheL);
  check("9c. fiche du local : ce que la Planche déclare, surface identique, vide déduit", /Usage Habitation/.test(ficheSejour) && /Surface 23,00 m² 1 vide déduit/.test(ficheSejour) && /identique/.test(ficheSejour) && /2,50 m saisie dans la Planche/.test(ficheSejour), ficheSejour);
  check("9c bis. aucun formulaire d'extrusion pour un local de la Planche", !/Extrusion en mètres|Extruder la sélection/i.test(await page.locator(".studio-properties").innerText()));
  await page.goto(`${BASE}${L}?domaine=documentation`);
  const section = page.locator("[data-studio-locaux]");
  await section.waitFor();
  const resumeL = await texteDe(section.locator("summary").first());
  check("9d. section « Locaux » pliée, résumée en une fois", !(await section.evaluate((e) => e.open)) && /3 locaux, 47,00 m², comptés à part · 2 hauteurs non évaluées/.test(resumeL), resumeL);
  await section.locator("summary").first().click();
  for (const x of await section.locator("[data-studio-locaux-niveau] > summary").all()) await x.click();
  check("9e. un total par niveau, chaque local avec sa hauteur ou « non évaluée »", (await section.locator("[data-studio-locaux-niveau]").count()) === 2 && (await section.locator("[data-studio-local]").count()) === 3 && ((await section.innerText()).match(/hauteur non évaluée/g) ?? []).length === 2);
  check("9f. aucun débordement à 390 px", (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
  await section.scrollIntoViewIfNeeded();
  await photo(page, "locaux-quantites-390");
  const nomBureau = section.locator("[data-studio-local]", { hasText: "02 Bureau" }).locator("button");
  check("9g. nom du local au doigt : 44 px", ((await nomBureau.boundingBox())?.height ?? 0) >= 44);
  await nomBureau.click();
  await ficheL.waitFor();
  check("9h. un local choisi dans les quantités se montre dans le plan de son niveau", /Nom dans la Planche Bureau/.test(await texteDe(ficheL)) && (await etageL.locator("option:checked").textContent()) === "Rez" && (await planL.locator("xpath=self::*[@aria-pressed='true']").count()) === 1);
  const choisi = page.locator("[data-studio-local-plan][aria-pressed='true'] text");
  await page.waitForFunction(() => scrollY === (window.dernierY ?? -1) || ((window.dernierY = scrollY), false), null, { polling: 150 });
  const boiteChoisi = await choisi.boundingBox();
  check("9h bis. au téléphone, le plan revient à l’écran avec ce local", !!boiteChoisi && boiteChoisi.y > 0 && boiteChoisi.y + boiteChoisi.height < 780, JSON.stringify(boiteChoisi));
  // La Planche renomme un local et lui donne une hauteur : la mise à jour les dit, sans toucher au contour.
  const bureau = Object.values(LOCAUX.annotations.locaux).find((x) => x.nom === "Bureau");
  await api("put", "/sandbox/planches/locaux", { nom: "Logement", modele: { ...LOCAUX, annotations: { ...LOCAUX.annotations, locaux: { ...LOCAUX.annotations.locaux, [bureau.id]: { ...bureau, nom: "Atelier", hauteur: 2.7 } } } }, versionBase: v0.version ?? v0.planche?.version ?? 1, operations: [] });
  await page.goto(`${BASE}${L}?domaine=dessin`);
  await bouton.click();
  await maj.locator('[data-studio-maj="suivra"]').waitFor();
  check("9i. mise à jour : « 1 local modifié », rien à trancher", /1 local modifié/.test(await lisible()) && (await maj.locator('[data-studio-maj-choix="planche"]').count()) === 0, await lisible());
  await page.locator("[data-studio-maj-appliquer]:not([disabled])").click();
  await maj.waitFor({ state: "detached" });
  await etageL.selectOption({ label: "Rez" });
  await planL.filter({ hasText: "02 Atelier" }).waitFor();
  await langue("en");
  await page.goto(`${BASE}${L}?domaine=documentation`);
  await section.waitFor();
  await section.locator("summary").evaluateAll((l) => l.forEach((x) => x.click()));
  const locauxEn = await section.innerText(), resteL = locauxEn.match(/[^\n]*\b(Locaux|locaux|hauteur|hauteurs|niveau|saisie|mesurée|Usage non|vides|Pièces)\b[^\n]*/g) ?? [];
  check("9j. section « Locaux » en anglais", resteL.length === 0 && /3 rooms/.test(locauxEn) && locauxEn.includes("23.00 m²"), resteL.join(" | "));
  await photo(page, "locaux-en-390");
  await langue("fr");
  // Le même groupe posé deux fois au même endroit : rien n'est corrigé, tout est dit.
  const [pose] = Object.values(MAISON.racine.occurrences).filter((o) => !Object.values(MAISON.annotations ?? {}).some((f) => Object.values(f ?? {}).some((x) => x?.occurrence === o.id)));
  const double = { ...MAISON, racine: { ...MAISON.racine, occurrences: { ...MAISON.racine.occurrences, o990001: { ...pose, id: "o990001" } } }, prochainId: Math.max(MAISON.prochainId, 990002) };
  const pd = await api("put", "/sandbox/planches/double", { nom: "Maison au doublon", modele: double, versionBase: 0, operations: [] });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  await boite.locator('[data-studio-planche="double"]').check();
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  await page.waitForURL(/\/variantes\//);
  await page.goto(`${BASE}${new URL(page.url()).pathname}?domaine=documentation`);
  const deux = page.locator("[data-studio-ouvrages]");
  await deux.waitFor();
  check("8a. superposition dite dans le résumé replié", pd.status === 200 && (await deux.locator("[data-studio-ouvrages-superpositions]").getAttribute("data-studio-ouvrages-superpositions")) === "1");
  await deux.locator("summary").click();
  await deux.locator('[data-studio-superposition="entier"] [data-studio-superposition-montrer]').click();
  const fiche = page.locator("[data-studio-ouvrage]");
  await fiche.waitFor();
  await page.locator("[data-studio-vue3d-decompte]").first().waitFor();
  check("8b. « Montrer » : vue 3D et fiche de l’ouvrage", (await page.locator("[data-studio-vue3d-decompte]").count()) > 0 && (await fiche.locator('[data-studio-ouvrage-superposition="entier"]').count()) === 1, (await fiche.innerText()).replace(/\s+/g, " ").slice(0, 160));
  // Le début de la fiche est dans la partie visible de son panneau, même quand il était défilé.
  const debutVu = () => fiche.evaluate((e) => {
    let p = e.parentElement;
    while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
    const t = e.querySelector("h3").getBoundingClientRect(), r = p && p !== document.documentElement ? p.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    return { vu: t.top >= Math.max(0, r.top) - 1 && t.bottom <= Math.min(innerHeight, r.bottom) + 1, haut: Math.round(t.top), panneau: [Math.round(r.top), Math.round(r.bottom)], defile: p?.scrollTop ?? null, classe: p?.className ?? null };
  });
  const vu1 = await debutVu();
  check("8b bis. la fiche s’ouvre par son début, dans la partie visible à 1280", vu1.vu, JSON.stringify(vu1));
  const premier = await fiche.getAttribute("data-studio-ouvrage");
  await fiche.locator("[data-studio-ouvrage-montrer]").click();
  await page.waitForFunction((id) => document.querySelector("[data-studio-ouvrage]")?.getAttribute("data-studio-ouvrage") !== id, premier);
  const vu2 = await debutVu();
  check("8c. « Montrer l’autre ouvrage » : sa fiche remplace la première, par son début", vu2.vu, JSON.stringify(vu2));
  await photo(page, "ouvrage-fiche-1280");
  // 10. Fichier IFC importé en entier dans la Planche : ses objets arrivent un par un, chacun avec sa classe.
  await api("put", "/sandbox/planches/ifc", { nom: "Immeuble fictif", modele: IFC, versionBase: 0, operations: [] });
  const avantIfc = JSON.stringify((await api("get", "/sandbox/planches/ifc")).body);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  await boite.locator('[data-studio-planche="ifc"]').check();
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  const reprisIfc = await texteDe(boite.locator('[data-studio-bilan="repris"]'));
  check("10a. quatre objets repris, le groupe d’import n’en est pas un", /4 (ouvrages|objets)/.test(reprisIfc), reprisIfc);
  await boite.locator('[data-studio-bilan="converti"]').evaluate((e) => { const d = e.closest("details") ?? e.querySelector("details"); if (d) d.open = true; });
  check("10b. les étages sans niveau sont comptés", /2 étages IFC dont les objets arrivent sans niveau[\s\S]*2 étages nommés dans l’IFC sans niveau/.test(await boite.locator('[data-studio-bilan="converti"]').innerText()), await texteDe(boite.locator('[data-studio-bilan="converti"]')));
  await photo(page, "ifc-boite-390");
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  await page.waitForURL(/\/variantes\//);
  await page.goto(`${BASE}${new URL(page.url()).pathname}?domaine=documentation`);
  const ouvragesIfc = page.locator("[data-studio-ouvrages]");
  await ouvragesIfc.waitFor();
  const classesIfc = await ouvragesIfc.locator("[data-studio-ouvrages-classe]").evaluateAll((l) => l.map((e) => e.getAttribute("data-studio-ouvrages-classe")).sort());
  check("10c. chaque objet garde sa classe", JSON.stringify(classesIfc) === JSON.stringify(["IfcBeam", "IfcRailing", "IfcSlab", "IfcStairFlight"]), JSON.stringify(classesIfc));
  await ouvragesIfc.locator("summary").first().click();
  await ouvragesIfc.scrollIntoViewIfNeeded();
  const enTete = await page.locator("[data-studio-quantites]").first().innerText();
  check("10c bis. les murs, dalles et poteaux sont dits absents, sans contredire les ouvrages mesurés", enTete.includes("Murs, dalles et poteaux de Studio : aucun") && !enTete.includes("Non applicable"), enTete.slice(0, 200));
  await photo(page, "ifc-metre-390");
  check("10d. la Planche est inchangée, son groupe d’import reste groupé", JSON.stringify((await api("get", "/sandbox/planches/ifc")).body) === avantIfc);
  // 11. Vantaux et sens d'ouverture : dessinés dans le plan comme dans la Planche, puis modifiés dans Studio.
  await page.goto(`${BASE}/studio`);
  await page.locator("[data-studio-importer-planche]").click();
  await boite.locator('[data-studio-planche="maison"]').check();
  await boite.locator('[data-studio-bilan="repris"]').waitFor();
  check("11a. le bilan ne compte plus le sens d’ouverture parmi les pertes", !/sens d’ouverture/.test((await boite.locator('[data-studio-bilan="absent"]').allInnerTexts()).join()) && /vantaux et sens d’ouverture/.test(await boite.locator('[data-studio-bilan="repris"]').evaluate((e) => e.textContent)));
  await boite.locator("[data-studio-import-planche-ajouter]").click();
  await page.waitForURL(/\/variantes\//);
  const plan11 = `${BASE}${new URL(page.url()).pathname}?domaine=dessin`, vantaux = page.locator("[data-studio-vantail]");
  await page.goto(plan11);
  await vantaux.first().waitFor();
  check("11b. une porte à un vantail et une fenêtre à deux vantaux : trois arcs dans le plan", (await vantaux.count()) === 3, String(await vantaux.count()));
  await photo(page, "vantaux-plan-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  const porteP = page.locator('[data-studio-type="opening"]').filter({ has: page.locator('[data-studio-vantail="0"]') }).filter({ hasNot: page.locator('[data-studio-vantail="1"]') });
  await porteP.focus();
  await page.keyboard.press("Enter");
  const champ11 = (nom) => page.locator(`form:has([data-studio-modifier-architecture]) [data-studio-champ-architecture="${nom}"]`), trace = () => porteP.locator("[data-studio-vantail]").getAttribute("d");
  await champ11("vantaux").waitFor();
  const lus = await Promise.all(["vantaux", "charniere", "cote-vantaux"].map((n) => champ11(n).inputValue())), traceAvant = await trace();
  check("11c. la fiche de la porte dit ses vantaux, sa charnière et son côté", JSON.stringify(lus) === JSON.stringify(["1", "start", "left"]), JSON.stringify(lus));
  await champ11("cote-vantaux").selectOption("right");
  await champ11("charniere").selectOption("end");
  await champ11("vantaux").scrollIntoViewIfNeeded();
  await photo(page, "vantaux-fiche-1280");
  await page.locator("[data-studio-modifier-architecture]").click();
  await page.waitForFunction((d) => [...document.querySelectorAll("[data-studio-vantail]")].every((x) => x.getAttribute("d") !== d), traceAvant);
  check("11d. le plan suit : la porte s’ouvre de l’autre côté", (await vantaux.count()) === 3 && (await trace()) !== traceAvant, `${traceAvant} → ${await trace()}`);
  const survol = await page.locator("[data-studio-modifier-architecture]").evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
  check("11d ter. « Appliquer » reste lisible sous le pointeur", survol[0] === "rgb(23, 79, 84)" && survol[1] === "rgb(255, 255, 255)", survol.join(" "));
  await photo(page, "vantaux-modifies-1280");
  const largeur = await champ11("edition-largeur").inputValue();
  await champ11("edition-largeur").fill("0.7");
  await page.locator("[data-studio-inverser-charniere]").click();
  await page.waitForFunction(() => document.querySelector('[data-studio-champ-architecture="charniere"]')?.value === "start");
  const rayon = (d) => d.split("A")[1].split(" ")[0];
  check("11d quater. une inversion n’applique que son champ : la largeur tapée attend toujours « Appliquer »", (await champ11("edition-largeur").inputValue()) === "0.7" && rayon(await trace()) === rayon(traceAvant), `${await trace()} / ${traceAvant}`);
  await champ11("edition-largeur").fill(largeur);
  await page.locator("[data-studio-inverser-cote]").click();
  await page.waitForFunction((d) => [...document.querySelectorAll("[data-studio-vantail]")].some((x) => x.getAttribute("d") === d), traceAvant);
  check("11d bis. « Inverser la charnière » puis « Inverser le côté » : la porte revient à son premier sens, la flèche dit l’axe", (await trace()) === traceAvant && (await porteP.locator("[data-studio-sens-axe]").count()) === 1);
  await photo(page, "vantaux-inverses-1280");
  await champ11("vantaux").selectOption("");
  await page.locator("[data-studio-modifier-architecture]").click();
  await page.waitForFunction(() => document.querySelectorAll("[data-studio-vantail]").length === 2);
  check("11e. « Non déclarés » : la porte n’a plus d’arc", (await vantaux.count()) === 2);
  check("6b. la Planche est inchangée", JSON.stringify((await api("get", "/sandbox/planches/maison")).body) === avant);
  // 12. Entrées (lot IP-3) : « Contenus du projet » ouvre l'import dans ce projet, le menu de la Planche laisse choisir le projet.
  const boite12 = page.locator("[data-studio-import-planche]");
  const choisie = () => boite12.locator("input:checked").getAttribute("data-studio-planche");
  const creer12 = async () => { await boite12.locator('[data-studio-bilan="repris"]').waitFor(); await boite12.locator("[data-studio-import-planche-ajouter]").click(); await page.waitForURL(/\/variantes\//); };
  await api("put", "/sandbox/planches/entree", { nom: "Pavillon", modele: MAISON, versionBase: 0, operations: [] });
  check("12a. Planche rattachée au projet", (await api("post", `/projects/${projet.id}/contenus`, { genre: "planche", cible: "entree" })).status < 300);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`${BASE}/projets/${projet.id}`);
    await page.locator("[data-projet-contenus='pret'] > summary").click();
    const lien = page.locator("[data-contenu-studio]");
    await lien.scrollIntoViewIfNeeded();
    check(`12b. « Envoyer vers Studio » à ${width} px, sans débordement`, (await lien.count()) === 1 && (await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)));
    await photo(page, `entree-contenus-${width}`);
  }
  await page.locator("[data-contenu-studio]").click();
  await boite12.locator('[data-studio-bilan="repris"]').waitFor();
  check("12c. la boîte s'ouvre d'elle-même sur cette Planche, en tête de liste", (await choisie()) === "entree" && (await boite12.locator("[data-studio-planche]").first().getAttribute("data-studio-planche")) === "entree");
  await photo(page, "entree-boite-390");
  await creer12();
  await page.goBack();
  await page.locator("[data-projet-contenus='pret']").waitFor();
  check("12d. étude créée ; « Précédent » revient au projet, pas à l'import", new URL(page.url()).pathname === `/projets/${projet.id}`);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`${BASE}/sandbox?planche=maison`);
    await page.waitForFunction(() => !location.search.includes("planche=") && /Maison/.test(document.querySelector("[data-planche-bandeau-nom], [data-sandbox-fil-planche]")?.textContent ?? "") || /Maison/.test(document.querySelector("[data-sandbox-fil-planche]")?.textContent ?? ""));
    await page.locator("[data-planche-menu-ouvrir]").click();
    const entree = page.locator('[data-planche-menu-item="studio"]');
    await entree.scrollIntoViewIfNeeded();
    await photo(page, `entree-planche-${width}`);
    if (width === 390) {
      await page.route("**/sandbox/planches/maison", (r) => (r.request().method() === "PUT" ? r.abort() : r.continue()));
      await page.locator('[data-planche-menu-item="renommer"]').click();
      await page.locator("[data-planche-volet-nom]").fill("Maison bis");
      await page.locator("[data-planche-volet-valider]").click();
      await entree.waitFor({ state: "detached" });
      await page.locator("[data-planche-menu-ouvrir]").click();
      await entree.click();
      await page.locator("[data-planche-studio-refus]").waitFor();
      check("12e. dernier dessin pas sur le compte : dit sous l'entrée, Studio ne s'ouvre pas", new URL(page.url()).pathname === "/sandbox");
      await photo(page, "entree-planche-refus-390");
      await page.unroute("**/sandbox/planches/maison");
    }
    await entree.click();
    await page.waitForURL(/\/studio\?importer=maison$/);
    const bandeau = page.locator('[data-studio-planche-a-importer="maison"]');
    await bandeau.getByText("Maison").waitFor();
    check(`12f. l'accueil nomme la Planche et n'a qu'une action (${width} px)`, (await page.locator("[data-studio-importer-planche]").count()) === 1 && (await page.locator("[data-studio-ouvrir-etude]").count()) === 0
      && (await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)));
    await photo(page, `entree-accueil-${width}`);
  }
  await page.locator(`[data-studio-choix-projet-id="${projet.id}"]`).click();
  await page.locator("[data-studio-importer-planche]").click();
  await boite12.waitFor();
  check("12g. la Planche demandée est choisie", (await choisie()) === "maison");
  await creer12();
  await page.goto(`${BASE}/studio?importer=inconnue`);
  await page.locator("[data-studio-planche-a-importer]").getByText("Cette Planche n’est pas sur votre compte.").waitFor();
  await page.locator("[data-studio-importer-planche]").click();
  await boite12.locator('[data-studio-import-planche-message="absente"]').waitFor();
  check("12h. Planche absente du compte : dite, aucune autre n'est prise à sa place", (await boite12.locator("input:checked").count()) === 0 && (await boite12.locator("[data-studio-import-planche-ajouter]").isDisabled()));
  // 13. La même Planche, déjà copiée (lot IP-3b).
  const copies = () => api("get", `/studio/api/planches/entree/copies?projectId=${projet.id}`).then((r) => r.body.copies);
  const [premiere] = await copies();
  check("13a. copie trouvée par la base, à jour", (await copies()).length === 1 && premiere.etat === "a-jour" && !!premiere.copieLe, JSON.stringify(premiere));
  const Q = { projectId: projet.id, studyId: premiere.etude.id, variantId: premiere.variante.id }, X = `/projects/${projet.id}/studio/studies/${Q.studyId}/variants/${Q.variantId}`;
  // La boîte s'ouvrirait après la réponse du serveur : on laisse passer deux images une fois le réseau calme.
  const boiteOuverte = async () => { await page.waitForLoadState("networkidle"); await page.waitForTimeout(200); return (await boite12.count()) > 0; };
  const depuisProjet = async () => { await page.goto(`${BASE}/projets/${projet.id}`); await page.locator("[data-projet-contenus='pret'] > summary").click(); await page.locator("[data-contenu-studio]").click(); await page.locator("[data-studio-copies]").waitFor(); };
  await depuisProjet();
  check("13b. la copie à jour est dite, avec « Ouvrir » ; l'import ne s'ouvre pas de lui-même", (await page.locator('[data-studio-copie-etat="a-jour"] [data-studio-copie-ouvrir]').innerText()) === "Ouvrir" && !(await boiteOuverte()));
  await api("put", "/sandbox/planches/entree", { nom: "Pavillon", modele: DEUX, versionBase: 1, operations: [] });
  for (let i = 1; i <= 6; i++) await api("post", `/projects/${projet.id}/studio/studies/${Q.studyId}/variants`, { name: `Essai ${i}`, fromVariantId: Q.variantId });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await depuisProjet();
    await page.locator('[data-studio-copies="7"]').waitFor(); // La liste gardée sur l'appareil laisse la place à la réponse du serveur.
    check(`13c. cinq copies, puis « Voir les autres » (${width} px)`, (await page.locator("[data-studio-copie]").count()) === 5 && !(await boiteOuverte()) && /Voir les autres \(2\)/.test(await page.locator("[data-studio-copies-autres]").innerText())
      && ((await page.locator("[data-studio-copie-ouvrir]").first().boundingBox())?.height ?? 0) >= 44 && (await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)));
    await photo(page, `copies-${width}`);
  }
  await page.locator("[data-studio-copies-autres]").click();
  check("13d. toutes les copies", (await page.locator("[data-studio-copie]").count()) === 7);
  await page.locator(`[data-studio-copie="${Q.variantId}"] [data-studio-copie-ouvrir]`).click();
  await maj.locator('[data-studio-maj="suivra"]').waitFor();
  check("13e. la comparaison s'ouvre dans la variante ; l'adresse perd sa demande", new URL(page.url()).pathname.endsWith(Q.variantId) && !page.url().includes("maj=") && (await maj.locator("details[open]").count()) === 0);
  await maj.locator("[data-studio-maj-cible]").scrollIntoViewIfNeeded();
  await photo(page, "maj-cible-390");
  await maj.locator("[data-studio-maj-cible-nouvelle]").check();
  const nomme = maj.locator("[data-studio-maj-nom]");
  check("13f. nom proposé, modifiable ; le bouton dit ce qu'il fait", /, Planche du /.test(await nomme.inputValue()) && (await appliquer.innerText()) === "Créer la variante");
  await maj.evaluate((e) => { const d = e.closest("[role=dialog]"); d.scrollTop = d.scrollHeight; });
  await photo(page, "maj-nouvelle-390");
  // Un autre geste change la variante pendant que l'écart est montré.
  const lireX = async () => (await api("get", X)).body.revision, x0 = await lireX();
  await api("post", `${X}/commands`, { contractVersion: "studio-commands/1", requestId: `x-${Date.now()}`, baseRevisionId: x0.id, commands: [{ toolId: "studio.architecture.mur", params: { id: "mur-x", type: "wall", axis: [{ x: 0, y: -4 }, { x: 4, y: -4 }], thickness: 0.2, height: 3, base: 0, justification: "center" } }] });
  const x1 = await lireX();
  await appliquer.click();
  await maj.locator("[data-studio-maj-refus]").waitFor();
  await maj.locator('[data-studio-maj="reste"]').waitFor();
  check("13g. variante changée entre-temps : rien n'est écrit, l'écart est refait", (await copies()).length === 7 && (await lireX()).id === x1.id && /rien n’a été écrit/.test(await maj.locator("[data-studio-maj-refus]").innerText()));
  await photo(page, "maj-refaite-390");
  await nomme.fill("Porte élargie");
  // Réponse perdue après l'écriture : rien ne se change avant le nouvel essai, qui retrouve la même variante.
  await page.route("**/planches/entree/mise-a-jour", async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
  await page.locator("[data-studio-maj-appliquer]:not([disabled])").click();
  await maj.locator("[data-studio-maj-refus]").filter({ hasText: "non confirmée" }).waitFor();
  check("13g bis. réponse perdue : nom et choix gardés tels quels jusqu'au nouvel essai", (await nomme.isDisabled()) && (await nomme.inputValue()) === "Porte élargie" && (await maj.locator("[data-studio-maj-cible-variante]").isDisabled()) && (await copies()).length === 8);
  await page.locator("[data-studio-maj-appliquer]:not([disabled])").click();
  await page.waitForURL((u) => /variantes/.test(u.pathname) && !u.pathname.endsWith(Q.variantId));
  await page.locator('[data-studio-source-planche="entree"]').waitFor();
  const neuve = (await api("get", `/projects/${projet.id}/studio/studies/${Q.studyId}/variants/${new URL(page.url()).pathname.split("/").pop()}`)).body;
  check("13h bis. une seule variante créée", (await copies()).length === 8);
  check("13h. la nouvelle variante s'ouvre, à jour, avec le mur de Studio ; l'origine ne change pas", neuve.variant.name === "Porte élargie" && neuve.revision.document.sources[0].planche.version === 2
    && neuve.revision.document.architecture.some((x) => x.id === "mur-x") && (await lireX()).id === x1.id && (await copies()).find((c) => c.variante.id === neuve.variant.id)?.etat === "a-jour");
  await page.setViewportSize({ width: 1280, height: 900 });
  await photo(page, "maj-nouvelle-ouverte-1280");
  await page.goto(`${BASE}/studio/projets/${projet.id}/etudes/${Q.studyId}/variantes/${neuve.variant.id}?maj=entree`);
  await page.getByText("Aucune mise à jour à faire depuis cette Planche.").waitFor();
  check("13i. lien vers une variante déjà à jour : dit, sans boîte", (await maj.count()) === 0);
  // Copie indépendante : créée, montrée comme telle, sans mise à jour ; une variante née d'elle non plus.
  const independante = await api("post", `/projects/${projet.id}/studio/studies/${Q.studyId}/variants`, { name: "Indépendante", fromVariantId: Q.variantId, mode: "copie" });
  const nee = await api("post", `/projects/${projet.id}/studio/studies/${Q.studyId}/variants`, { name: "Née de l’indépendante", fromVariantId: independante.body.variant?.id });
  const etats = Object.fromEntries((await copies()).map((c) => [c.variante.nom, c.etat]));
  const sansMaj = (await api("get", `/studio/api/planches/mises-a-jour?${new URLSearchParams({ ...Q, variantId: independante.body.variant?.id })}`)).body.planches;
  check("13l. copie indépendante d'une variante venue de la Planche", independante.status === 201 && nee.status === 201 && etats["Indépendante"] === "independante" && etats["Née de l’indépendante"] === "independante"
    && etats["Porte élargie"] === "a-jour" && etats["Essai 1"] === "ancienne" && sansMaj?.length === 0, JSON.stringify([independante.status, etats, sansMaj]));
  await page.setViewportSize({ width: 390, height: 860 });
  await depuisProjet();
  const ligneInd = page.locator(`[data-studio-copie="${independante.body.variant?.id}"]`);
  await ligneInd.waitFor();
  check("13m. la liste le dit, avec « Ouvrir » seulement", /Copie indépendante, ne suit plus la Planche/.test(await ligneInd.innerText()) && (await ligneInd.locator("[data-studio-copie-ouvrir]").innerText()) === "Ouvrir");
  await photo(page, "copies-independante-390");
  // 14. Angles des murs : une copie faite quand Fadi coupait droit les bouts des murs, puis sa mise à jour.
  await api("put", "/sandbox/planches/angles", { nom: "Angles", modele: ANGLES, versionBase: 0, operations: [] });
  const importAngles = (await api("get", "/studio/api/planches/angles/import")).body, muraux = (l) => l.filter((x) => x.toolId === "studio.architecture.mur");
  check("14a. cinq murs repris avec leurs bouts en biais, rien de converti", JSON.stringify(importAngles.bilan.repris.find((x) => x.code === "murs")) === '{"code":"murs","nombre":5}' && importAngles.bilan.converti.length === 0
    && muraux(importAngles.commandes).every((x) => x.params.bouts?.debut && x.params.bouts?.fin), JSON.stringify(importAngles.bilan.converti));
  const copieAncienne = async (nom) => {
    const e = (await api("post", `/projects/${projet.id}/studio/studies`, { name: nom })).body, U = `/projects/${projet.id}/studio/studies/${e.study.id}/variants/${e.variant.id}`;
    const droits = importAngles.commandes.map((x) => { const { bouts: _coupes, ...params } = x.params; return { ...x, params }; });
    const source = { ...neuve.revision.document.sources[0], id: "source-angles", nomFichier: "Angles", planche: { id: "angles", version: 1, enregistreeLe: importAngles.planche.enregistreeLe, convertisseur: "planche-studio/1" } };
    const r = await api("post", `${U}/commands`, { contractVersion: "studio-commands/1", requestId: `angles-${Date.now()}`, baseRevisionId: (await api("get", U)).body.revision.id, commands: [...droits, { toolId: "studio.source.declarer", params: source }] });
    if (r.status >= 300) throw new Error(`copie ancienne ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
    return { U, page: `${BASE}/studio/projets/${projet.id}/etudes/${e.study.id}/variantes/${e.variant.id}` };
  };
  const montrerAngles = async (adresseVue, nom) => {
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 860 });
      await page.goto(`${adresseVue}?domaine=dessin`);
      await page.locator('[data-studio-type="wall"]').first().waitFor();
      await photo(page, `angles-plan-${nom}-${width}`);
      await page.goto(`${adresseVue}?domaine=visualisation`);
      await page.locator("[data-studio-vue3d-decompte]", { hasText: "mur" }).waitFor();
      await page.waitForTimeout(800);
      await photo(page, `angles-3d-${nom}-${width}`);
    }
  };
  const ancienne = await copieAncienne("Angles, copie ancienne");
  await montrerAngles(ancienne.page, "avant");
  // La Planche n'a pas été enregistrée depuis : la copie le dit, et rien ne s'écrit sans le geste.
  const avantMaj = (await api("get", ancienne.U)).body.revision.id;
  check("14f. liste du projet : angles à mieux dessiner", (await api("get", `/studio/api/planches/angles/copies?projectId=${projet.id}`)).body.copies.some((c) => c.etat === "a-ameliorer" && c.etude.nom === "Angles, copie ancienne"));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`${ancienne.page}?domaine=dessin`);
    await page.locator('[data-studio-source-planche="angles"] [data-studio-source-maj]').waitFor();
    await photo(page, `angles-source-${width}`);
    await page.locator('[data-studio-source-planche="angles"] [data-studio-source-maj]').click();
    await maj.locator('[data-studio-maj="angles"]').waitFor();
    check(`14g. Planche inchangée : le texte ne parle pas d'une version plus récente (${width} px)`, /La Planche n’a pas changé depuis cette copie/.test(await maj.innerText()) && !/plus récente|du dessin/.test(await maj.innerText()));
    const angles = maj.locator('[data-studio-maj="angles"]');
    await angles.waitFor();
    check(`14b. la mise à jour présente les angles à part, repliés, volumes inchangés (${width} px)`, (await angles.getAttribute("open")) === null && /5 murs, volumes inchangés/.test((await angles.innerText()).replace(/\s+/g, " "))
      && (await maj.locator('[data-studio-maj="suivra"]').count()) === 0 && (await maj.locator("[data-studio-maj-rien]").count()) === 0);
    await angles.locator("summary").click();
    const volumes = [...(await angles.innerText()).matchAll(/([\d,]+) m³/g)].map((x) => x[1]);
    check(`14c. les deux volumes sont écrits et égaux (${width} px)`, volumes.length === 2 && volumes[0] === volumes[1], volumes.join(" / "));
    await photo(page, `angles-maj-${width}`);
  }
  check("14h. rien n'est écrit avant l'accord", (await api("get", ancienne.U)).body.revision.id === avantMaj);
  await appliquer.click();
  await page.locator("[data-studio-maj-planche]").waitFor({ state: "detached" });
  await page.locator("[data-studio-source-maj]").waitFor({ state: "detached" });
  const jointes = (await api("get", ancienne.U)).body.revision.document;
  check("14d. après la mise à jour, les murs sont ceux d'un import neuf", muraux(importAngles.commandes).every((x) => JSON.stringify(jointes.architecture.find((w) => w.id === x.params.id)?.bouts) === JSON.stringify(x.params.bouts)));
  await montrerAngles(ancienne.page, "apres");
  // Une baie posée dans Studio contre un angle : la mise à jour passe, et l'écran nomme le mur qui garde son bout.
  const avecBaie = async (nom) => {
    const c = await copieAncienne(nom), { revision } = (await api("get", c.U)).body, mur = revision.document.architecture.find((w) => w.type === "wall");
    const r = await api("post", `${c.U}/commands`, { contractVersion: "studio-commands/1", requestId: `baie-${Date.now()}`, baseRevisionId: revision.id, commands: [{ toolId: "studio.architecture.ouverture", params: { id: "contre-angle", type: "opening", hostId: mur.id, position: 0, width: 0.8, height: 2, sill: 0, kind: "baie" } }] });
    if (r.status >= 300) throw new Error(`baie contre l'angle ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
    return { ...c, mur: mur.id };
  };
  const contre = await avecBaie("Angles, baie contre l’angle");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`${contre.page}?maj=angles`);
    const gardes = maj.locator('[data-studio-maj="bouts-gardes"]');
    await gardes.waitFor();
    const plie = (await gardes.getAttribute("open")) === null;
    await gardes.locator("summary").click();
    check(`14i. baie contre l'angle : un mur garde son bout, section repliée, les quatre autres sont coupés (${width} px)`, plie && /1 mur, la coupe de la Planche n’y tient pas/.test((await gardes.innerText()).replace(/\s+/g, " ")) && /[45] murs/.test(await maj.locator('[data-studio-maj="angles"]').innerText()), (await gardes.innerText()).replace(/\s+/g, " "));
    await photo(page, `angles-gardes-${width}`);
  }
  await appliquer.click();
  await page.locator("[data-studio-maj-planche]").waitFor({ state: "detached" });
  const tenu = (await api("get", contre.U)).body.revision.document.architecture;
  check("14i bis. la baie reste, son bout reste droit, les autres coupes entrent", tenu.some((x) => x.id === "contre-angle") && tenu.find((x) => x.id === contre.mur).bouts?.debut === undefined && tenu.filter((x) => x.bouts).length >= 4);
  // 15. Dessin posé à ses altitudes réelles : l'import le dit avant le bouton, et reste possible.
  const HAUT = { ...ANGLES, annotations: undefined, racine: { ...ANGLES.racine, occurrences: Object.fromEntries(Object.entries(ANGLES.racine.occurrences).map(([k, o]) => [k, { ...o, transformation: o.transformation.map((v, i) => (i === 11 ? 412.5 : v)) }])) } };
  await api("put", "/sandbox/planches/haut", { nom: "Dessin en altitude", modele: HAUT, versionBase: 0, operations: [] });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(`${BASE}/studio`);
    await page.locator("[data-studio-importer-planche]").click();
    await boite.locator('[data-studio-planche="angles"]').check();
    await boite.locator('[data-studio-bilan="repris"]').waitFor();
    const calme = !/loin de son/.test(await boite.innerText());
    await boite.locator('[data-studio-planche="haut"]').check();
    const avis = boite.getByText("Dessin loin de son ±0,00.");
    await avis.waitFor();
    check(`15. altitude dite, import possible ; rien pour un dessin au sol (${width} px)`, calme && /à 412,50 m/.test(await boite.innerText()) && await boite.locator("[data-studio-import-planche-ajouter]").isEnabled());
    await avis.scrollIntoViewIfNeeded();
    await photo(page, `altitude-${width}`);
  }
  // L'anglais, au téléphone : la liste, puis le choix de la variante.
  await page.setViewportSize({ width: 390, height: 860 });
  await page.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  await depuisProjet();
  const listeAnglaise = await page.locator("[data-studio-copies]").innerText();
  await photo(page, "copies-en-390");
  await page.locator('[data-studio-copie-etat="ancienne"] [data-studio-copie-ouvrir]').first().click();
  await maj.locator("[data-studio-maj-cible-nouvelle]").check();
  await photo(page, "maj-nouvelle-en-390");
  await maj.locator("summary").evaluateAll((l) => l.forEach((x) => x.click()));
  check("13k bis. pas d'espace avant les deux-points en anglais", /Pavillon: copied on/.test(await maj.innerText()) && !/ : /.test(await maj.innerText()), (await maj.innerText()).match(/[^\n]* : [^\n]*/g)?.join(" | "));
  const francais = `${listeAnglaise}\n${await maj.innerText()}`.match(/[^\n]*\b(copie|depuis|projet|jour|autres|variante|nouvelle|dessin|Enregistrer|une|les)\b[^\n]*/g) ?? [];
  check("13k. liste et choix en anglais", /Already in this project/.test(listeAnglaise) && francais.every((l) => /^(Étude|Variante initiale|Essai)/.test(l.trim())), francais.join(" | "));
  await page.goto(`${(await copieAncienne("Angles, anglais")).page}?maj=angles`);
  await maj.locator('[data-studio-maj="angles"] > summary').click();
  const anglesEn = await maj.locator('[data-studio-maj="angles"]').innerText();
  check("14e. les angles en anglais", /Wall corners drawn better/.test(anglesEn) && /5 walls, volumes unchanged/.test(anglesEn.replace(/\s+/g, " ")) && /today: [\d.]+ m³/.test(anglesEn), anglesEn.replace(/\s+/g, " "));
  await photo(page, "angles-maj-en-390");
  await page.goto(`${(await avecBaie("Angles, baie, anglais")).page}?maj=angles`);
  const gardesEn = maj.locator('[data-studio-maj="bouts-gardes"]');
  await gardesEn.locator("summary").click();
  check("14i ter. en anglais", /Corners kept as in Studio/.test(await gardesEn.innerText()) && /1 wall, the cut from the Planche does not fit there/.test((await gardesEn.innerText()).replace(/\s+/g, " ")), (await gardesEn.innerText()).replace(/\s+/g, " "));
  await photo(page, "angles-gardes-en-390");
  const coupes = (await api("get", `/studio/api/planches/jardin/copies?projectId=${projet.id}`)).body.copies;
  check("13j. un autre compte ne lit pas les copies", (await b.api("get", `/studio/api/planches/entree/copies?projectId=${projet.id}`)).status === 404, `${coupes.length} copie(s) de la Planche au jardin`);
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("recette menée à son terme", false, String(e?.stack ?? e));
} finally {
  await browser.close();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette réussie");
process.exit(echecs ? 1 : 0);
