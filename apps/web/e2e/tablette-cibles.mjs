#!/usr/bin/env node
/**
 * Cibles du doigt sur tablette (FA-095) : boutons de la carte GeoData, panneau d'accueil et volets, lignes de niveaux de la
 * Planche et leurs champs font au moins 44 px, debout et couchée ; les deux barres de la carte ne se recouvrent pas et
 * chaque outil s'atteint en faisant défiler sa barre. À la souris, les outils de la carte gardent 40 px.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/tablette-cibles node apps/web/e2e/tablette-cibles.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/tablette-cibles";
mkdirSync(OUT, { recursive: true });
const CIBLE = 44;

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function ouvrir(largeur, hauteur, doigt) {
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, hasTouch: doigt, isMobile: doigt, serviceWorkers: "block" });
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email: `tablette-${randomUUID().slice(0, 8)}@example.test`, password: randomBytes(18).toString("hex") })).status, 201);
  const page = await contexte.newPage();
  page.setDefaultTimeout(60_000);
  return { contexte, page };
}

/** Commandes visibles de `selecteur` plus petites que la cible, avec leur nom et leur taille. */
const petites = (page, selecteur) => page.locator(selecteur).evaluateAll((elements, cible) => elements
  .filter((e) => e.checkVisibility({ visibilityProperty: true }))
  .map((e) => ({ r: e.getBoundingClientRect(), nom: (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 50) }))
  .filter(({ r }) => r.width < cible - 0.5 || r.height < cible - 0.5)
  .map(({ r, nom }) => `${nom} ${Math.round(r.width)} × ${Math.round(r.height)}`), CIBLE);

async function carte(page, ou) {
  await page.goto(BASE + "/geodata");
  const recherche = page.locator("[data-gd-barre-recherche]"), outils = page.locator("[data-gd-barre-outils]");
  await recherche.waitFor();
  await outils.waitFor();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${OUT}/geodata-${ou}.png` });
  return { recherche, outils };
}

try {
  for (const [ou, largeur, hauteur] of [["debout", 820, 1180], ["couchee", 1180, 820]]) {
    const { contexte, page } = await ouvrir(largeur, hauteur, true);
    const { recherche, outils } = await carte(page, ou);
    assert.deepEqual(await petites(page, ".geodata-page button"), [], `GeoData ${ou}`);
    const [a, b] = [await recherche.boundingBox(), await outils.boundingBox()];
    assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${ou} : les deux barres se recouvrent`);
    for (const bouton of [outils.locator("button").last(), recherche.locator("button").last()]) {
      await bouton.scrollIntoViewIfNeeded();
      assert.ok(await bouton.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), `${ou} : dernier outil hors d'atteinte`);
    }

    // Planche : panneau « Niveaux », deux niveaux ajoutés au doigt, puis une ligne choisie.
    await page.goto(BASE + "/sandbox");
    await page.waitForFunction(() => !!window.fadiPlanche);
    await page.locator("[data-planche-panneau-icone='niveaux']").tap();
    const panneau = page.locator("[data-planche-niveaux]"), lignes = panneau.locator("[data-planche-niveau]");
    await panneau.waitFor();
    for (const [champ, valeur] of [["nom", "RDC"], ["altitude", "0"], ["hauteur", "2,85"]]) await panneau.locator(`[data-planche-niveau-champ='${champ}']`).fill(valeur);
    for (const n of [1, 2]) {
      await panneau.locator("[data-planche-commande='ajouter-niveau']").tap();
      await page.waitForFunction((n) => document.querySelectorAll("[data-planche-niveau]").length === n, n);
    }
    assert.deepEqual(await petites(page, "[data-planche-niveaux] :is([data-planche-niveau], input:not([type=checkbox]), select, .planche-debit-barre button)"), [], `niveaux ${ou}`);
    await lignes.last().locator("td").first().tap();
    assert.equal(await lignes.last().getAttribute("aria-selected"), "true", `${ou} : ligne de niveau non choisie`);
    await page.screenshot({ path: `${OUT}/niveaux-${ou}.png` });
    await contexte.close();
  }

  const { contexte, page } = await ouvrir(1180, 820, false);
  const { outils } = await carte(page, "souris");
  assert.deepEqual([...new Set(await outils.locator(".gd-outil").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().width)))], [40], "à la souris, les outils gardent 40 px");
  await contexte.close();
  console.log("Tablette : boutons GeoData et lignes de niveaux de 44 px au moins, debout et couchée ; 40 px gardés à la souris.");
} finally {
  await navigateur.close();
}
