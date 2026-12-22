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
  const panneau = studio.locator("summary").filter({ hasText: /^Études$/ }).locator("xpath=..");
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
  const panneauRelu = studio.locator("summary").filter({ hasText: /^Études$/ }).locator("xpath=..");
  if ((await panneauRelu.getAttribute("open")) === null) await panneauRelu.locator("summary").click();
  const choix = panneauRelu.getByRole("combobox", { name: "Choisir une étude", exact: true });
  await choix.locator("option", { hasText: nomEtude }).waitFor({ state: "attached" });
  await choix.selectOption({ label: nomEtude });
  await panneauRelu.getByRole("button", { name: "Ouvrir", exact: true }).first().click();
  await panneauRelu.getByRole("status").filter({ hasText: /^Enregistré$/ }).waitFor();
  await onglet(/Données/);
  const retenu = studio.locator("section[aria-labelledby='as-contextes-retenus'] li.as-contexte-retenu[data-cas='a-jour']");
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

  assert.deepEqual(erreurs, []);
  console.log("Jeux de contexte : préparer, dépasser, filtrer, enregistrer, importer dans Studio 05, enregistrer l'étude, recharger et relire vérifiés.");
} finally {
  await navigateur.close();
}
