#!/usr/bin/env node
/**
 * Recette de la fiche « ensoleillement » du catalogue thématique (STU-071, PLA-113), API réelle et base JETABLE seulement.
 * Irradiation : fiche NASA POWER du dépôt, importée par la chaîne administrative. Relief : grille synthétique en mer, publiée par
 * l'API. Zone fictive. Contrôle d'abord l'irradiation seule, puis le relief, puis un relevé fin de moins de 3 km ; français 1 280 px, anglais 390 px.
 *
 *   FADI_RECETTE_JETABLE=oui NODE_OPTIONS=--import=tsx GEODATA_TERRAIN_DIR=… DATABASE_URL=… BASE_URL=http://localhost:3001 \
 *     OUT=atelier-captures/geodata-soleil-site node apps/web/e2e/geodata-soleil-site.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { preparerMntK1 } from "./lib-k1-mnt.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-soleil-site";
assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
mkdirSync(OUT, { recursive: true });
const api = fileURLToPath(new URL("../../api/", import.meta.url));
const npmApi = (script, ...args) => execFileSync("npm", ["run", "-s", script, "--", ...args], { cwd: api, encoding: "utf8" });
execFileSync("node", ["--import", "tsx", "src/db/geodata-gde-catalogue.ts"], { cwd: api });
npmApi("geodata:import-reference", "--fiche", "nasa-power-mar-irradiation", "--livraison", "--archiver");

const vite = await createServer({
  appType: "custom",
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/geodata-gde-catalogue-hote.tsx"] },
});
vite.httpServer.keepAliveTimeout = 0;
const navigateur = interceptionStable(await chromium.launch({ args: ["--enable-unsafe-swiftshader"], executablePath: process.env.CHROMIUM_PATH || undefined }));
try {
  const page = await navigateur.newPage({ deviceScaleFactor: 2 });
  const compte = { email: `soleil-${randomUUID()}@example.com`, password: "soleil-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201);
  const poster = async (chemin, data, statut) => {
    const r = await page.request.post(`${base}/geodata/api/${chemin}`, { data, headers: { origin: base } });
    assert.equal(r.status(), statut, `${chemin} ${(await r.text()).slice(0, 300)}`);
    return r.json();
  };
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  // Point en mer, sans rapport avec un site : carré d'environ 40 m autour du centre du relief synthétique.
  const centre = [-11.0874, 31.6303], d = 0.0002;
  const coins = [[-d, -d], [d, -d], [d, d], [-d, d], [-d, -d]].map(([x, y]) => [centre[0] + x, centre[1] + y]);
  const zone = await poster("decoupages/zones", { nom: "Zone fictive", forme: { type: "Polygon", coordinates: [coins] } }, 201);
  const carte = await poster("cartes", { nom: "Carte fictive", composition: COMPOSITION_INITIALE }, 201);
  await vite.listen();
  const origine = vite.resolvedUrls.local[0];
  await page.route(base + "/**", async (route) => {
    const chemin = route.request().url().slice(base.length);
    if (chemin.startsWith("/geodata/api/")) return route.continue();
    if (chemin.startsWith("/soleil-catalogue?")) return route.fulfill({ contentType: "text/html",
      body: '<!doctype html><html><head><meta charset="UTF-8"></head><body style="margin:0"><script type="module" src="/e2e/geodata-gde-catalogue-hote.tsx"></script></body></html>' });
    await route.fulfill({ response: await page.request.get(origine + chemin.slice(1)) });
  });
  /** Ouvre la fiche et rend son texte. */
  const ouvrir = async (langue, largeur, hauteur, nom) => {
    const en = langue === "en";
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.goto(`${base}/soleil-catalogue?${new URLSearchParams({ zoneId: zone.zoneId, carteId: carte.id })}`);
    await page.locator("[data-gd-diagramme]").click();
    const dialogue = page.getByRole("dialog");
    await dialogue.getByRole("button", { name: en ? "Thematic catalogue" : "Catalogue thématique", exact: true }).click();
    await dialogue.getByRole("searchbox").fill(en ? "sun" : "ensoleillement");
    const fiche = dialogue.locator('aside[data-gd-analyse="ensoleillement"]:visible');
    await fiche.waitFor();
    assert.equal(await fiche.locator(".gd-soleil-mois rect").count(), 12);
    // Le graphique porte ses douze valeurs pour un lecteur d'écran.
    assert.equal((await fiche.locator(".gd-soleil-mois").getAttribute("aria-label")).split(", ").length, 12);
    assert.ok(await dialogue.evaluate((el) => el.scrollWidth <= el.clientWidth), "débordement horizontal");
    await page.screenshot({ path: `${OUT}/${nom}-ecran-${largeur}-${langue}.png` });
    // Fiche entière : fenêtre plus haute que la fiche, le temps de la capture.
    await page.setViewportSize({ width: largeur, height: 1800 });
    await fiche.screenshot({ path: `${OUT}/${nom}-${largeur}-${langue}.png` });
    const texte = (await fiche.innerText()).replace(/[\u00a0\u202f]/g, " ");
    assert.equal(texte.split(en ? "Computed at a point inside the area" : "Calcul en un point à l’intérieur de la zone").length, 2);
    assert.ok(texte.indexOf("100 km") < texte.indexOf(en ? "Global irradiation" : "Irradiation globale"), "maille écrite avec le graphique");
    assert.doesNotMatch(texte, /soleil-site-noaa|undefined|NaN/);
    return texte;
  };
  const MOTIF = "Aucun relief publié et autorisé ne couvre cette zone.";
  for (const [l, w, h] of [["fr", 1280, 900], ["en", 390, 844], ["fr", 390, 844], ["en", 1280, 900]]) {
    const texte = await ouvrir(l, w, h, "sans-relief");
    const motif = l === "fr" ? MOTIF : "No published and authorised terrain covers this area.";
    assert.equal(texte.split(motif).length, 2, "motif du relief écrit une seule fois");
    assert.doesNotMatch(texte, /Heure suisse|Swiss time/);
    if (l === "en") assert.doesNotMatch(texte, /rayonnement|soleil |maille/i);
  }
  // Relief de 6 km de côté, mur de 400 m à l'est du centre.
  const publierRelief = (titre, cotes, pas, valeur, suite = false) => preparerMntK1(base, {
    suite,
    relief: { largeur: cotes, hauteur: cotes, pas, epsg: 32629, origine: [302000 - cotes * pas / 2, 3501000 + cotes * pas / 2], valeur },
    centre: [302000, 3501000],
    fiche: { titre, synthetique: false, etiquette: null, crsHorizontal: "EPSG:32629", pasNatif: { valeur: pas, unite: "m" }, nodata: null, attribution: titre },
  });
  await publierRelief("Relief synthétique de recette", 120, 50, (c) => c >= 85 ? 500 : 100, true);
  for (const [l, w, h] of [["fr", 1280, 900], ["en", 390, 844], ["fr", 390, 844], ["en", 1280, 900]]) {
    const texte = await ouvrir(l, w, h, "avec-relief");
    const [solaire, suisse] = l === "fr" ? ["Heure solaire du lieu", "Heure suisse"] : ["Local solar time", "Swiss time"];
    assert.equal(texte.split(solaire).length, 4);
    assert.equal(texte.split(suisse).length, 4);
    assert.ok(texte.indexOf(solaire) < texte.indexOf(suisse), "heure solaire d'abord");
    assert.ok(texte.includes("Relief synthétique de recette"));
    assert.match(texte, l === "fr" ? /Perdue derrière le relief\s+\d+/ : /Lost behind the terrain\s+\d+/);
    if (l === "en") assert.doesNotMatch(texte, /rayonnement|soleil |maille|\d h \d|\/an\b/i);
  }
  // Relevé fin publié ensuite, sans le mur : il est préféré au relief d'ensemble, qui garde le lointain ; les heures ne changent pas.
  const duree = (texte) => texte.match(/Soleil visible le 21 mars\s+(\d+ h \d+)/)?.[1];
  const avant = duree(await ouvrir("fr", 1280, 900, "avec-relief"));
  assert.ok(avant);
  await publierRelief("Relevé fin synthétique", 2400, 1, () => 100);
  for (const [l, w, h] of [["fr", 1280, 900], ["en", 390, 844], ["fr", 390, 844], ["en", 1280, 900]]) {
    const texte = await ouvrir(l, w, h, "deux-reliefs");
    assert.ok(texte.includes("Relief synthétique de recette") && texte.includes("Relevé fin synthétique"), "les deux reliefs sont nommés");
    if (l === "fr") assert.equal(duree(texte), avant);
  }
  console.log("Soleil du site : irradiation seule, relief, puis relevé fin prolongé par le relief d'ensemble, heure solaire et heure suisse, motif unique, FR et EN à 1 280 et 390 px.");
} finally { await navigateur.close(); await vite.close(); }
