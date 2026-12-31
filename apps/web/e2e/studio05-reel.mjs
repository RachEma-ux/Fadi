#!/usr/bin/env node
/**
 * Studio 05 de bout en bout sur la vraie API (ASP-L16-6) : aucune réponse simulée. Catalogue du globe, Cadrer, Données,
 * Analyser (parcelle retenue, emprise mesurée, mesure enregistrée), Comparer, Présenter, Livrer (rattachement, publication,
 * proposition au Parcours), puis relecture de l'étude après rechargement.
 *
 * Données : fictives, au large dans l'Atlantique. La parcelle est un rectangle de 0,002° percé d'un trou ; la couche en
 * couvre l'ouest, trou compris. Un trou ignoré donnerait 65 % au lieu de 62,77 % : la mesure affichée prouve qu'il est retiré.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/studio05-reel node apps/web/e2e/studio05-reel.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { listeFamilles, ouvrirAuPassage, ouvrirSection, SECTIONS_ETAPES } from "./lib-sections-pliees.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-reel";
mkdirSync(OUT, { recursive: true });

const rectangle = (o, s, e, n) => [[o, s], [e, s], [e, n], [o, n], [o, s]];
const PARCELLE = { type: "Polygon", coordinates: [rectangle(-28, 30, -27.998, 30.002), rectangle(-27.9993, 30.0008, -27.9987, 30.0012).reverse()] };
const COUCHE = { type: "Polygon", coordinates: [rectangle(-28, 30, -27.9987, 30.002)] };

/** Aire d'un rectangle de méridiens et de parallèles sur l'ellipsoïde WGS 84 (m²), calculée à part du serveur. */
function aire(o, s, e, n) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), k = Math.sqrt(e2), rad = Math.PI / 180;
  const q = (lat) => { const x = Math.sin(lat * rad); return x / (1 - e2 * x * x) + Math.log((1 + k * x) / (1 - k * x)) / (2 * k); };
  return (a * a * (1 - e2) / 2) * (e - o) * rad * (q(n) - q(s));
}
const TROU_M2 = aire(-27.9993, 30.0008, -27.9987, 30.0012);
const PARCELLE_M2 = aire(-28, 30, -27.998, 30.002) - TROU_M2;
const EMPRISE_M2 = aire(-28, 30, -27.9987, 30.002) - TROU_M2;
/** Premier nombre d'un texte français : « 37 802,65 m² » → 37802.65. */
const nombre = (texte) => Number(texte.replace(/[\s\u00a0\u202f’']/g, "").replace(",", ".").match(/-?\d+(?:\.\d+)?/)[0]);
const proche = (lu, attendu, ecart, nom) => assert.ok(Math.abs(lu - attendu) <= ecart, `${nom} : ${lu} lu, ${attendu} attendu`);

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await navigateur.newPage({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  await ouvrirAuPassage(page, SECTIONS_ETAPES);
  const anomalies = [];
  page.on("pageerror", (e) => anomalies.push("page : " + e.message));
  await inscrireDansLaPage(page, `studio05-${Date.now().toString(36)}@example.test`, randomBytes(18).toString("hex"), BASE);
  await page.waitForURL(/\/(accueil|projets)/);
  page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

  const api = async (methode, chemin, data, statut = 200) => {
    const r = await page.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE }, data });
    assert.equal(r.status(), statut, `${methode} ${chemin} : ${(await r.text()).slice(0, 300)}`);
    return r.json();
  };

  // --- Données fictives du compte : site, zone percée, couche polygonale personnelle, projet.
  await api("POST", "/sites/api/sites", { fiche: { nom: "Site fictif en mer" } }, 201);
  const zone = await api("POST", "/geodata/api/zones", { nature: "zone", nom: "Parcelle fictive percée", geometrie: PARCELLE }, 201);
  assert.equal(zone.geometrie.coordinates.length, 2, "le serveur garde le trou");
  const depot = await api("POST", "/geodata/api/imports", {
    requestId: randomUUID(), nomFichier: "couche-fictive.geojson",
    contenu: JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { nom: "Emprise fictive" }, geometry: COUCHE }] }),
  }, 201);
  await api("POST", `/geodata/api/imports/${depot.id}/confirmer`, { titre: "Couche fictive en mer" }, 201);
  const projet = await api("POST", "/projects", { code: "S05-REEL", name: "Projet fictif" }, 201);

  const module = page.locator(".analyse-sites");
  const aller = (onglet) => module.locator(`nav a[href*="onglet=${onglet}"]`).click();
  const capture = (nom) => page.screenshot({ path: `${OUT}/${nom}.png`, fullPage: true });
  const valeurDe = (racine, nom) => racine.locator("dt").filter({ hasText: new RegExp("^" + nom + "$") }).locator("xpath=following-sibling::dd[1]").first();

  // --- Globe : l'écran dit ce que le serveur a, un catalogue ou le motif de son absence.
  await page.goto(BASE + "/studio/analyse-sites");
  await module.getByRole("heading", { name: "Sources du catalogue", exact: true }).waitFor();
  const { catalogue } = await api("GET", "/studio05/api/catalogues/actif");
  if (catalogue) await module.getByText(`${catalogue.pays.length} pays, ${catalogue.notices.length} source${catalogue.notices.length > 1 ? "s" : ""}`, { exact: true }).waitFor();
  else await module.getByText("Aucun catalogue du globe disponible.", { exact: true }).waitFor();
  await capture("1-globe");

  // --- Cadrer.
  await aller("cadrer");
  await module.getByLabel("Nom de l’étude", { exact: true }).fill("Étude fictive en mer");
  await module.getByLabel("Question", { exact: true }).fill("Quelle part de la parcelle la couche couvre-t-elle ?");
  await module.getByLabel("Territoire", { exact: true }).fill("Large fictif");
  await module.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();

  // --- Données : la version de la couche est retenue avec son empreinte.
  await aller("donnees");
  await module.getByLabel("Rechercher une source", { exact: true }).fill("Couche fictive en mer");
  const versions = module.getByLabel("Choisir une version GeoData", { exact: true });
  const version = versions.locator("option").filter({ hasText: "Couche fictive en mer" });
  await version.waitFor({ state: "attached" });
  await versions.selectOption(await version.getAttribute("value"));
  await module.getByRole("button", { name: "Retenir la référence", exact: true }).click();
  await module.getByRole("button", { name: "Vérifier la version", exact: true }).waitFor();

  // --- Analyser › Parcelles et repères : le site, puis la parcelle percée comme zone d'étude.
  const famille = async (nom) => {
    await aller("analyser");
    await (await listeFamilles(module)).getByRole("button", { name: nom }).click();
  };
  await famille(/Parcelles et repères/);
  const site = module.getByRole("article", { name: "Parcelle juridique", exact: true });
  await site.getByLabel("Site", { exact: true }).selectOption({ label: "Site fictif en mer / 1" });
  await site.getByRole("button", { name: "Retenir la référence", exact: true }).click();
  const perimetre = module.getByRole("article", { name: "Zone d’étude", exact: true });
  await perimetre.getByRole("combobox").selectOption({ label: "Parcelle fictive percée / 1" });
  proche(nombre(await valeurDe(perimetre, "Surface ellipsoïdale \\(m²\\)").innerText()), PARCELLE_M2, 1, "surface de la parcelle sans son trou");
  await perimetre.getByRole("button", { name: "Retenir la référence", exact: true }).click();
  await capture("2-parcelle");

  // --- Première révision enregistrée.
  const enregistrer = async (revision) => {
    await aller("cadrer");
    const etudes = module.locator("details").filter({ has: page.locator("summary", { hasText: /^Études/ }) });
    if (!(await etudes.evaluate((d) => d.open))) await etudes.locator("> summary").click();
    await etudes.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await etudes.getByText(new RegExp(`Étude fictive en mer / Révision ${revision}$`)).waitFor();
    return etudes;
  };
  await enregistrer(1);

  // --- Analyser › Ratios spatiaux : emprise calculée par PostGIS, puis conservée avec la révision.
  await famille(/Ratios spatiaux/);
  const ratios = module.getByRole("heading", { name: "Emprise d’une couche dans le périmètre", exact: true }).locator("xpath=ancestor::article[1]");
  await ratios.getByLabel("Périmètre de mesure", { exact: true }).selectOption({ label: "Zone d’étude" });
  await ratios.getByLabel("Source retenue", { exact: true }).selectOption({ index: 1 });
  const couches = ratios.getByLabel("Couche polygonale qualifiée", { exact: true });
  await couches.locator("option").nth(1).waitFor({ state: "attached" });
  await couches.selectOption({ index: 1 });
  await ratios.getByRole("button", { name: "Calculer l’emprise", exact: true }).click();
  await ratios.getByText("62,77 %", { exact: true }).waitFor();
  proche(nombre(await valeurDe(ratios, "Surface du périmètre mesuré").innerText()), PARCELLE_M2, 5, "surface mesurée");
  proche(nombre(await valeurDe(ratios, "Emprise après union").innerText()), EMPRISE_M2, 5, "emprise mesurée");
  await ratios.getByRole("button", { name: "Enregistrer la mesure", exact: true }).click();
  await ratios.getByText("Mesure enregistrée", { exact: true }).waitFor();
  await ratios.getByRole("button", { name: "Ajouter au récit", exact: true }).click();
  await ratios.getByText("Cette mesure figure dans le récit.", { exact: true }).waitFor();
  await capture("3-mesure");

  // --- Comparer : sans variante, aucun classement n'est avancé.
  await aller("comparer");
  await module.getByText("Aucune variante définie.", { exact: true }).waitFor();
  await module.getByText("Classement non évalué", { exact: true }).waitFor();

  // --- Présenter : la carte du récit relit la mesure enregistrée.
  await aller("presenter");
  await module.getByRole("tab", { name: "Récit", exact: true }).click();
  const recit = module.getByRole("tabpanel", { name: "Récit", exact: true });
  await recit.locator("[data-recit-mesure]").getByText("62,77 %", { exact: true }).waitFor();
  await capture("4-recit");
  await enregistrer(2);

  // --- Livrer : rattacher, puis publier la révision 2 avec sa zone, dite par son nom et sa surface.
  await aller("livrer");
  const section = async (nom) => {
    const s = module.locator(`details[data-livrer-section="${nom}"]`);
    await ouvrirSection(s);
    return s;
  };
  await section("projet");
  await module.locator("[data-livrer-lire-projets]").click();
  await module.getByRole("combobox", { name: /^Projet de rattachement/ }).selectOption(projet.id);
  await module.getByRole("button", { name: "Rattacher au projet", exact: true }).click();
  // Rattachement définitif : il se confirme.
  await page.getByRole("dialog", { name: "Rattacher définitivement l’étude ?", exact: true }).locator("[data-confirm]").click();
  await module.getByText("Rattachée", { exact: true }).first().waitFor();
  await section("conclusion");
  await module.getByLabel(/^Votre conclusion/).fill("Conclusion fictive.");
  await module.getByRole("button", { name: "Publier", exact: true }).click();
  await section("publications");
  await module.getByRole("button", { name: "Voir", exact: true }).click();
  const publication = module.locator(".as-livrer-apercu .as-paper");
  for (const texte of ["Étude fictive en mer", "Conclusion fictive.", "Résultat enregistré"]) await publication.getByText(texte, { exact: true }).waitFor();
  assert.match(await publication.locator("[data-livrer-vue-zone-etude]").innerText(), /Parcelle fictive percée/);
  // La mesure publiée : valeur, unité, méthode, date et limites ; ses identifiants restent pliés.
  const mesure = publication.locator("[data-livrer-mesure]");
  assert.equal(await valeurDe(mesure, "Part du périmètre").innerText(), "62,77 %");
  proche(nombre(await valeurDe(mesure, "Surface du périmètre mesuré").innerText()), PARCELLE_M2, 5, "surface publiée");
  assert.equal(nombre(await valeurDe(mesure, "Surface du périmètre mesuré").innerText()) % 1, 0, "surfaces du dossier au mètre carré, comme la zone");
  assert.match(await valeurDe(mesure, "Surface du périmètre mesuré").innerText(), / m²$/);
  assert.equal(await valeurDe(mesure, "Méthode").innerText(), "Emprise d’une couche dans le périmètre, version 1");
  assert.match(await valeurDe(mesure, "Mesure enregistrée le").innerText(), /^\d\d\.\d\d\.\d\d(\d\d)?,? \d\d:\d\d$/);
  assert.equal(await valeurDe(mesure, "Périmètre mesuré").innerText(), "Zone d’étude");
  // Ni la période ni la couverture de la couche fictive ne sont déclarées : le dossier le dit.
  assert.equal(await valeurDe(mesure, "Période de la couche").innerText(), "Non évaluée");
  await publication.getByText("Hors périmètre, trous et contacts de bord", { exact: true }).waitFor();
  await publication.getByText("Couverture de la couche inconnue : une surface non classée n’est pas forcément libre", { exact: true }).waitFor();
  const references = publication.locator("[data-livrer-references-mesures]");
  assert.equal(await references.evaluate((d) => d.open), false, "références techniques pliées");
  assert.match(await references.locator("ul").textContent(), /gdver_/);
  // Au téléphone, une valeur courte tient sur une ligne.
  await page.setViewportSize({ width: 390, height: 844 });
  const lignes = await mesure.locator("dd").first().evaluate((d) => d.clientHeight / parseFloat(getComputedStyle(d).lineHeight));
  assert.ok(lignes < 1.5, `valeur publiée coupée à 390 px : ${lignes} lignes`);
  await capture("5-publication-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  const visible = await publication.innerText();
  assert.doesNotMatch(visible, /gdver_|[0-9a-f]{64}|EPSG/, "aucun identifiant ni empreinte hors des références techniques");
  const [fichier] = await Promise.all([page.waitForEvent("download"), module.getByRole("button", { name: "Exporter en HTML", exact: true }).click()]);
  let html = "";
  for await (const morceau of await fichier.createReadStream()) html += morceau.toString();
  for (const attendu of ["Étude fictive en mer", "62,77 %", "Hors périmètre, trous et contacts de bord"]) assert.ok(html.includes(attendu), attendu);
  // Ni la forme ni la position de la parcelle ne sortent : aucune de ses coordonnées dans le fichier.
  assert.doesNotMatch(html, /-2[78]\.99|-28\b|30\.00/);
  await section("destinataires");
  await module.getByRole("button", { name: "Proposer au Parcours", exact: true }).click();
  // Après la relecture, la section où le geste a été fait reste ouverte et dit l'état de la remise (FB-020).
  await module.getByText("Proposée, en attente de l’administrateur", { exact: true }).waitFor();
  assert.equal(await module.locator('details[data-livrer-section="destinataires"]').evaluate((d) => d.open), true, "la section Destinataires reste ouverte");
  await capture("5-livrer");

  // --- Rechargement : l'étude rouverte garde sa révision, son récit et sa publication.
  await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
  await module.locator("summary").filter({ hasText: /^Études/ }).click();
  const choisir = module.getByLabel("Choisir une étude", { exact: true });
  await choisir.locator("option").filter({ hasText: "Étude fictive en mer" }).waitFor({ state: "attached" });
  await choisir.selectOption({ label: "Étude fictive en mer" });
  await module.getByRole("button", { name: "Ouvrir", exact: true }).first().click();
  await module.getByText(/Étude fictive en mer \/ Révision 2$/).waitFor();
  const entete = module.locator("[data-etat-etude]");
  await entete.getByText("Révision 2 enregistrée", { exact: true }).waitFor();
  assert.equal(await entete.innerText(), "Révision 2 enregistrée");
  await module.getByLabel("Nom de l’étude", { exact: true }).fill("Étude fictive renommée");
  await entete.getByText("modifications non enregistrées", { exact: true }).waitFor();
  await aller("livrer");
  await section("publications");
  await module.getByText("À jour", { exact: true }).waitFor();
  await section("destinataires");
  await module.getByText("Proposée, en attente de l’administrateur", { exact: true }).waitFor();

  // --- La couche sort des sources, la carte reste au récit : la révision 3 ne publie pas ses valeurs et le refus la nomme.
  await aller("donnees");
  await module.locator("li, article, tr").filter({ hasText: "Couche fictive en mer" }).getByRole("button", { name: "Retirer", exact: true }).first().click();
  await aller("cadrer");
  const reprises = module.locator("details").filter({ has: page.locator("summary", { hasText: /^Études/ }) });
  await ouvrirSection(reprises);
  await reprises.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await entete.getByText("Révision 3 enregistrée", { exact: true }).waitFor();
  await aller("livrer");
  await section("conclusion");
  const reponse = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/publications"));
  await module.getByRole("button", { name: "Publier", exact: true }).click();
  assert.equal((await reponse).status(), 422);
  await module.getByRole("alert").getByText("Couche fictive en mer", { exact: false }).waitFor();
  await module.getByText(/La couche n’est plus dans les sources de l’étude\./).waitFor();
  await capture("6-refus");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("6-refus-390");
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.match(anomalies.pop() ?? "", /^422 POST .*\/publications$/);

  assert.deepEqual(anomalies, [], "aucune erreur de page ni réponse en échec");
  console.log(`Studio 05 sur le vrai serveur : parcelle percée de ${Math.round(PARCELLE_M2)} m², emprise 62,77 %, publication de la révision 2 proposée au Parcours. Catalogue du globe : ${catalogue ? `${catalogue.notices.length} sources` : "aucun"}.`);
} finally {
  await navigateur.close();
}
