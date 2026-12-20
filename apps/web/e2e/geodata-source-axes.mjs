#!/usr/bin/env node
/** SRC-1abc : vrai panneau Source dans le navigateur, lectures Source simulées avec témoin synthétique.
 * Les contrats serveur et droits sont vérifiés séparément ; cette recette ne dépose pas de données dans le registre.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { preparerSourceAxes, verifierSourceAxes } from "./lib-geodata-source-axes.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-source-axes";
const navigateur = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  const erreurs = [];
  page.on("pageerror", (erreur) => erreurs.push(erreur.message));
  const email = `gd-source-${Date.now().toString(36)}@example.test`;
  await inscrireDansLaPage(page, email, "geodata-source-recette-123", BASE);
  await page.waitForURL(/\/(accueil|projets)/);
  const etat = await preparerSourceAxes(page);
  await page.goto(`${BASE}/geodata/source`);
  const panneau = page.locator("[data-gd-source-panel]");
  await panneau.waitFor();
  const carte = page.locator(".gd-carte");
  const limitesCarte = await carte.boundingBox(), limitesSource = await panneau.boundingBox();
  assert.ok(limitesCarte && limitesSource && limitesSource.x >= limitesCarte.x + limitesCarte.width - 2,
    "La carte hôte reste à gauche du panneau Source");
  await verifierSourceAxes(page, etat);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const carte = document.querySelector(".gd-carte")?.getBoundingClientRect();
    const source = document.querySelector("[data-gd-source-panel]")?.getBoundingClientRect();
    return carte && source && source.top >= carte.bottom - 2;
  });
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, "geodata-source-390.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: join(OUT, "geodata-source-bureau.png") });
  await page.locator('[data-gd-onglet-page="cartes"]').click();
  await page.waitForURL(/\/geodata(?:#.*)?$/);
  await panneau.waitFor({ state: "detached" });
  await carte.waitFor({ state: "visible" });
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.goto(`${BASE}/geodata/source`);
  await page.waitForFunction(() => document.documentElement.lang === "en");
  await panneau.getByRole("heading", { name: "3 · Selected data", exact: true }).waitFor();
  await panneau.getByRole("group", { name: "Selection axes", exact: true }).waitFor();
  await panneau.getByText("The business-domain matrix is unavailable.", { exact: false }).waitFor();
  assert.deepEqual(erreurs, []);
  console.log("✓ Source : carte hôte conservée, retour à Cartes, captures et interface EN sans erreur JavaScript");
} finally {
  await navigateur.close();
}
