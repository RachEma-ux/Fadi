#!/usr/bin/env node
/**
 * SRC-5b : données retenues et présentation de l'onglet Source, de bout en bout sur la vraie API (base jetable).
 * Un jeu SYNTHÉTIQUE est publié par la chaîne administrative ; le compte le retient depuis « Couches publiées », le relit
 * après rechargement, le présente en Tableau puis sur la Carte, et le retire. Aucune écriture autre que la sélection,
 * aucun plan d'acquisition ni appel à un fournisseur n'est déclenché par ces gestes (critère 8 du concept V4.2).
 *
 * Amorçage (GEODATA_AMORCAGE=1, base jetable de la CI seulement) : rôles et publication par les commandes d'administration.
 * Sans lui (E2E_DEFAUT en préproduction), la recette lit les couches déjà publiées et n'écrit que la sélection du compte
 * de recette ; sans couche publiée, elle vérifie l'état vide et le dit.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… GEODATA_AMORCAGE=1 OUT=atelier-captures/geodata-source-retenues node apps/web/e2e/geodata-source-retenues.mjs
 */
import { ouvrirVueSource } from "./lib-geodata-source-vues.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { demandeDesReliefs } from "./lib-lecture-position.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-source-retenues";
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MDP = "geodata-retenues-123";
const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });
mkdirSync(OUT, { recursive: true });

