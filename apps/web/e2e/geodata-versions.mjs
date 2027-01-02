#!/usr/bin/env node
/**
 * GeoData · « Publication des versions » sur la vraie API (base jetable) : sections et versions pliées, contrôles manquants
 * dits et bouton absent, trois choix d'emprise l'un sous l'autre à 44 px, avis sur le contour et sur une emprise qui ne
 * touche pas la couche, confirmation et motif avant le geste, annulation, publication avec une zone puis sans emprise,
 * retrait depuis le même écran, entrée absente pour un compte sans le rôle.
 *
 * Données : deux copies SYNTHÉTIQUES du jeu de test (`synthetique-unites`), l'une conforme, l'autre dont un objet perd son
 * code. La zone déclarée est fictive elle aussi. Préparées par la chaîne administrative réelle, jamais publiées ailleurs.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… GEODATA_AMORCAGE=1 OUT=atelier-captures/geodata-versions node apps/web/e2e/geodata-versions.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

if (process.env.GEODATA_AMORCAGE !== "1") {
  console.log("· Publication des versions : recette réservée à une base jetable (GEODATA_AMORCAGE=1), rien n'est joué ici.");
  process.exit(0);
}
const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-versions";
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const CORPUS = join(RACINE, "apps/api/test-corpus/geodata");
const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });
const EN = JSON.parse(readFileSync(join(RACINE, "apps/web/src/lib/i18n/en.json"), "utf8"));
mkdirSync(OUT, { recursive: true });

const suffixe = Date.now().toString(36);
const dossier = mkdtempSync(join(tmpdir(), "fadi-versions-"));
/** Fiche et fichier préparés sous un nom propre à la recette ; `conforme: false` retire un code. */
function preparer(cle, titre, compte, conforme) {
  const donnees = JSON.parse(readFileSync(join(CORPUS, "synthetique-unites.geojson"), "utf8"));
  if (!conforme) delete donnees.features[0].properties.code;
  const octets = JSON.stringify(donnees);
  const fiche = JSON.parse(readFileSync(join(CORPUS, "synthetique-unites.fiche.json"), "utf8"));
  Object.assign(fiche, { cle, titre });
  Object.assign(fiche.version, { libelle: "Édition d'exemple", empreinte: createHash("sha256").update(octets).digest("hex") });
  writeFileSync(join(dossier, `${cle}.geojson`), octets);
  writeFileSync(join(dossier, `${cle}.fiche.json`), JSON.stringify(fiche));
  const sortie = npmApi("geodata:import-reference", ["--fiche", join(dossier, `${cle}.fiche.json`), "--fichier", join(dossier, `${cle}.geojson`), "--preparateur", compte]);
  assert.match(sortie, /Version préparée/, `${titre} : version préparée`);
}

