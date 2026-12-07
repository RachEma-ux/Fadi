#!/usr/bin/env node
/** Témoin D2 sans registre canonique : UI native, API privée et règle V5 sur un dossier synthétique. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = process.env.BASE_URL ?? "http://localhost:4173";
if (process.env.FADI_RECETTE_DB_JETABLE !== "1" || !["127.0.0.1", "localhost"].includes(new URL(base).hostname)) {
  throw new Error("Recette limitée à un banc local et une base jetable.");
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const check = (titre, cond) => { assert.ok(cond, titre); console.log(`✓ ${titre}`); };
const identites = () => ({ email: `d2-${randomUUID()}@example.org`, password: `Dd!42-${randomUUID()}` });
const compteur = Array.from({ length: 21 }, (_, i) => String(i + 1));
const erreurs = [];
const out = process.env.OUT;
if (out) mkdirSync(out, { recursive: true });
try {
  const contexte = await browser.newContext({ viewport: { width: 1280, height: 850 }, locale: "fr-FR" });
  const page = await contexte.newPage();
  page.on("pageerror", (e) => erreurs.push(e.message));
  const connexion = await inscrireAvecContexte(contexte.request, base, identites());
  check("compte synthétique inscrit sur l’API locale", connexion.status === 201);
  const nouveau = await contexte.request.post(`${base}/projects`, { headers: { origin: base }, data: { code: "D2", name: "Dossier synthétique D2" } });
  check("dossier synthétique créé par le parcours normal", nouveau.status() === 201);
  const { id } = await nouveau.json();
  const dossier = `${base}/projets/${id}?module=parcours`;
  const endpoint = `${base}/projects/${id}/portfolio`;
  const titre = "Non évalué : aucune source d’approbation qualifiée";
  await page.goto(dossier);
  const volet = page.locator("[data-portfolio-projet]");
  await volet.waitFor();
  check("volet par défaut replié", await volet.getAttribute("open") === null);
  const lireEtapes = () => page.locator(".overview-grid .overview-step").evaluateAll((elts) => elts.map((e) => e.getAttribute("data-n")));
  check("21 étapes numérotées dans leur ordre exact", JSON.stringify(await lireEtapes()) === JSON.stringify(compteur));
  const lecture = page.waitForResponse((r) => r.url() === endpoint);
  await volet.locator("summary").focus();
  await page.keyboard.press("Enter");
  await volet.getByText(titre).waitFor();
  const reponse = await lecture;
  check("ouverture clavier puis relecture API privée sans cache", reponse.status() === 200 && (reponse.headers()["cache-control"] ?? "").includes("no-store"));
  check("aucun exemple, bouton d’écriture ou lien de source sans autorité qualifiée", await volet.locator("button,a,select,[data-portfolio-version-lue]").count() === 0);
  check("version absente refusée, sans repli sur la tête", (await contexte.request.get(`${endpoint}/versions/1`)).status() === 404);
  const validations = await contexte.request.get(`${endpoint}/validations`);
  check("registre non évalué : aucune approbation publiée par défaut", validations.status() === 200 && JSON.stringify(await validations.json()) === JSON.stringify({ etat: "non-evalue", elements: [] }));
  const proposition = { demande: randomUUID(), parent: null, sources: [{ famille: "k5", decision: "ne-pas-croire-le-client", sha256: "a".repeat(64) }] };
  const tentative = await contexte.request.post(`${endpoint}/versions`, { headers: { origin: base }, data: proposition });
  check("écriture refusée sans autorité, y compris au propriétaire", tentative.status() === 409 && (await tentative.json()).error === "autorite_non_qualifiee");
  const explicite = await contexte.request.post(`${endpoint}/versions`, { headers: { origin: base }, data: { ...proposition, decision: { etat: "approuvee" } } });
  check("le navigateur ne peut pas fournir de décision", explicite.status() === 400);
  const autre = await browser.newContext();
  check("accès anonyme refusé", (await autre.request.get(endpoint)).status() === 401);
  const autreCompte = await inscrireAvecContexte(autre.request, base, identites());
  assert.equal(autreCompte.status, 201);
  const intrus = await autre.request.get(endpoint);
  check("dossier non partagé invisible à un autre compte", intrus.status() === 404 && JSON.stringify(await intrus.json()) === JSON.stringify({ error: "not_found" }));
  await autre.close();
  if (out) await page.screenshot({ path: join(out, "portfolio-ordinateur.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  const dimensions = await volet.evaluate((e) => ({
    bloc: e.clientWidth, contenu: e.scrollWidth, gauche: e.getBoundingClientRect().left, droite: e.getBoundingClientRect().right,
  }));
  check("volet lisible à 390 px sans défilement horizontal", dimensions.contenu <= dimensions.bloc + 1 && dimensions.gauche >= 0 && dimensions.droite <= 390);
  if (out) await page.screenshot({ path: join(out, "portfolio-mobile.png") });
  check("grille V5 inchangée après ouverture du volet", JSON.stringify(await lireEtapes()) === JSON.stringify(compteur));
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.reload();
  await volet.locator("summary").click();
  const anglais = volet.getByText("Not assessed: no qualified approval source", { exact: true });
  await anglais.waitFor();
  check("relecture en anglais : état non évalué traduit", await anglais.isVisible());
  await page.locator(".overview-step[data-n=\"2\"]").click();
  await page.waitForURL(/etape=2/);
  await volet.waitFor({ state: "detached" });
  check("navigation d'étape existante inchangée", await page.locator("[data-portfolio-projet]").count() === 0);
  check("aucune exception JavaScript", erreurs.length === 0);
  console.log(`Chromium ${browser.version()} · 17 contrôles, API locale réelle`);
} finally {
  await browser.close();
}