const navigateur = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  // Toute écriture et toute sortie hors de l'application sont relevées : seule la sélection peut être écrite.
  const ecritures = [];
  const sorties = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.origin !== new URL(BASE).origin && !/^(data|blob):/.test(r.url())) sorties.push(r.url());
    else if (url.pathname.startsWith("/geodata/api/") && r.method() !== "GET" && !demandeDesReliefs(r)) ecritures.push(`${r.method()} ${url.pathname}`);
  });

  // Amorçage : un gestionnaire publie le jeu synthétique (déjà présent → même empreinte, rien n'est refait).
  const amorcage = process.env.GEODATA_AMORCAGE === "1";
  const suffixe = Date.now().toString(36);
  const gestionnaire = `gd-retenues-${suffixe}@example.test`;
  await inscrireDansLaPage(page, gestionnaire, MDP, BASE);
  await page.waitForURL(/\/(accueil|projets)/);
  if (amorcage) for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", gestionnaire, "--role", role]);
  const sortie = amorcage && npmApi("geodata:import-reference", ["--fiche", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.fiche.json"),
    "--fichier", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.geojson"), "--preparateur", gestionnaire, "--publier-par", gestionnaire]);
  if (amorcage) assert.match(sortie, /Version (\S+ )?publiée|Version déjà présente .* \(publiee\)/, "Jeu synthétique publié");

  // Distinguer la lecture au montage de celle demandée par l’onglet, même si leurs réponses se croisent.
  const urlCatalogue = new URL("/geodata/api/catalogue", BASE).href;
  const catalogue = (r) => r.method() === "GET" && r.url() === urlCatalogue;
  await Promise.all([page.waitForRequest(catalogue), page.goto(`${BASE}/geodata/source`)]);
  const panneau = page.locator("[data-gd-source-panel]");
  await panneau.waitFor();
  const retenues = panneau.locator("[data-gd-source-retenues]");
  await retenues.getByText("0 retenues", { exact: true }).waitFor();
  const mode = (m) => panneau.locator(`[data-gd-presentation-mode='${m}']`);
  assert.equal(await panneau.locator("[data-gd-presentation-mode]:disabled").count(), 6, "Sans retenue, aucun mode n'est actif");

  // Retenir une couche publiée depuis « Couches publiées ».
  // Au clic, le panneau affiche brièvement les anciennes couches puis les retire pendant le rechargement.
  const [relecture] = await Promise.all([
    page.waitForRequest(catalogue),
    ouvrirVueSource(panneau, "publie"),
  ]);
  const reponse = await relecture.response();
  assert.ok(reponse?.ok(), "Le rechargement du catalogue doit réussir");
  // Cas amorcé : viser le témoin publié ci-dessus, pas la première couche venue (revue Codex C #832).
  const toutes = panneau.locator("[data-gd-couche-publiee]");
  const couche = (amorcage ? toutes.filter({ has: page.locator("summary", { hasText: "Unités synthétiques (test)" }) }) : toutes).first();
  const { couches, suivant } = await reponse.json();
  if (couches.length === 0 && suivant === null) {
    assert.ok(!amorcage, "Le jeu synthétique publié doit apparaître dans « Couches publiées »");
    await panneau.getByText("Aucune couche publiée accessible.", { exact: true }).waitFor();
    assert.deepEqual(erreurs, []);
    console.log("· Aucune couche publiée sur ce serveur : état vide vérifié, retenue non vérifiée ici");
    await navigateur.close();
    process.exit(0);
  }
  await couche.locator("summary").click();
  const titre = (await couche.locator("summary").innerText()).trim();
  await couche.getByRole("button", { name: "Retenir", exact: true }).click();
  await retenues.getByText("1 retenue", { exact: true }).waitFor();
  await couche.getByRole("button", { name: "Retenue", exact: true }).waitFor();
  assert.match(await retenues.innerText(), /Consultable/);
  assert.ok((await retenues.innerText()).includes(titre), "La retenue porte le titre lu en base");
  assert.deepEqual(ecritures, ["PUT /geodata/api/source/retenues"], "Retenir n'écrit que la sélection");

  // Relecture après rechargement : la sélection vient de la base, pas d'une copie locale.
  await page.reload();
  await panneau.waitFor();
  await retenues.getByText("1 retenue", { exact: true }).waitFor();

  // Tableau : valeurs reçues de la version retenue, puis Carte sur le canevas hôte.
  await page.waitForFunction(() => !document.querySelector("[data-gd-presentation-mode='tableau']")?.hasAttribute("disabled"));
  await mode("tableau").click();
  assert.equal(await mode("tableau").getAttribute("aria-pressed"), "true");
  await panneau.locator(".gd-source-presentation table").first().waitFor();
  for (const m of ["serie", "profil", "3d"]) assert.equal(await mode(m).isDisabled(), true, `${m} reste indisponible avec son motif`);
  await page.screenshot({ path: join(OUT, "source-retenues-tableau.png") });

  // SRC-4c : le jeu synthétique publie un effectif, sans dénominateur, avec zéro et absence.
  if (amorcage || titre.includes("Unités synthétiques (test)")) {
    await mode("diagramme").click();
    assert.equal(await mode("diagramme").getAttribute("aria-pressed"), "true", "Diagramme consultable sur le jeu chiffré retenu");
    const diagramme = panneau.locator("[data-gd-source-diagramme]");
    await diagramme.getByRole("heading", { name: "Effectif synthétique" }).waitFor();
    const meta = await diagramme.locator("dl").innerText();
    assert.match(meta, /Unité\s+unités/, "Unité exacte lue de l’indicateur");
    assert.doesNotMatch(meta, /Dénominateur/, "L’effectif n’a pas de dénominateur déclaré");
    const graphique = diagramme.locator('[data-gd-graphique="barres-horizontales"]');
    assert.ok((await graphique.locator("title").allTextContents()).some((t) => /:\s*0(?:[,.]0+)?$/.test(t)), "Le zéro publié est représenté");
    // L12a-R : l'absence porte le libellé motivé « Non évaluée » (plus « n. d. »), jamais zéro.
    const absences = await graphique.locator(".gd-txt-nd").allTextContents();
    assert.ok(absences.includes("Non évaluée") && !absences.includes("n. d."), "L’absence reste distincte du zéro, libellée « Non évaluée »");
    await page.screenshot({ path: join(OUT, "source-retenues-diagramme.png") });
  }
  // Cas amorcé : la version retenue est publiée et rendable, la Carte doit être exercée (pas de réussite annoncée sans elle).
  const amorce = process.env.GEODATA_AMORCAGE === "1";
  // Attendre le moteur prêt (bouton Carte activé) avant de sonder : MapLibre démarre après le Tableau.
  if (amorce) await page.waitForFunction(() => !document.querySelector("[data-gd-presentation-mode='carte']")?.hasAttribute("disabled"), null, { timeout: 30000 });
  if (amorce) assert.equal(await mode("carte").isDisabled(), false, "Carte disponible pour la version amorcée");
  let carteExercee = false;
  if (!(await mode("carte").isDisabled())) {
    await mode("carte").click();
    assert.equal(await mode("carte").getAttribute("aria-pressed"), "true");
    assert.equal(await mode("tableau").getAttribute("aria-pressed"), "false", "Un seul mode actif à la fois");
    const statut = await panneau.locator("[data-gd-source-presentation-carte]").textContent();
    assert.match(statut ?? "", /^Les données retenues sont affichées sur la carte de Source\.$/, "Toutes les retenues rendues, aucune omise");
    // Déplacer et zoomer la carte ne déclenche ni écriture ni acquisition : on attend le changement de zoom affiché.
    const carte = page.locator(".gd-carte");
    const boite = await carte.boundingBox();
    const zoomAvant = await page.locator("[data-gd-zoom-affiche]").textContent();
    await page.mouse.move(boite.x + boite.width / 2, boite.y + boite.height / 2);
    await page.mouse.wheel(0, -400);
    await page.waitForFunction((z) => document.querySelector("[data-gd-zoom-affiche]")?.textContent !== z, zoomAvant);
    await page.mouse.down(); await page.mouse.move(boite.x + boite.width / 3, boite.y + boite.height / 3); await page.mouse.up();
    carteExercee = true;
    await page.screenshot({ path: join(OUT, "source-retenues-carte.png") });
  } else {
    console.log("· Carte indisponible dans ce navigateur (canevas sans WebGL) : motif affiché, mode non vérifié ici");
  }
  assert.deepEqual(ecritures, ["PUT /geodata/api/source/retenues"], "Consultation, modes et carte n'écrivent rien");

  // Téléphone : la grille 3 × 2 tient en largeur.
  await page.setViewportSize({ width: 390, height: 844 });
  const grille = panneau.locator(".gd-source-presentation-grille");
  await grille.scrollIntoViewIfNeeded();
  const lg = await grille.boundingBox();
  assert.ok(lg && lg.width <= 390, "La grille de présentation tient à 390 px");
  await page.screenshot({ path: join(OUT, "source-retenues-390.png") });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Retrait : la sélection se vide, les modes redeviennent indisponibles.
  await retenues.locator("[data-gd-source-retirer]").click();
  await retenues.getByText("0 retenues", { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll("[data-gd-presentation-mode]:disabled").length === 6);
  assert.deepEqual(ecritures, ["PUT /geodata/api/source/retenues", "PUT /geodata/api/source/retenues"]);
  assert.deepEqual(sorties.filter((u) => !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(u)), [], "Aucune sortie vers un fournisseur");

  // Interface anglaise du bloc 3.
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.reload();
  await page.waitForFunction(() => document.documentElement.lang === "en");
  await panneau.getByRole("heading", { name: "Selected data", exact: true }).waitFor();
  assert.deepEqual(erreurs, []);
  console.log(`✓ SRC-5b : retenue écrite en base, relue, présentée en Tableau${carteExercee ? " et sur la Carte" : " (Carte non exercée : indisponible ici)"}, retirée ; aucune autre écriture ni sortie`);
} finally {
  await navigateur.close();
}
