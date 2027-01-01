#!/usr/bin/env node
/**
 * T12 · jeux de contexte de bout en bout sur la vraie API (base jetable) : préparer un jeu dans GeoData (« Mettre à
 * disposition »), dépasser le plafond, filtrer par classe, enregistrer ; puis, dans Studio 05 (« 02 Données », rubrique
 * « Contextes GeoData »), importer les couches prêtes, enregistrer l'étude, recharger, rouvrir l'étude et relire les objets.
 *
 * Données : le jeu SYNTHÉTIQUE de test (`apps/api/test-corpus/geodata/synthetique-unites`, six carrés fictifs de 0,2°),
 * publié par la chaîne administrative réelle. Le jeu est centré sur le coin commun de quatre unités (A, B, D, E) : le
 * compte du serveur est de 4 objets ; un plafond de 1 le met en dépassement, le filtre `code = 001` le ramène à 1.
 * Aucune donnée réelle, aucune couche OpenStreetMap (la CI n'a pas de fournisseur).
 *
 * Amorçage (GEODATA_AMORCAGE=1, base jetable de la CI seulement) : rôles et publication par les commandes d'administration.
 * Sans lui (E2E_DEFAUT en préproduction), la recette cherche la couche synthétique publiée ; absente, elle le dit et s'arrête.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… GEODATA_AMORCAGE=1 OUT=atelier-captures/geodata-jeux-contexte node apps/web/e2e/geodata-jeux-contexte.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { ouvrirSection } from "./lib-sections-pliees.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-jeux-contexte";
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });
const TITRE = "Unités synthétiques (test)";
// Coin commun des unités A, B, D et E du jeu synthétique (longitude, latitude).
const COIN = [-8.8, 30.2];
mkdirSync(OUT, { recursive: true });

const navigateur = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  const page = await navigateur.newPage({ viewport: { width: 1280, height: 860 } });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.accept());

  const amorcage = process.env.GEODATA_AMORCAGE === "1";
  const compte = `gd-jeux-${Date.now().toString(36)}@example.test`;
  await inscrireDansLaPage(page, compte, randomBytes(18).toString("hex"), BASE);
  await page.waitForURL(/\/(accueil|projets)/);
  if (amorcage) {
    for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", compte, "--role", role]);
    const sortie = npmApi("geodata:import-reference", ["--fiche", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.fiche.json"),
      "--fichier", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.geojson"), "--preparateur", compte, "--publier-par", compte]);
    assert.match(sortie, /Version (\S+ )?publiée|Version déjà présente/, "Jeu synthétique publié");
  }

  // --- 1. Préparer : GeoData, Données › Mettre à disposition, vue centrée sur le coin des quatre unités.
  await page.goto(`${BASE}/geodata#v=${COIN[0]},${COIN[1]},12,0`);
  await page.locator("[data-gd-donnees]").click();
  await page.locator("[data-gd-onglet='disposition']").click();
  const jeu = page.locator("[data-gd-jeu-contexte]");
  await jeu.waitFor();
  await jeu.locator("[data-gd-jeu-couches] > summary").click();
  const carteCouche = jeu.locator("[data-gd-jeu-couche]").filter({ has: page.locator(".gd-jeu-titre", { hasText: TITRE }) });
  await carteCouche.or(jeu.getByText("Aucune couche ne peut sortir de GeoData", { exact: false })).first().waitFor();
  if (!(await carteCouche.count())) {
    assert.ok(!amorcage, "La couche synthétique publiée doit être proposée");
    assert.deepEqual(erreurs, []);
    console.log("· Couche synthétique absente de ce serveur : préparation non vérifiée ici");
    process.exit(0);
  }
  const nomJeu = `Jeu de recette ${randomBytes(3).toString("hex")}`;
  await jeu.locator("[data-gd-jeu-nom]").fill(nomJeu);
  await carteCouche.getByRole("checkbox").check();
  await carteCouche.locator("summary").click();
  const carteEtat = (e) => jeu.locator(`[data-gd-jeu-couche][data-gd-jeu-etat='${e}']`).filter({ has: page.locator(".gd-jeu-titre", { hasText: TITRE }) });
  await carteEtat("prete").waitFor();
  assert.match(await carteCouche.locator("summary").innerText(), /^4 disponibles · plafond 5\s000 · Prête$/m, "Le serveur compte les quatre unités du coin");
  await page.screenshot({ path: join(OUT, "01-preparer.png") });

  // --- 2. Dépasser : plafond de 1 objet, la couche passe en dépassement, rien n'est retiré en silence.
  await carteCouche.locator("[data-gd-jeu-plafond]").fill("1");
  await carteCouche.locator("[data-gd-jeu-depassement]").waitFor();
  await carteEtat("depassement").waitFor();
  await page.screenshot({ path: join(OUT, "02-depasser.png") });

  // --- 3. Filtrer : geste « filtrer par classe », code = 001, la couche redevient prête avec 1 objet.
  await carteCouche.locator("[data-gd-jeu-geste='filtrer-classe']").click();
  const filtre = carteCouche.locator("[data-gd-jeu-filtre]");
  await filtre.getByRole("combobox").selectOption("code");
  await filtre.getByRole("textbox").fill("001");
  await filtre.getByRole("button", { name: "Appliquer le filtre", exact: true }).click();
  await carteEtat("prete").waitFor();
  assert.match(await carteCouche.locator("summary").innerText(), /^1 disponible · plafond 1 · Prête$/m);
  await page.screenshot({ path: join(OUT, "03-filtrer.png") });

  // --- 4. Enregistrer le jeu : Studio 05 peut l'importer.
  const [creation] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/geodata/api/contexte/jeux"),
    jeu.locator("[data-gd-jeu-enregistrer]").click(),
  ]);
  assert.equal(creation.status(), 201);
  const corpsJeu = await creation.json();
  assert.deepEqual(corpsJeu.couches.map((c) => [c.plafond, c.filtre]), [[1, { propriete: "code", valeurs: ["001"] }]]);
  await jeu.getByText(`Jeu « ${nomJeu} » enregistré : Studio 05 peut l'importer.`, { exact: true }).waitFor();

  // --- 5. Importer dans Studio 05 (« 02 Données », Contextes GeoData).
  await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
  const studio = page.locator(".analyse-sites");
  const onglet = (nom) => studio.getByRole("navigation").getByRole("link", { name: nom }).click();
  await onglet(/Données/);
  const contextes = studio.locator("section.as-contextes-geodata");
  const carteJeu = contextes.getByRole("article", { name: `Jeu de contexte « ${nomJeu} »`, exact: true });
  await ouvrirSection(contextes.locator('details[data-donnees-section="contextes"]'));
  await carteJeu.locator("summary").click();
  await carteJeu.locator("li[data-etat='prete']").waitFor();
  const [importe] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/geodata/api/contexte/jeux/${corpsJeu.id}/import`),
    carteJeu.getByRole("button", { name: "Importer la couche prête", exact: true }).click(),
  ]);
  assert.equal(importe.status(), 200);
  const corpsImport = await importe.json();
  assert.deepEqual(corpsImport.couches[0].objets.map((o) => o.code), ["001"], "Seul l'objet filtré est importé");
  await carteJeu.getByText(/^Import terminé : 1 couche, 1 objet, avec leur provenance\./).waitFor();
  const retenus = contextes.locator("section[aria-labelledby='as-contextes-retenus']");
  await retenus.locator("li.as-contexte-retenu[data-cas='a-jour']").waitFor();
  await page.screenshot({ path: join(OUT, "04-importer.png") });

  // --- 6. Enregistrer l'étude (la référence du jeu, jamais ses objets), recharger, rouvrir, relire les objets.
  await onglet(/Cadrer/);
  const nomEtude = `Étude de recette ${randomBytes(3).toString("hex")}`;
  await studio.getByLabel("Nom de l’étude", { exact: true }).fill(nomEtude);
  await studio.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
  const panneau = studio.locator("summary").filter({ hasText: /^Études/ }).locator("xpath=..");
  if ((await panneau.getAttribute("open")) === null) await panneau.locator("summary").click();
  const [etude] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/studio05/api/studies"),
    panneau.getByRole("button", { name: "Enregistrer", exact: true }).click(),
  ]);
  assert.equal(etude.status(), 201);
  const envoyee = etude.request().postDataJSON();
  const references = envoyee.configuration?.contextesGeoData ?? envoyee.contextesGeoData;
  assert.deepEqual(references?.map((r) => [r.jeuId, r.revision, r.couches.map((c) => c.objets)]), [[corpsJeu.id, 1, [1]]], "L'étude retient la référence du jeu et le nombre d'objets");
  assert.ok(!/coordinates|"geometrie"/.test(JSON.stringify(envoyee)), "L'étude ne garde aucun objet ni géométrie du jeu");
  await panneau.getByRole("status").filter({ hasText: /^Enregistré$/ }).waitFor();

  await page.reload();
  await studio.waitFor();
  const panneauRelu = studio.locator("summary").filter({ hasText: /^Études/ }).locator("xpath=..");
  if ((await panneauRelu.getAttribute("open")) === null) await panneauRelu.locator("summary").click();
  const choix = panneauRelu.getByRole("combobox", { name: "Choisir une étude", exact: true });
  await choix.locator("option", { hasText: nomEtude }).waitFor({ state: "attached" });
  await choix.selectOption({ label: nomEtude });
  await panneauRelu.getByRole("button", { name: "Ouvrir", exact: true }).first().click();
  await panneauRelu.getByRole("status").filter({ hasText: /^Enregistré$/ }).waitFor();
  await onglet(/Données/);
  const retenu = studio.locator("section[aria-labelledby='as-contextes-retenus'] li.as-contexte-retenu[data-cas='a-jour']");
  await ouvrirSection(studio.locator('details[data-donnees-section="contextes"]'));
  await retenu.waitFor();
  assert.match(await retenu.innerText(), new RegExp(nomJeu));
  const [relu] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/geodata/api/contexte/jeux/${corpsJeu.id}/import`),
    retenu.getByRole("button", { name: "Relire les objets", exact: true }).click(),
  ]);
  assert.equal(relu.status(), 200);
  assert.deepEqual((await relu.json()).couches[0].objets.map((o) => o.code), ["001"], "Les objets relus sont ceux du jeu enregistré");
  await retenu.getByRole("list", { name: "Objets relus", exact: true }).waitFor();
  await page.screenshot({ path: join(OUT, "05-relire.png") });

  // --- 7. GEO-479 : jeu borné par une zone du compte. La zone touche trois unités sur les quatre de son rectangle ; dessinée
  // depuis le jeu au téléphone, elle est choisie au retour et la saisie n'est pas perdue. Contour gardé quand la zone change.
  const d = 0.004;
  const enZone = (sommets) => ({ type: "Polygon", coordinates: [[...sommets, sommets[0]].map(([x, y]) => [COIN[0] + x * d, COIN[1] + y * d])] });
  const appel = (methode, chemin, corps) => page.evaluate(async ([m, c, b]) => {
    const r = await fetch(`/geodata/api${c}`, { method: m, credentials: "include", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, ...(b ? { body: JSON.stringify(b) } : {}) });
    return { statut: r.status, corps: await r.json().catch(() => null) };
  }, [methode, chemin, corps]);
  const nomZone = `Zone de recette ${randomBytes(3).toString("hex")}`;
  const zone = await appel("POST", "/zones", { nature: "zone", nom: nomZone, geometrie: enZone([[-1, -1], [-0.5, 0.5], [1, 1], [-1, 1]]) });
  assert.equal(zone.statut, 201);
  const ouvrirDisposition = async () => {
    await page.goto(`${BASE}/geodata#v=${COIN[0]},${COIN[1]},14,0`);
    await page.reload();
    await page.locator("[data-gd-donnees]").click();
    await page.locator("[data-gd-onglet='disposition']").click();
    await jeu.waitFor();
    for (const section of ["bornage", "couches"]) await jeu.locator(`[data-gd-jeu-${section}] > summary`).click();
  };
  await ouvrirDisposition();
  const nomJeuZone = `Jeu par zone ${randomBytes(3).toString("hex")}`;
  await jeu.locator("[data-gd-jeu-nom]").fill(nomJeuZone);
  await carteCouche.getByRole("checkbox").check();
  await jeu.locator("[data-gd-jeu-origine]").selectOption("zone");
  assert.equal(await jeu.locator("[data-gd-jeu-enregistrer]").isDisabled(), true, "Sans zone choisie, rien ne s'enregistre");
  await jeu.locator("[data-gd-jeu-zone]").selectOption({ label: nomZone });
  await jeu.locator("[data-gd-jeu-zone-mesure]").waitFor();
  await carteEtat("prete").waitFor();
  assert.match(await carteCouche.locator("summary").innerText(), /^3 disponibles · /m, "L'unité du rectangle que la zone ne touche pas est exclue");
  await page.screenshot({ path: join(OUT, "07-zone.png") });
  const [creationZone] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/geodata/api/contexte/jeux"),
    jeu.locator("[data-gd-jeu-enregistrer]").click(),
  ]);
  assert.equal(creationZone.status(), 201);
  assert.ok(!/coordinates/.test(creationZone.request().postData()), "Le contour n'est jamais envoyé par l'écran");
  const jeuZone = await creationZone.json();
  assert.equal(jeuZone.zone.etat, "a-jour");

  // La zone est agrandie : le jeu garde son contour (trois unités) jusqu'au geste « Reprendre le contour de la zone ».
  assert.equal((await appel("PUT", `/zones/${zone.corps.id}`, { revisionAttendue: 1, geometrie: enZone([[-1, -1], [1, -1], [1, 1], [-1, 1]]) })).statut, 200);
  await ouvrirDisposition();
  await jeu.locator("[data-gd-jeu-choix]").selectOption({ label: nomJeuZone });
  await jeu.locator("[data-gd-jeu-zone-changee]").waitFor();
  await carteEtat("prete").waitFor();
  assert.match(await carteCouche.locator("summary").innerText(), /^3 disponibles · /m, "Le contour enregistré fait foi");
  await page.screenshot({ path: join(OUT, "08-zone-changee.png") });
  await jeu.locator("[data-gd-jeu-zone-reprendre]").click();
  await jeu.locator("[data-gd-jeu-couche]").filter({ hasText: "4 disponibles" }).waitFor();
  await jeu.locator("[data-gd-jeu-enregistrer]").click();
  await jeu.getByText(`Jeu « ${nomJeuZone} » enregistré : Studio 05 peut l'importer.`, { exact: true }).waitFor();
  assert.equal(await jeu.locator("[data-gd-jeu-zone-changee]").count(), 0);

  // Zone trop grande : refusée avec sa mesure, jamais réduite.
  const nomGrande = `Grande ${randomBytes(3).toString("hex")}`;
  assert.equal((await appel("POST", "/zones", { nature: "zone", nom: nomGrande, geometrie: enZone([[-5, -5], [5, -5], [5, 5], [-5, 5]]) })).statut, 201);
  await ouvrirDisposition();
  await jeu.locator("[data-gd-jeu-origine]").selectOption("zone");
  await jeu.locator("[data-gd-jeu-zone]").selectOption({ label: nomGrande });
  assert.match(await jeu.locator("[data-gd-jeu-zone-refus]").innerText(), /Zone trop grande[\s\S]*Limite : 1\s\d{3}\sm sur 2\s\d{3}\sm\./);
  assert.equal(await jeu.locator("[data-gd-jeu-enregistrer]").isDisabled(), true);
  await page.screenshot({ path: join(OUT, "09-zone-trop-grande.png") });

  // Studio 05 : le jeu est dit borné par une zone, sans son nom ; l'import ne rend ni nom ni contour de zone.
  await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
  await onglet(/Données/);
  const carteZone = contextes.getByRole("article", { name: `Jeu de contexte « ${nomJeuZone} »`, exact: true });
  await ouvrirSection(contextes.locator('details[data-donnees-section="contextes"]'));
  assert.match(await carteZone.locator("summary").innerText(), /Zone de \d{3}\sm au plus|Zone de \d{3} m au plus/);
  await carteZone.locator("summary").click();
  await carteZone.locator("li[data-etat='prete']").waitFor();
  const [importZone] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/geodata/api/contexte/jeux/${jeuZone.id}/import`),
    carteZone.getByRole("button", { name: "Importer la couche prête", exact: true }).click(),
  ]);
  const corpsZone = await importZone.json();
  assert.equal(corpsZone.jeu.borneParZone, true);
  assert.equal(corpsZone.couches[0].objets.length, 4);
  assert.ok(!JSON.stringify(corpsZone).includes(nomZone), "Le nom de la zone ne part pas à Studio 05");
  await contextes.locator("[data-contexte-bornage]").first().waitFor();
  await page.screenshot({ path: join(OUT, "10-studio-zone.png") });

  // Téléphone : « Dessiner une zone » laisse la carte et le volet Études ; au retour, la saisie est gardée et la zone choisie.
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrirDisposition();
  await jeu.locator("[data-gd-jeu-nom]").fill("Saisie gardée");
  await jeu.locator("[data-gd-jeu-origine]").selectOption("zone");
  await jeu.locator("[data-gd-jeu-dessiner-zone]").click();
  await jeu.waitFor({ state: "detached" });
  const parCoordonnees = page.locator("[data-gd-zone-par-coordonnees]");
  await parCoordonnees.locator("summary").click();
  const champs = [["Longitude minimale", COIN[0] - d], ["Latitude minimale", COIN[1] - d], ["Longitude maximale", COIN[0] + d], ["Latitude maximale", COIN[1] + d]];
  for (const [nom, valeur] of champs) await parCoordonnees.getByLabel(nom, { exact: true }).fill(valeur.toFixed(6));
  await parCoordonnees.getByLabel("Nom", { exact: true }).fill("Zone du téléphone");
  await parCoordonnees.getByRole("button", { name: "Créer la zone", exact: true }).click();
  await jeu.waitFor();
  assert.equal(await jeu.locator("[data-gd-jeu-nom]").inputValue(), "Saisie gardée");
  assert.equal(await jeu.locator("[data-gd-jeu-zone]").evaluate((c) => c.selectedOptions[0]?.textContent), "Zone du téléphone");
  await jeu.locator("[data-gd-jeu-zone-mesure]").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Aucun débordement à 390 px");
  await page.screenshot({ path: join(OUT, "11-zone-telephone.png") });

  assert.deepEqual(erreurs, []);
  console.log("Jeux de contexte : préparer, dépasser, filtrer, enregistrer, importer dans Studio 05, enregistrer l'étude, recharger, relire, puis borner par une zone vérifiés.");
} finally {
  await navigateur.close();
}