const navigateur = interceptionStable(await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
}));
try {
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const compte = `gd-versions-${suffixe}@example.test`;
  await inscrireDansLaPage(page, compte, randomBytes(18).toString("hex"), BASE);
  await page.waitForURL(/\/(accueil|projets)/);

  const ouvrirMenu = async () => {
    await page.goto(`${BASE}/geodata`);
    await page.locator("[data-gd-menu]").click();
    await page.locator("[data-gd-menu-cartes]").click();
    await page.locator("[data-gd-menu-entree='mes-cartes:nouveau']").waitFor();
  };
  const entree = page.locator("[data-gd-menu-entree='administration:versions']");
  await ouvrirMenu();
  assert.equal(await entree.count(), 0, "Sans le rôle, l'entrée n'existe pas");

  for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", compte, "--role", role]);
  const [A, B, C] = ["A", "B", "C"].map((l) => ({ cle: `geodata-synthetique-recette-${l.toLowerCase()}-${suffixe}`, titre: `Couche d'exemple ${l} ${suffixe}` }));
  preparer(A.cle, A.titre, compte, true);
  preparer(B.cle, B.titre, compte, false);
  preparer(C.cle, C.titre, compte, true);
  const creerZone = (nom, anneau) => page.request.post(`${BASE}/geodata/api/zones`, {
    headers: { "Idempotency-Key": randomUUID() },
    data: { nature: "zone", nom, provenance: "dessin", geometrie: { type: "Polygon", coordinates: [anneau] } },
  });
  const ANNEAU = [[-9.1, 29.9], [-8.3, 29.9], [-8.2, 30.3], [-8.5, 30.5], [-9.05, 30.45], [-9.1, 29.9]];
  assert.equal((await creerZone("Zone d'exemple", ANNEAU)).status(), 201, "Zone d'exemple créée");
  assert.equal((await creerZone("Zone inversée", ANNEAU.map(([lon, lat]) => [lat, lon]))).status(), 201, "Zone aux coordonnées inversées créée");

  const ecran = page.locator("[data-gd-administration-versions]");
  const version = (v) => ecran.locator("[data-gd-version]").filter({ hasText: v.titre });
  const section = (cle) => ecran.locator(`[data-gd-section='${cle}'] > summary`);
  const ouvrir = async () => { await ouvrirMenu(); await entree.click(); await section("couche-a-publier").waitFor(); };
  const MOTIF = "Contrôles relus avec le producteur d'exemple";

  for (const langue of ["fr", "en"]) for (const largeur of [1280, 390]) {
    const T = (x) => (langue === "en" ? EN[x] : x);
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.setViewportSize({ width: largeur, height: largeur === 390 ? 844 : 860 });
    await ouvrir();
    const capture = async (nom) => {
      // La carte, derrière l'écran, est réduite : agrandie avec la fenêtre, elle prenait plus d'une seconde par image sans carte
      // graphique, et la capture attendait la stabilité de l'écran au-delà de son délai.
      await page.addStyleTag({ content: ".geodata-page .gd-moteur{max-height:120px!important}" });
      const h = await ecran.evaluate((e) => e.scrollHeight);
      await page.setViewportSize({ width: largeur, height: Math.min(2400, h + 220) });
      await page.waitForTimeout(150);
      await ecran.screenshot({ path: join(OUT, `${nom}-${largeur}-${langue}.png`) });
      await page.setViewportSize({ width: largeur, height: largeur === 390 ? 844 : 860 });
    };
    assert.equal(await ecran.locator("details[open]").count(), 0, "Sections pliées par défaut");
    await capture("1-pliees");
    await section("couche-a-publier").click();
    assert.equal(await version(C).locator("details[open]").count(), 0, "Versions pliées par défaut");

    // Contrôles manquants : dits, et aucun bouton de publication.
    await version(B).locator("summary").first().click();
    await version(B).getByText(T("Des objets n’ont pas de code, ou partagent le même."), { exact: true }).waitFor();
    assert.equal(await version(B).locator("[data-gd-publier], [data-gd-emprise]").count(), 0, "Aucune publication offerte");
    await capture("2-controles-manquants");
    await version(B).locator("summary").first().click();

    // Trois choix l'un sous l'autre, réguliers, de 44 px ; rien n'est déclaré d'office.
    await version(A).locator("summary").first().click();
    const choix = version(A).locator("[data-gd-emprise]").locator("xpath=..");
    await choix.first().waitFor();
    const boites = await choix.evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; }));
    assert.equal(boites.length, 3);
    assert.ok(boites.every((b) => b.h >= 44 && b.x === boites[0].x), JSON.stringify(boites));
    assert.ok(Math.abs((boites[1].y - boites[0].y) - (boites[2].y - boites[1].y)) < 1, "Intervalles égaux");
    assert.ok(await version(A).locator("[data-gd-emprise='aucune']").isChecked());

    // Une zone : avis avant le geste, base obligatoire, confirmation qui répète le nom et l'emprise.
    await version(A).locator("[data-gd-emprise='zone']").check();
    const publier = version(A).locator("[data-gd-publier]");
    assert.ok(await publier.isDisabled(), "Zone et base obligatoires");
    // Coordonnées inversées : dit avant le geste.
    await version(A).locator("[data-gd-emprise-zone]").selectOption({ label: "Zone inversée" });
    await version(A).locator("[data-gd-emprise-ecart]").waitFor();
    if (langue === "fr") await capture("2b-emprise-ailleurs");
    await version(A).locator("[data-gd-emprise-zone]").selectOption({ label: "Zone d'exemple" });
    await version(A).locator("[data-gd-emprise-ecart]").waitFor({ state: "detached" });
    await version(A).locator("[data-gd-emprise-avis]").waitFor();
    assert.ok(await publier.isDisabled(), "Base obligatoire");
    await version(A).locator("[data-gd-emprise-base]").fill("Territoire annoncé par la fiche de la source d'exemple.");
    await capture("3-zone");
    await publier.click();
    const confirmation = version(A).locator("[data-gd-confirmation]");
    await confirmation.waitFor();
    const motif = confirmation.locator("[data-gd-motif]");
    const confirmer = confirmation.locator("[data-gd-confirmer]");
    await page.waitForFunction(() => document.activeElement?.matches("[data-gd-motif]"));
    await motif.fill("\u3164".repeat(12));
    assert.ok(await confirmer.isDisabled(), "Un motif invisible ne publie pas");
    await motif.fill(MOTIF);
    assert.ok(await confirmer.isEnabled(), "Motif écrit : la confirmation s'ouvre");
    const texte = await confirmation.innerText();
    assert.ok(texte.includes(A.titre) && texte.includes("Zone d'exemple"), texte);
    assert.ok(texte.includes("Territoire annoncé par la fiche"), "La phrase devenue publique est répétée");
    assert.ok(await version(A).locator("[data-gd-emprise-base]").isDisabled(), "Phrase figée pendant la confirmation");
    await capture("4-confirmation");
    await page.keyboard.press("Escape");
    await confirmation.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.activeElement?.matches("[data-gd-publier]"));
    const debordement = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(debordement <= largeur, `débordement horizontal ${debordement} > ${largeur}`);
  }

  // Publication réelle : une version avec sa zone, l'autre sans emprise.
  const etat = async (v) => (await (await page.request.get(`${BASE}/geodata/api/admin/versions`)).json()).versions.find((x) => x.source.titre === v.titre);
  assert.equal((await etat(A)).etat, "preparation", "Rien n'est publié avant la confirmation");
  await version(A).locator("[data-gd-publier]").click();
  // Double clic : une seule demande part.
  let demandes = 0;
  page.on("request", (r) => { if (r.method() === "POST" && r.url().endsWith("/publier")) demandes++; });
  await version(A).locator("[data-gd-motif]").fill(MOTIF);
  await version(A).locator("[data-gd-confirmer]").dblclick();
  await ecran.getByText(EN["Version publiée, emprise couverte déclarée."], { exact: true }).waitFor();
  await version(A).locator("[data-gd-publier]").waitFor({ state: "detached" });
  assert.equal(demandes, 1, "Un double clic ne publie qu'une fois");
  assert.ok((await ecran.locator(".gd-publication-avis").innerText()).startsWith(`${A.titre}, Édition d'exemple`), "Le message nomme la version publiée");
  const publiee = await etat(A);
  const { aireM2, declareeLe, ...declaree } = publiee.empriseCouverte;
  assert.deepEqual([publiee.etat, declaree], ["publiee", { base: "Territoire annoncé par la fiche de la source d'exemple." }]);
  assert.ok(aireM2 > 0 && !Number.isNaN(Date.parse(declareeLe)), "Surface et date de la déclaration servies");
  assert.ok(!JSON.stringify(publiee).includes("30.45"), "Le contour déclaré n'est pas servi");
  // Version changée pendant la confirmation : la liste affichée porte une ancienne empreinte, le vrai serveur refuse. La
  // confirmation se ferme et les contrôles sont relus : un second clic ne publie jamais une version que personne n'a revue.
  let ancienne = true, relectures = 0;
  const LISTE = (u) => u.pathname === "/geodata/api/admin/versions";
  await page.route(LISTE, async (r) => {
    const reponse = await r.fetch(), corps = await reponse.json();
    if (ancienne) for (const v of corps.versions) if (v.source.titre === C.titre) v.empreinte = "0".repeat(64);
    await r.fulfill({ response: reponse, json: corps });
  });
  page.on("request", (r) => { if (r.url().endsWith("/verdict")) relectures++; });
  await ouvrir();
  await section("couche-a-publier").click();
  await version(C).locator("summary").first().click();
  await version(C).locator("[data-gd-publier]").click();
  await version(C).locator("[data-gd-motif]").fill(MOTIF);
  ancienne = false; demandes = 0; relectures = 0;
  await version(C).locator("[data-gd-confirmer]").click();
  await ecran.getByText(EN["Cette version a changé entre-temps : la liste est relue, vérifiez-la avant de recommencer."], { exact: true }).waitFor();
  await version(C).locator("[data-gd-confirmer]").waitFor({ state: "detached" });
  await version(C).locator("[data-gd-publier]").waitFor();
  assert.ok(demandes === 1 && relectures >= 1, `Contrôles relus après le refus : ${demandes} demande, ${relectures} relecture`);
  assert.equal((await etat(C)).etat, "preparation", "Le refus ne publie rien");
  await ecran.screenshot({ path: join(OUT, "5-version-changee-390-en.png") });
  await page.unroute(LISTE);
  await version(C).locator("[data-gd-publier]").click();
  await version(C).getByText(EN["Non déclarée"], { exact: true }).waitFor();
  await version(C).locator("[data-gd-motif]").fill(MOTIF);
  await version(C).locator("[data-gd-confirmer]").click();
  await ecran.getByText(EN["Version publiée, sans emprise couverte."], { exact: true }).waitFor();
  assert.deepEqual([(await etat(C)).etat, (await etat(C)).empriseCouverte], ["publiee", null]);
  await ecran.screenshot({ path: join(OUT, "5-publiee-390-en.png") });
  // Les couches d'exemple quittent le catalogue : les recettes suivantes de la même base ne les voient pas.
  // Retrait depuis le même écran : effet dit, motif demandé, confirmation.
  for (const [v, langue] of [[A, "en"], [C, "fr"]]) {
    const T = (x) => (langue === "en" ? EN[x] : x);
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await ouvrir();
    await section("couche-publiee").click();
    await version(v).locator("[data-gd-geste='retirer']").click();
    assert.equal(await version(v).getByText(T("Aucune carte ne l'utilise."), { exact: true }).count(), 1, "Utilisation dite une seule fois");
    assert.equal(await version(v).getByRole("button", { name: T("Confirmer ce retrait") }).count(), 1);
    await version(v).screenshot({ path: join(OUT, `6-retrait-390-${langue}.png`) });
    await version(v).locator("[data-gd-motif]").fill("Fin de la recette d'exemple");
    await version(v).locator("[data-gd-confirmer]").click();
    await ecran.locator("[role='status']").filter({ hasText: v.titre }).filter({ hasText: T("Version retirée.") }).waitFor();
    assert.equal((await etat(v)).etat, "retiree");
  }
  assert.deepEqual(erreurs, []);
  console.log("GeoData · « Publication des versions » : contrôles manquants dits, motif et confirmation, publication avec et sans emprise, retrait, 1 280 et 390 px, français et anglais.");
} finally {
  await navigateur.close();
  rmSync(dossier, { recursive: true, force: true });
}
