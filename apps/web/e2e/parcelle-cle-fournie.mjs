#!/usr/bin/env node
/**
 * Recette T11 : clé MapTiler fournie par la plateforme, de l'administration jusqu'à l'outil Parcelle, sur l'API et la
 * base réelles (rôle applicatif). Un projet sans parcelle s'ouvre vide, sans rien écrire. MapTiler est joué par des réponses de recette dans le navigateur : aucune vraie clé.
 *
 * BASE_URL=http://localhost:3001 DATABASE_URL=… API_LOG=<journal de l'API> node apps/web/e2e/parcelle-cle-fournie.mjs
 * OUT=<dossier> : captures à 1280 et 390 px, sections pliées puis dépliées.
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import pg from "pg";
import { chromium } from "playwright";
import { attendreDansLaPage } from "./lib-attente.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase } from "./lib-partage-sql.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const MOT_DE_PASSE = randomBytes(18).toString("base64url");
const JETON = "jeton-de-recette-t11-0001";
const FICHES = "/admin/fournisseurs-carte";
const ATTRIBUTION = '<a href="https://www.maptiler.com/copyright/" target="_blank">&copy; MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank">&copy; OpenStreetMap contributors</a>';
const TUILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaGj4DwAEhAKAgZ3rWQAAAABJRU5ErkJggg==", "base64");

const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }));
const marque = Date.now();

const compte = async (nom, options = {}) => {
  const contexte = await browser.newContext({ locale: "fr-CH", serviceWorkers: "block", ...options });
  const email = `${nom}-${marque}@example.com`;
  const inscrit = await inscrireAvecContexte(contexte.request, BASE, { email, password: MOT_DE_PASSE, displayName: nom });
  assert.equal(inscrit.status, 201, `Inscription de ${nom} : ${inscrit.status}`);
  const appel = async (method, chemin, data) => {
    const r = await contexte.request.fetch(BASE + chemin, { method, data, headers: { origin: BASE } });
    return { status: r.status(), entetes: r.headers(), texte: await r.text(), get json() { return JSON.parse(this.texte); } };
  };
  return { contexte, email, id: inscrit.body.id, appel };
};
const cle = usage => `/geodata/api/cle-maptiler${usage ? `?usage=${usage}` : ""}`;
const fiche = (surcharge = {}) => ({
  id: "maptiler", nom: "MapTiler", type: "maptiler", mode: "cle-derivee", actif: true, zoomMax: null, conditions: {},
  attribution: "© MapTiler © OpenStreetMap contributors",
  styles: [{ id: "satellite", libelle: "Satellite", modele: "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={cle}" }],
  ...surcharge,
});

try {
  // ——— 1. Serveur et base : qui reçoit le jeton, et ce qui est refusé.
  await sql.query("DELETE FROM fournisseurs_carte WHERE id = 'maptiler'");
  const admin = await compte("t11-admin");
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [admin.id]);
  // L'enrôlement du second facteur a sa propre recette (comptes-admin.mjs).
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = $1", [admin.id]);
  const usager = await compte("t11-usager", { viewport: { width: 1280, height: 900 }, deviceScaleFactor: OUT ? 2 : 1 });

  assert.equal((await usager.appel("GET", FICHES)).status, 404, "L'administration ne se montre pas à un compte ordinaire.");
  assert.equal((await usager.appel("GET", cle("parcelle"))).status, 403, "Compte sans espace GeoData : refusé.");
  assert.equal((await usager.appel("GET", "/geodata/api/espace?usage=fond")).status, 200);
  assert.equal((await usager.appel("GET", cle())).status, 400, "Usage non déclaré : refusé.");
  assert.equal((await usager.appel("GET", cle("parcelle"))).status, 404, "Aucune clé posée.");

  for (const refusee of [
    fiche({ mode: "relais", conditions: { relaisAutorise: true, reference: "Essai" } }),
    fiche({ styles: [{ id: "satellite", libelle: "Satellite", modele: "https://exemple.test/{z}/{x}/{y}.jpg?key={cle}" }] }),
    fiche({ styles: [{ id: "satellite", libelle: "Satellite", modele: `https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key=${JETON}` }] }),
  ]) assert.equal((await admin.appel("POST", FICHES, refusee)).status, 400);
  assert.equal((await admin.appel("POST", FICHES, fiche())).status, 201);
  assert.equal((await admin.appel("POST", FICHES, fiche())).status, 409);
  const secret = `${FICHES}/maptiler/secrets/jeton-navigateur`;
  assert.equal((await admin.appel("PUT", secret, { valeur: JETON })).status, 400, "Restriction d'origine non confirmée : refusé.");
  assert.equal((await admin.appel("PUT", secret, { valeur: JETON, origineRestreinte: true })).status, 204);
  const liste = await admin.appel("GET", FICHES);
  assert.equal(liste.status, 200);
  assert.ok(!liste.texte.includes(JETON), "La fiche ne rend jamais la valeur.");

  const { rows: [scelle] } = await sql.query("SELECT scelle, origine_confirmee FROM fournisseurs_carte_secrets WHERE fournisseur_id = 'maptiler'");
  assert.ok(scelle.scelle.startsWith("v2.") && !scelle.scelle.includes(JETON) && scelle.origine_confirmee);
  const refusSql = async (contrainte, texte, valeurs) =>
    assert.rejects(sql.query(texte, valeurs), e => e.code === "23514" && e.constraint === contrainte, contrainte);
  await refusSql("fournisseurs_carte_secrets_origine_ck", "UPDATE fournisseurs_carte_secrets SET origine_confirmee = false");
  await refusSql("fournisseurs_carte_secrets_scelle_ck", "UPDATE fournisseurs_carte_secrets SET scelle = 'en clair'");
  await refusSql("fournisseurs_carte_maptiler_ck", "UPDATE fournisseurs_carte SET mode = 'relais', conditions = '{\"relaisAutorise\":true,\"reference\":\"x\"}'");
  const relais = conditions => ["INSERT INTO fournisseurs_carte (id, nom, type, mode, actif, styles, attribution, conditions, revision) VALUES ('essai-relais', 'Essai', 'xyz', 'relais', false, '[{}]', 'Essai', $1, 1)", [conditions]];
  for (const conditions of [{}, { relaisAutorise: "true", reference: "x" }, { relaisAutorise: true }, { relaisAutorise: true, reference: "  " }]) {
    await refusSql("fournisseurs_carte_relais_ck", ...relais(conditions));
  }

  const remise = await usager.appel("GET", cle("parcelle"));
  assert.equal(remise.status, 200);
  assert.deepEqual(remise.json, { cle: JETON });
  assert.equal(remise.entetes["cache-control"], "private, no-store");
  assert.ok(!(await usager.appel("GET", "/geodata/api/espace")).texte.includes(JETON), "Sans usage déclaré, aucun jeton.");
  assert.ok((await usager.appel("GET", "/geodata/api/espace?usage=fond")).texte.includes(JETON));
  const { rows: journal } = await sql.query("SELECT * FROM geodata_journal WHERE action = 'fournisseur_carte.jeton_remis'");
  assert.ok(journal.length >= 4 && !JSON.stringify(journal).includes(JETON), "Remises et refus au journal, sans la valeur.");
  const { rows: audits } = await sql.query("SELECT * FROM audit_log WHERE action LIKE 'admin.fournisseur_carte.%'");
  assert.ok(audits.length >= 2 && !JSON.stringify(audits).includes(JETON), "Audit sans la valeur.");
  console.log("T11 serveur : éligibilité, usage, refus, scellé, contraintes 0121, journal et audit vérifiés.");

  // ——— 2. Outil Parcelle dans l'application.
  const projet = await usager.appel("POST", "/projects", { code: "P.T11", name: "Parcelle de recette" });
  assert.equal(projet.status, 201, projet.texte);
  let retenirGeocodage = false;
  const geocodages = [];
  let signalerRetenue = () => {};
  const clesVues = new Set();
  await usager.contexte.route("https://api.maptiler.com/**", async route => {
    const u = new URL(route.request().url());
    clesVues.add(u.searchParams.get("key"));
    if (u.pathname.startsWith("/geocoding/")) {
      let livree = () => {};
      if (retenirGeocodage) {
        await new Promise(suite => {
          geocodages.push(() => new Promise(fin => { livree = fin; suite(); }));
          signalerRetenue();
        });
      }
      return route.fulfill({ json: { features: [{ id: "address.1", place_name: "Adresse de recette", context: [{ id: "place.1", text: "Commune de recette" }] }] } }).catch(() => {}).finally(() => livree());
    }
    if (u.pathname === "/maps/satellite/style.json") {
      return route.fulfill({ json: { layers: [{ type: "raster", source: "s" }], sources: { s: { type: "raster", tileSize: 256, attribution: ATTRIBUTION, tiles: ["https://api.maptiler.com/tiles/recette/{z}/{x}/{y}.jpg"] } } } });
    }
    if (/^\/tiles\/recette\//.test(u.pathname)) return route.fulfill({ contentType: "image/png", body: TUILE, headers: { "access-control-allow-origin": "*" } });
    return route.fulfill({ status: 404, json: {} });
  });
  const erreurs = [];
  const ecritures = [];
  usager.contexte.on("request", r => { if (r.method() !== "GET" && /\/projects\/[^/]+\/parcels/.test(r.url())) ecritures.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  const ouvrir = async (id = projet.json.id) => {
    const page = await usager.contexte.newPage();
    page.on("pageerror", e => erreurs.push(e.message));
    await page.goto(`${BASE}/projets/${id}?module=projets-sources`);
    await page.waitForFunction(() => document.querySelector(".parcelle-tool iframe")?.contentWindow?.ParcoursParcel?.ready);
    return { page, outil: page.frameLocator('iframe[title="Parcelle — Atelier satellite"]') };
  };
  const { page, outil } = await ouvrir();
  const statut = outil.locator("#satellite-status");
  await statut.filter({ hasText: /^Connectée$/ }).waitFor();
  assert.deepEqual([...clesVues], [JETON], "Le fond satellite emploie la clé de la plateforme.");
  const stockage = () => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  assert.ok(!(await stockage()).includes(JETON), "La clé fournie n'est jamais écrite sur l'appareil.");
  const plis = outil.locator("details[data-panel-fold]");
  assert.ok(await plis.count() > 5);
  assert.equal(await outil.locator("details[data-panel-fold][open]").count(), 0, "Sections pliées par défaut.");
  // Résumé d'une ligne sous chaque titre : jamais vide, jamais coupé à 390 px, y compris dans les sections imbriquées.
  const resumes = () => plis.evaluateAll(sections => sections.map(s => {
    const ligne = s.querySelector(":scope > summary .fold-resume");
    return { id: s.id, texte: ligne?.textContent ?? "", visible: !!ligne?.checkVisibility(), coupe: !!ligne && ligne.scrollWidth > ligne.clientWidth };
  }));
  /** Captures à 1280 et 390 px : l'outil, et sa colonne entière quand `colonne` est demandée (sous la carte à 390 px). */
  const photo = async (nom, colonne = false) => {
    if (!OUT) return;
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: colonne ? 2600 : 900 });
      await page.locator(".parcelle-tool iframe").evaluate((f, h) => { f.style.height = h; }, colonne ? "2200px" : "");
      await (colonne ? outil.locator("#coordinates") : page.locator(".parcelle-tool iframe")).screenshot({ path: `${OUT}/${nom}-${width}.png` });
    }
    await page.locator(".parcelle-tool iframe").evaluate(f => { f.style.height = ""; });
    await page.setViewportSize({ width: 1280, height: 900 });
  };

  // Projet sans parcelle : l'outil s'ouvre vide et l'ouverture n'écrit rien.
  const enregistre = async id => (await sql.query("SELECT p.parcels_initialized AS initialise, p.parcel_transmission AS transmission, (SELECT count(*)::int FROM parcels f WHERE f.project_id = p.id) AS parcelles FROM projects p WHERE p.id = $1", [id])).rows[0];
  const RIEN = { initialise: false, transmission: null, parcelles: 0 };
  /** Force ce que l'outil ferait en quittant la page : tout ce qui attend d'être enregistré l'est maintenant. */
  const vider = p => p.locator(".parcelle-tool iframe").evaluate(f => f.contentWindow.ParcoursParcel.files.flush());
  const resumeDe = id => outil.locator(`#${id} > summary .fold-resume`);
  const vide = async moment => {
    await outil.locator("#map-empty strong").filter({ hasText: /^Aucune parcelle$/ }).waitFor();
    await outil.locator("#depart-exemple").waitFor();
    for (const id of ["export-open", "save-file"]) assert.ok(await outil.locator(`#${id}`).isDisabled(), `${moment} : rien à exporter ni à télécharger.`);
    for (const id of ["open-file-panel", "site-info-panel"]) await resumeDe(id).filter({ hasText: /^Non évalué$/ }).waitFor({ state: "attached" });
    assert.deepEqual([...new Set((await resumes()).filter(r => r.id !== "fold-my-parcels").map(r => r.texte))], ["Non évalué"], `${moment} : résumés.`);
    assert.equal(await resumeDe("fold-my-parcels").textContent(), "Aucune parcelle enregistrée");
    assert.ok(!(await outil.locator("body").innerText()).includes("Parcelle d’exemple"), `${moment} : l'exemple n'apparaît nulle part.`);
    await vider(page);
    assert.deepEqual(ecritures, [], `${moment} : aucune écriture.`);
    assert.deepEqual(await enregistre(projet.json.id), RIEN, `${moment} : rien en base.`);
  };
  assert.deepEqual(ecritures, [], "L'ouverture n'écrit rien.");
  await vide("À l'ouverture");
  await page.locator(".parcelle-status").filter({ hasText: /^Aucune parcelle enregistrée$/ }).waitFor();
  await photo("0-vide");
  await photo("0-vide-colonne", true);
  await outil.locator("#labels").evaluate(e => e.click());
  await vide("Après un réglage d'affichage");
  // Un référentiel choisi avant toute borne reste à l'écran, sans créer de parcelle.
  await outil.locator("#crs").evaluate(e => { e.value = "EPSG:2154"; e.dispatchEvent(new Event("change", { bubbles: true })); });
  await vide("Après un choix de référentiel");
  assert.equal(await outil.locator("#crs").inputValue(), "EPSG:2154");

  // L'exemple s'affiche marqué, hors du projet ; le modifier ne l'enregistre pas ; le fermer rend l'état vide.
  retenirGeocodage = true;
  const localisation = new Promise(fin => { signalerRetenue = fin; });
  await outil.locator("#depart-exemple").click();
  await outil.locator("#exemple-bandeau").waitFor();
  await resumeDe("open-file-panel").filter({ hasText: /^Exemple · Parcelle d’exemple \(fictive\)$/ }).waitFor();
  assert.equal(await resumeDe("fold-my-parcels").textContent(), "Aucune parcelle enregistrée");
  assert.ok(await outil.locator("#export-open").isEnabled(), "Exporter suit la parcelle affichée.");
  await photo("0-exemple");
  // Logo, avis et attribution MapTiler se lisent en entier : aucun ne couvre l'autre, ni ne sort de la carte.
  await outil.locator("#map-notice").filter({ hasText: /^Images MapTiler · position indicative$/ }).waitFor();
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const recouvrements = await outil.locator("#map-frame").evaluate(cadre => {
      const c = cadre.getBoundingClientRect();
      const blocs = ["#maptiler-logo", "#map-notice", ".leaflet-control-attribution", ".leaflet-control-scale", "#map-badge", ".map-tools"]
        .map(nom => ({ nom, r: cadre.querySelector(nom).getBoundingClientRect() }));
      return blocs.flatMap(({ nom, r }, i) => [
        ...(r.width > 0 && r.left >= c.left && r.right <= c.right + 0.5 && r.top >= c.top && r.bottom <= c.bottom + 0.5 ? [] : [`${nom} hors de la carte`]),
        ...blocs.slice(i + 1).filter(({ r: a }) => r.left < a.right - 0.5 && a.left < r.right - 0.5 && r.top < a.bottom - 0.5 && a.top < r.bottom - 0.5).map(a => `${nom} et ${a.nom}`),
      ]);
    });
    assert.deepEqual(recouvrements, [], `Mentions MapTiler à ${width} px.`);
    if (OUT) await outil.locator("#map-frame").screenshot({ path: `${OUT}/0-mentions-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await outil.locator('#points-body [data-field="x"]').first().evaluate(e => { e.value = "300000.10"; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); });
  await vider(page);
  assert.deepEqual(ecritures, [], "Exemple ouvert puis modifié : aucune écriture.");
  assert.deepEqual(await enregistre(projet.json.id), RIEN);
  await localisation;
  // X-268 : l'exemple modifié n'est pas dans le projet ; le fermer le dit d'abord, et « Annuler » le garde.
  const avertissements = [];
  let accepter = false;
  const surDialogue = async d => { avertissements.push(d.message()); await (accepter ? d.accept() : d.dismiss()); };
  page.on("dialog", surDialogue);
  await outil.locator("#exemple-fermer").click();
  assert.deepEqual(avertissements.splice(0), ["L’exemple modifié n’est pas enregistré dans le projet. Continuer et perdre vos modifications ?"]);
  assert.ok(await outil.locator("#exemple-bandeau").isVisible(), "« Annuler » garde l'exemple modifié.");
  assert.equal(await outil.locator('#points-body [data-field="x"]').first().inputValue(), "300000.10");
  accepter = true;
  await outil.locator("#exemple-fermer").click();
  await vide("Exemple fermé");
  assert.equal(avertissements.splice(0).length, 1);
  // La localisation demandée pour l'exemple arrive après sa fermeture : elle n'entre pas dans le projet.
  retenirGeocodage = false;
  await Promise.all(geocodages.splice(0).map(livrer => livrer()));
  await outil.locator("#map").evaluate(() => new Promise(fin => requestAnimationFrame(() => requestAnimationFrame(fin))));
  assert.equal(await outil.locator("#design-commune").inputValue(), "");
  await vide("Localisation tardive de l'exemple");
  // Même exemple, localisation reçue cette fois : sa commune ne passe pas à l'état vide.
  await outil.locator("#depart-exemple").click();
  await resumeDe("site-info-panel").filter({ hasText: /^Commune de recette$/ }).waitFor({ state: "attached" });
  await outil.locator("#exemple-fermer").click();
  await vide("Exemple localisé puis fermé");
  assert.deepEqual(avertissements, [], "Un exemple seulement localisé n'est pas modifié : aucun avertissement.");
  page.off("dialog", surDialogue);

  // Une parcelle déjà enregistrée ne change pas à l'ouverture, qu'elle vienne de l'exemple ou d'un fichier.
  const bornes = [["B.266", 300000, 400000], ["B.267", 300007.29, 400031.5], ["B.268", 300049.02, 400002.37], ["B.265", 300031.86, 399977.79]].map(([id, x, y]) => ({ id, x, y }));
  for (const [code, data, source] of [
    ["P.EX", { name: "Lot 118 · El Mansouria", source: "s01", provenance: { kind: "example" } }, "Source : exemple du dossier S01"],
    ["P.118", { name: "118", source: "google-earth", provenance: { kind: "file", filename: "118_officiel.kmz" } }, "Source : fichier importé « 118_officiel.kmz »"],
  ]) {
    const existant = await usager.appel("POST", "/projects", { code, name: "Parcelle déjà enregistrée" });
    const parcelle = `/projects/${existant.json.id}/parcels/${randomUUID()}`;
    assert.equal((await usager.appel("PUT", parcelle, { data: { ...data, crs: "EPSG:26191", points: bornes }, revision: 0 })).status, 201);
    const avant = (await usager.appel("GET", parcelle)).texte;
    const o = await ouvrir(existant.json.id);
    await o.outil.locator("#map-source").filter({ hasText: source }).waitFor();
    assert.ok(!(await o.outil.locator("#exemple-bandeau").isVisible()) && !(await o.outil.locator("#map-empty").isVisible()));
    // Une parcelle importée ne reçoit aucune voie ni distance réglementaire de sa seule forme.
    if (data.source === "google-earth") for (const id of ["fold-frontage", "fold-regulatory"]) {
      await o.outil.locator(`#${id} > summary .fold-resume`).filter({ hasText: /^Non évalué$/ }).waitFor({ state: "attached" });
    }
    // La commune trouvée à l'ouverture est affichée, sans entrer dans la parcelle.
    await o.outil.locator("#site-info-panel > summary .fold-resume").filter({ hasText: /^Commune de recette$/ }).waitFor({ state: "attached" });
    await vider(o.page);
    await o.page.close();
    assert.deepEqual(ecritures, [], `${code} : ouvrir n'écrit rien.`);
    assert.equal((await usager.appel("GET", parcelle)).texte, avant, `${code} : parcelle inchangée.`);
    if (data.source !== "s01") continue;
    // Voie que l'outil avait ajoutée seul : gardée, « à confirmer » jusqu'au geste de la personne, lisible à 390 px.
    const v = await ouvrir(existant.json.id);
    await v.page.setViewportSize({ width: 390, height: 900 });
    const resumeVoies = v.outil.locator("#fold-frontage > summary .fold-resume");
    await resumeVoies.filter({ hasText: /^1 voie riveraine · à confirmer$/ }).waitFor({ state: "attached" });
    await v.page.evaluate(() => document.querySelector(".parcelle-tool iframe").contentWindow.ParcelPanels.reveal("fold-frontage"));
    const avis = v.outil.locator(".frontage-a-confirmer");
    await avis.scrollIntoViewIfNeeded();
    if (OUT) for (const width of [390, 768, 1440]) {
      await v.page.setViewportSize({ width, height: 900 });
      await avis.scrollIntoViewIfNeeded();
      await v.page.screenshot({ path: `${OUT}/0-voie-a-confirmer-${width}.png` });
    }
    await avis.getByRole("button", { name: /^Confirmer / }).click();
    await avis.waitFor({ state: "detached" });
    await resumeVoies.filter({ hasText: /^1 voie riveraine$/ }).waitFor({ state: "attached" });
    await vider(v.page);
    assert.ok(ecritures.length > 0, "La confirmation s'enregistre.");
    ecritures.length = 0;
    await v.page.close();
    const relue = await ouvrir(existant.json.id);
    await relue.outil.locator("#fold-frontage > summary .fold-resume").filter({ hasText: /^1 voie riveraine$/ }).waitFor({ state: "attached" });
    await relue.page.close();
  }

  // Le geste « Enregistrer dans le projet » fait entrer l'exemple dans le projet, et dans le modèle.
  await outil.locator("#depart-exemple").click();
  await outil.locator("#exemple-enregistrer").click();
  await resumeDe("fold-my-parcels").filter({ hasText: /^1 parcelle enregistrée$/ }).waitFor();
  await outil.locator("#exemple-bandeau").waitFor({ state: "hidden" });
  assert.equal((await enregistre(projet.json.id)).parcelles, 1);
  await outil.locator("#map-source").filter({ hasText: /^Source : exemple fictif$/ }).waitFor();
  console.log("Parcelle : projet sans parcelle ouvert vide, sans écriture ; exemple marqué, enregistré sur un geste ; parcelles existantes inchangées.");
  const plies = await resumes();
  assert.deepEqual(plies.filter(r => !r.texte), [], "Chaque section a son résumé.");
  assert.deepEqual(plies.filter(r => r.visible).map(r => r.id), ["fold-my-parcels", "open-file-panel", "fold-parcel", "fold-construction"]);
  assert.equal(plies.find(r => r.id === "fold-construction").texte, "Non évalué");

  await photo("1-plie");
  await photo("1-plie-colonne", true);
  await page.setViewportSize({ width: 390, height: 900 });
  await outil.locator("#open-file-panel > summary").click();
  await outil.locator("#fold-parcel > summary").click();
  await outil.locator("#fold-construction > summary").click();
  const deplies = await resumes();
  assert.ok(deplies.every(r => r.visible));
  assert.deepEqual(deplies.filter(r => r.coupe), [], "Chaque résumé tient sur une ligne à 390 px.");
  await photo("1b-domaines-deplies", true);
  await plis.evaluateAll(sections => { for (const s of sections) s.open = false; });
  await page.evaluate(() => document.querySelector(".parcelle-tool iframe").contentWindow.ParcelPanels.reveal("site-info-panel"));
  await outil.locator("#site-info-refresh").click();
  await outil.locator("#site-info-status").filter({ hasText: /^Informations MapTiler chargées\.$/ }).waitFor();
  assert.equal(await outil.locator("#site-info-address").inputValue(), "Adresse de recette");
  // La collecte ne déplace ni n'efface le tracé, et la parcelle reste dans la vue quand le cadre change de taille.
  const parcelleVisible = () => outil.locator("#map").evaluate(carte => {
    const c = carte.getBoundingClientRect();
    const traces = [...carte.querySelectorAll(".leaflet-overlay-pane path")].map(p => p.getBoundingClientRect()).filter(r => r.width > 20 && r.height > 20);
    return traces.length > 0 && traces.every(r => r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom);
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await outil.locator("#fit").click();
  assert.ok(await parcelleVisible(), "Parcelle centrée.");
  await outil.locator("#site-info-collect").click();
  await outil.locator("#site-info-status").filter({ hasText: /^Collecte terminée/ }).waitFor();
  assert.ok(await parcelleVisible(), "Après la collecte, la parcelle reste dans la vue.");
  for (const height of ["2200px", ""]) {
    await page.locator(".parcelle-tool iframe").evaluate((f, h) => { f.style.height = h; }, height);
    // La carte réagit au cadre, puis à la fenêtre : on attend que son tracé garde la même place vingt images de suite.
    await outil.locator("#map").evaluate(carte => new Promise(fin => {
      let place = "", images = 0;
      const suivre = () => {
        const { width, height } = carte.getBoundingClientRect();
        const { left, top } = carte.querySelector(".leaflet-overlay-pane path").getBoundingClientRect();
        const actuelle = [width, height, left, top].join(" ");
        images = actuelle === place ? images + 1 : 0;
        place = actuelle;
        if (images < 20) requestAnimationFrame(suivre); else fin();
      };
      suivre();
    }));
    assert.ok(await parcelleVisible(), `Cadre redimensionné (${height || "taille d'origine"}) : la parcelle reste dans la vue.`);
  }
  await photo("2-informations-du-site");
  await photo("2-informations-du-site-colonne", true);
  // La commune reçue change la parcelle : l'application la transmet au modèle (l'étape 01 en dépend, partie 5).
  await attendreDansLaPage(page, async id => (await (await fetch(`/projects/${id}/parcels`)).json()).transmission, projet.json.id);

  // ——— 3. Un autre onglet annonce un changement de compte pendant une lecture : la requête est coupée, l'écran est
  //      démonté, l'onglet relit la session et rouvre l'outil ; la réponse tardive n'est appliquée nulle part.
  await outil.locator("#site-info-address").evaluate(e => { e.value = ""; });
  await page.evaluate(() => { document.querySelector(".parcelle-tool iframe").dataset.avant = "oui"; });
  retenirGeocodage = true;
  const retenue = new Promise(fin => { signalerRetenue = fin; });
  await outil.locator("#site-info-refresh").click();
  await retenue;
  const coupee = page.waitForEvent("requestfailed", r => new URL(r.url()).pathname.startsWith("/geocoding/"));
  const autre = await usager.contexte.newPage();
  await autre.goto(`${BASE}/health`);
  await autre.evaluate(() => localStorage.setItem("fadi.lastUser", JSON.stringify({ id: "autre-compte" })));
  await coupee;
  await page.waitForFunction(() => {
    const f = document.querySelector(".parcelle-tool iframe");
    return f && !f.dataset.avant && f.contentWindow?.ParcoursParcel?.ready;
  });
  // La réponse est livrée à la route, puis la page a eu le temps de la traiter : rien n'en est appliqué.
  await geocodages.shift()();
  await outil.locator("#site-info-address").evaluate(() => new Promise(fin => requestAnimationFrame(() => requestAnimationFrame(fin))));
  assert.equal(await outil.locator("#site-info-address").inputValue(), "", "La réponse demandée avant la bascule n'est pas appliquée.");
  geocodages.splice(0).forEach(suite => suite());
  await photo("3-compte-relu");
  await page.close();
  await autre.close();

  // ——— 4. Clé retirée : la clé personnelle mémorisée sert de repli, sans être réécrite ni effacée.
  retenirGeocodage = false;
  assert.equal((await admin.appel("DELETE", secret)).status, 204);
  assert.equal((await usager.appel("GET", cle("parcelle"))).status, 404);
  clesVues.clear();
  await usager.contexte.addInitScript(() => { try { localStorage.setItem("parcelle-maptiler-key-v1", "cle-personnelle-recette"); } catch { /* origine opaque */ } });
  const repli = await ouvrir();
  await repli.outil.locator("#satellite-status").filter({ hasText: /^Connectée$/ }).waitFor();
  assert.deepEqual([...clesVues], ["cle-personnelle-recette"]);
  assert.equal(await repli.page.evaluate(() => localStorage.getItem("parcelle-maptiler-key-v1")), "cle-personnelle-recette");
  await repli.page.close();
  assert.equal((await admin.appel("DELETE", `${FICHES}/maptiler`)).status, 204);
  assert.equal((await sql.query("SELECT 1 FROM fournisseurs_carte_secrets")).rowCount, 0, "Les secrets partent avec la fiche.");

  // ——— 5. Deux onglets : le compte A garde un onglet ouvert, l'autre onglet passe au compte B, qui a lui aussi accès au
  //      projet. Aucune collecte de l'onglet resté ouvert ne part avec la clé de A, ni ne s'enregistre sous B.
  const CLE_A = "cle-de-session-du-compte-a";
  const CLE_SESSION = "fadi.maptiler.session-key";
  const autreCompte = await compte("t11-autre");
  await partagerEnBase(sql, projet.json.id, autreCompte.id, "editeur");
  // Contexte neuf : la clé personnelle de la partie 4 n'y est pas.
  const deux = await browser.newContext({ locale: "fr-CH", serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  const requetes = [];
  const enregistrements = [];
  await deux.route("https://api.maptiler.com/**", route => {
    const u = new URL(route.request().url());
    requetes.push(`${u.pathname.split("/")[1]} ${u.searchParams.get("key")}`);
    if (!u.pathname.startsWith("/elevation/")) return route.fulfill({ json: { features: [{ id: "address.1", place_name: "Adresse de recette" }] } });
    const points = decodeURIComponent(u.pathname.slice("/elevation/".length, -".json".length)).split(";");
    return route.fulfill({ json: points.map(p => [...p.split(",").map(Number), 40]) });
  });
  deux.on("request", r => { if (r.method() !== "GET" && /elevation/.test(new URL(r.url()).pathname) && r.url().startsWith(BASE)) enregistrements.push(r.url()); });
  const connecter = async c => {
    const r = await deux.request.post(`${BASE}/auth/login`, { data: { email: c.email, password: MOT_DE_PASSE }, headers: { origin: BASE } });
    assert.equal(r.status(), 200);
  };
  const etape1 = `${BASE}/projets/${projet.json.id}?module=parcours&etape=1`;
  const ongletA = await deux.newPage();
  ongletA.on("pageerror", e => erreurs.push(e.message));
  const outilA = ongletA.frameLocator(".parcelle-tool iframe");
  const harmonie = outilA.locator("#fadi-harmonie-slot");
  const bouton = nom => harmonie.locator(".h7-maptiler").getByRole("button", { name: nom });
  const attendreEtape1 = async () => {
    await ongletA.waitForFunction(() => {
      const f = document.querySelector(".parcelle-tool iframe");
      return f?.contentWindow?.ParcoursParcel?.ready && f.contentDocument.querySelector("#fadi-harmonie-slot .h7-maptiler");
    });
    await harmonie.locator(".h7-panel").evaluate(d => { for (const e of [d, ...d.querySelectorAll("details")]) e.open = true; });
  };
  const ouvrirAvecCleA = async () => {
    await connecter(usager);
    await ongletA.goto(etape1);
    await attendreEtape1();
    await bouton("Connexion MapTiler").click();
    await harmonie.locator("#h7-map-key").fill(CLE_A);
    await bouton("Utiliser cette clé").click();
    assert.equal(await ongletA.evaluate(k => sessionStorage.getItem(k), CLE_SESSION), CLE_A);
  };
  const echecs = [];
  const controler = (nom, condition) => { if (!condition) echecs.push(nom); };
  /** Marque l'outil affiché : sa disparition prouve que l'écran du compte précédent a été démonté. */
  const marquer = () => ongletA.locator(".parcelle-tool iframe").evaluate(f => { f.dataset.avant = "oui"; });
  /** Clé vidée, ancien écran démonté, outil rouvert sous la session relue. Au délai, les contrôles qui suivent tranchent. */
  const attendreBascule = async nom => {
    const faite = await ongletA.waitForFunction(k => {
      const f = document.querySelector(".parcelle-tool iframe");
      return sessionStorage.getItem(k) === null && f && !f.dataset.avant && f.contentWindow?.ParcoursParcel?.ready;
    }, CLE_SESSION, { timeout: 15_000 }).then(() => true, () => false);
    controler(`${nom} : écran du compte précédent démonté et clé vidée`, faite);
  };
  const envois = [];
  const attendreEnvois = async n => { for (const fin = Date.now() + 10_000; envois.length < n && Date.now() < fin;) await ongletA.waitForTimeout(50); assert.ok(envois.length >= n, "Aucun enregistrement de la parcelle."); };
  const cleRestante = () => ongletA.evaluate(k => sessionStorage.getItem(k), CLE_SESSION);

  // Témoin : sous le compte A, la collecte part bien avec sa clé et s'enregistre.
  await ouvrirAvecCleA();
  await bouton("Collecter centre + sommets").click();
  await harmonie.locator("#h7-map-status").filter({ hasText: /points reçus/ }).waitFor();
  assert.deepEqual(requetes, [`elevation ${CLE_A}`]);
  assert.equal(enregistrements.length, 1);

  // 5 a. L'autre onglet passe au compte B dans l'application : l'onglet resté ouvert vide tout et relit la session.
  requetes.length = 0; enregistrements.length = 0;
  await marquer();
  await connecter(autreCompte);
  const ongletB = await deux.newPage();
  await ongletB.goto(`${BASE}/accueil`);
  await ongletB.waitForFunction(id => JSON.parse(localStorage.getItem("fadi.lastUser") || "null")?.id === id, autreCompte.id);
  await attendreBascule("signal entre onglets");
  await attendreEtape1();
  controler("la clé de session du compte A est vidée", (await cleRestante()) === null);
  await bouton("Collecter centre + sommets").click();
  await harmonie.locator("#h7-map-status").filter({ hasText: /points reçus|connexion requise/ }).waitFor();
  controler(`aucune requête après la bascule (${requetes})`, requetes.length === 0);
  controler("aucun enregistrement après la bascule", enregistrements.length === 0);
  await ongletB.close();

  // 5 b. La session change sans aucun signal entre onglets : l'identité est relue au moment même de la collecte.
  await ouvrirAvecCleA();
  requetes.length = 0; enregistrements.length = 0;
  await marquer();
  await connecter(autreCompte);
  await bouton("Collecter centre + sommets").click();
  await attendreBascule("sans signal");
  controler(`sans signal, aucune requête (${requetes})`, requetes.length === 0);
  controler("sans signal, aucun enregistrement", enregistrements.length === 0);
  controler("sans signal, la clé est vidée à la collecte", (await cleRestante()) === null);

  // 5 c. Même bascule sans signal, depuis l'outil Parcelle connecté avec la clé de A.
  await ouvrirAvecCleA();
  await outilA.locator("#api-key").evaluate((e, k) => { e.value = k; }, CLE_A);
  requetes.length = 0;
  await marquer();
  await connecter(autreCompte);
  await outilA.locator("#site-info-collect").evaluate(b => b.click());
  await attendreBascule("Parcelle, sans signal");
  controler(`Parcelle, sans signal, aucune requête (${requetes})`, requetes.length === 0);
  controler("Parcelle, sans signal, la clé est vidée", (await cleRestante()) === null);

  // 5 d. Une saisie de A enregistrée par l'outil dit son compte ; la même, une fois la session passée à B, est refusée avant
  //      d'être écrite, et l'écran de A se ferme. Un autre refus s'affiche avec la phrase du serveur, pas avec son code.
  deux.on("response", r => { const q = r.request(); if (q.method() === "PUT" && /\/parcels\/[^/]+$/.test(new URL(q.url()).pathname)) envois.push({ statut: r.status(), compte: q.headers()["x-fadi-compte"] ?? null }); });
  const nomEnregistre = async () => (await usager.appel("GET", `/projects/${projet.json.id}/parcels`)).json.files.map(f => f.parcelNumber).join(" | ");
  const nommer = nom => outilA.locator("#design-number").evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, nom);
  await ouvrirAvecCleA();
  // L'application transmet la saisie au modèle dans son propre envoi : il est fini avant la bascule.
  const transmise = ongletA.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/transmit"));
  await nommer("Saisie de A");
  await attendreEnvois(1);
  await transmise;
  controler(`l'enregistrement de A passe et dit son compte (${JSON.stringify(envois)})`, envois[0].statut === 200 && /^[0-9a-f]{64}$/.test(envois[0].compte ?? ""));
  controler("la saisie de A est enregistrée", (await nomEnregistre()).includes("Saisie de A"));
  const refuser = route => route.request().method() === "PUT" ? route.fulfill({ status: 409, json: { error: "page_ancienne", message: "Cette page est ancienne. Rechargez la page pour enregistrer." } }) : route.fallback();
  await deux.route("**/parcels/*", refuser);
  await nommer("Saisie refusée");
  const phrase = await outilA.locator("#file-status").filter({ hasText: "Cette page est ancienne" }).waitFor({ state: "attached", timeout: 5_000 }).then(() => true, () => false);
  controler(`un refus s'affiche avec sa phrase (${await outilA.locator("#file-status").textContent()})`, phrase);
  await deux.unroute("**/parcels/*", refuser);
  for (const [cas, status, body] of [["page du serveur frontal", 502, "<html>502</html>"], ["corps vide", 413, ""]]) {
    const illisible = route => route.request().method() === "PUT" ? route.fulfill({ status, body }) : route.fallback();
    await deux.route("**/parcels/*", illisible);
    await nommer(`Illisible ${status}`);
    const dite = await outilA.locator("#file-status").filter({ hasText: "Vérifiez votre connexion puis réessayez" }).waitFor({ state: "attached", timeout: 5_000 }).then(() => true, () => false);
    controler(`${cas} : une phrase, pas une erreur de lecture (${await outilA.locator("#file-status").textContent()})`, dite);
    await deux.unroute("**/parcels/*", illisible);
  }
  const reprise = ongletA.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/transmit"));
  envois.length = 0;
  await nommer("Suite de A");
  await attendreEnvois(1);
  await reprise;
  await marquer();
  await connecter(autreCompte);
  await nommer("Saisie de A sous B");
  await attendreEnvois(2);
  controler(`la saisie de A est refusée sous la session de B (${JSON.stringify(envois)})`, envois[1].statut === 409);
  controler("rien de A n'est écrit par B", !(await nomEnregistre()).includes("sous B"));
  await attendreBascule("Parcelle, saisie en route");
  await attendreEtape1();
  controler("l'outil rouvert pour B montre ce qui est enregistré", (await outilA.locator("#design-number").inputValue()) === "Suite de A");
  await deux.close();
  assert.deepEqual(echecs, [], "Deux onglets : la clé du compte A ne sert jamais sous la session du compte B.");
  console.log("T11 deux onglets : clé, cache et utilisateur vidés ; collecte refusée tant que l'identité ne correspond pas.");

  assert.deepEqual(erreurs, []);
  console.log("T11 Parcelle : clé fournie, aucun stockage, sections pliées, changement de compte et repli personnel vérifiés.");
} finally {
  await browser.close();
  await sql.end();
}
