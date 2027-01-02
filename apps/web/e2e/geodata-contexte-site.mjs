#!/usr/bin/env node
/**
 * Recette des fiches du contexte d'un site (E20) : voirie, hiérarchie routière, usages des bâtiments, équipements, hydrographie,
 * activités, contraintes, isochrones et accessibilité. API réelle et base JETABLE seulement, jeu synthétique en mer
 * (`lib-contexte-site.mjs`). Contrôle d'abord les fiches fermées, puis les valeurs ; 1 280 et 390 px, français et anglais.
 *
 *   FADI_RECETTE_JETABLE=oui NODE_OPTIONS=--import=tsx DATABASE_URL=… BASE_URL=http://localhost:3001 \
 *     OUT=atelier-captures/geodata-contexte-site node apps/web/e2e/geodata-contexte-site.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { preparerContexte } from "./lib-contexte-site.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-contexte-site";
assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
mkdirSync(OUT, { recursive: true });
const api = fileURLToPath(new URL("../../api/", import.meta.url));
execFileSync("node", ["--import", "tsx", "src/db/geodata-gde-catalogue.ts"], { cwd: api });
execFileSync("npm", ["run", "-s", "geodata:import-reference", "--", "--registre-sources"], { cwd: api });

const vite = await createServer({
  appType: "custom",
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/geodata-gde-catalogue-hote.tsx"] },
});
vite.httpServer.keepAliveTimeout = 0;
const navigateur = interceptionStable(await chromium.launch({ args: ["--enable-unsafe-swiftshader"], executablePath: process.env.CHROMIUM_PATH || undefined }));
let jeu;
try {
  const page = await navigateur.newPage({ deviceScaleFactor: 2 });
  const compte = { email: `contexte-${randomUUID()}@example.com`, password: "contexte-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201);
  const poster = async (chemin, data, statut) => {
    const r = await page.request.post(`${base}/geodata/api/${chemin}`, { data, headers: { origin: base } });
    assert.equal(r.status(), statut, `${chemin} ${(await r.text()).slice(0, 300)}`);
    return r.json();
  };
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  // Point en mer, au milieu d'une maille ; zone de 200 m de côté.
  const centre = [-11.085, 31.635], dy = 100 / 111_320, dx = dy / Math.cos(centre[1] * Math.PI / 180);
  const coins = [[-dx, -dy], [dx, -dy], [dx, dy], [-dx, dy], [-dx, -dy]].map(([x, y]) => [centre[0] + x, centre[1] + y]);
  const zone = await poster("decoupages/zones", { nom: "Zone fictive", forme: { type: "Polygon", coordinates: [coins] } }, 201);
  const carte = await poster("cartes", { nom: "Carte fictive", composition: COMPOSITION_INITIALE }, 201);
  const lire = async () => (await poster("catalogue-thematique", { definition: null, selection: { zoneId: zone.zoneId, revision: 1, carte: null } }, 200)).familles;
  const rubriques = async (famille) => {
    const f = (await lire()).find((x) => x.famille === famille);
    return f.disponible ? f.analyse.rubriques : f.motif;
  };
  const valeur = (r, id, objet) => r.find((x) => x.id === id && x.objet === objet);
  const proche = (v, attendu, quoi) => assert.ok(Math.abs(v - attendu) <= attendu * 0.01, `${quoi} : ${v} au lieu de ${attendu}`);

  // Rien n'est lu ni publié : chaque fiche se ferme avec son motif, aucun zéro.
  jeu = await preparerContexte({ courriel: compte.email, centre });
  for (const f of ["voirie", "hiérarchie routière"]) assert.match(await rubriques(f), /^Voirie non lue/);
  assert.match(await rubriques("usages des bâtiments"), /^Bâti non lu/);
  for (const f of ["équipements", "hydrographie", "activités", "contraintes"]) assert.equal(await rubriques(f), "Aucune source publiée et autorisée ne touche la zone.");
  for (const f of ["isochrones", "accessibilité"]) assert.equal(await rubriques(f), "Aucun réseau publié et autorisé ne touche la zone.");

  await jeu.lireVoirie(); await jeu.lireBati(); await jeu.publierSources(); await jeu.publierReseaux();
  const voirie = await rubriques("voirie");
  proche(valeur(voirie, "voies-longueur").valeur, 350, "longueur");
  assert.equal(valeur(voirie, "voies-nombre").valeur, 4);
  proche(valeur(voirie, "voies-nommees").valeur, 100 * 200 / 350, "part nommée");
  const hierarchie = await rubriques("hiérarchie routière");
  assert.deepEqual(hierarchie.map((r) => r.objet), ["highway=residential", "highway=tertiary", "highway=road", "highway=valeur-hors-liste", undefined]);
  const usages = await rubriques("usages des bâtiments");
  proche(valeur(usages, "batiments-emprise").valeur, 650, "emprise au sol");
  assert.equal(valeur(usages, "batiments-usage", "building=house").valeur, 2);
  proche(valeur(usages, "batiments-usage-emprise", "building=retail").valeur, 50, "bâtiment coupé par le bord");
  const equipements = await rubriques("équipements");
  assert.equal(valeur(equipements, "objets-zone", "Administration").valeur, 2);
  assert.equal(valeur(equipements, "objets-zone", "Équipements culturels").valeur, 0);
  proche(valeur(equipements, "plus-proche", "Équipements culturels").valeur, 640, "musée le plus proche");
  // Aucun objet, et la source ne déclare pas couvrir la zone : jamais zéro.
  const commerces = valeur(equipements, "objets-zone", "Commerce et services de proximité");
  assert.equal(commerces.etat, "non évalué");
  assert.equal(commerces.valeur, null);
  assert.equal(valeur(equipements, "objets-zone", "Santé").motif, "Aucune source publiée et autorisée ne touche la zone.");
  const contraintes = await rubriques("contraintes");
  proche(valeur(contraintes, "part-couverte", "Zonage réglementaire").valeur, 50, "part du zonage");

  const { reseaux } = await poster("catalogue-thematique/reseaux", { zoneId: zone.zoneId, revision: 1 }, 200);
  assert.deepEqual(reseaux.map((r) => [r.durees, r.modes]), [[false, ["marche"]], [true, ["marche"]], [false, ["marche"]]]);
  const demande = { analyse: "isochrones", zoneId: zone.zoneId, revision: 1, reseau: reseaux[0].id, mode: "marche", minutes: 10, vitesseKmh: 4 };
  const iso = (await poster("catalogue-thematique/reseau", demande, 200)).rubriques;
  proche(valeur(iso, "reseau-atteint").valeur, 4000 / 6, "réseau atteint");
  proche(valeur(iso, "noeud-loin").valeur, 600, "nœud le plus loin");
  assert.deepEqual([valeur(iso, "equipements-atteints").valeur, valeur(iso, "equipements-rattaches").valeur], [1, 2]);
  proche(valeur((await poster("catalogue-thematique/reseau", { ...demande, reseau: reseaux[1].id, vitesseKmh: null }, 200)).rubriques, "reseau-atteint").valeur, 600, "temps du réseau");
  // Tronçon en morceaux séparés : ni omis ni raccordé, le calcul se ferme avec son motif.
  assert.match((await poster("catalogue-thematique/reseau", { ...demande, reseau: reseaux[2].id }, 200)).rubriques[0].motif, /plusieurs morceaux séparés/);
  assert.match((await poster("catalogue-thematique/reseau", { ...demande, vitesseKmh: null }, 200)).rubriques[0].motif, /donnez une vitesse/);
  await poster("catalogue-thematique/reseau", { ...demande, minutes: undefined }, 422);
  await poster("catalogue-thematique/reseau", { ...demande, revision: 2 }, 409);

  await vite.listen();
  const origine = vite.resolvedUrls.local[0];
  await page.route(base + "/**", async (route) => {
    const chemin = route.request().url().slice(base.length);
    if (chemin.startsWith("/geodata/api/")) return route.continue();
    if (chemin.startsWith("/contexte-catalogue?")) return route.fulfill({ contentType: "text/html",
      body: '<!doctype html><html><head><meta charset="UTF-8"></head><body style="margin:0"><script type="module" src="/e2e/geodata-gde-catalogue-hote.tsx"></script></body></html>' });
    await route.fulfill({ response: await page.request.get(origine + chemin.slice(1)) });
  });
  const FICHES = [["voirie", "voirie"], ["hiérarchie routière", "hierarchie"], ["usages des bâtiments", "usages"],
    ["équipements", "equipements"], ["hydrographie", "hydrographie"], ["activités", "activites"], ["contraintes", "contraintes"]];
  const FRANCAIS = /\b(dans la zone|le plus proche|non évalué|réseau|voies|bâtiments|aucune?|longueur|à vol)\b/i;
  for (const [langue, largeur, hauteur] of [["fr", 1280, 900], ["en", 390, 844], ["fr", 390, 844], ["en", 1280, 900]]) {
    const en = langue === "en";
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.goto(`${base}/contexte-catalogue?${new URLSearchParams({ zoneId: zone.zoneId, carteId: carte.id })}`);
    await page.locator("[data-gd-diagramme]").click();
    const dialogue = page.getByRole("dialog");
    await dialogue.getByRole("button", { name: en ? "Thematic catalogue" : "Catalogue thématique", exact: true }).click();
    const ouvrir = async (famille) => {
      // Les lignes gardent l'ordre de la table : la famille est choisie par son rang, sans dépendre de sa traduction.
      const rang = (await lire()).findIndex((f) => f.famille === famille);
      const bouton = dialogue.locator(".gd-thematique button[aria-pressed]").nth(rang);
      if (await bouton.getAttribute("aria-pressed") !== "true") await bouton.click();
      const fiche = dialogue.locator(`aside[data-gd-analyse="${famille}"]:visible`);
      await fiche.waitFor();
      return fiche;
    };
    const saisir = async (fiche, nom) => {
      const texte = (await fiche.innerText()).replace(/[\u00a0\u202f]/g, " ");
      assert.doesNotMatch(texte, /undefined|NaN|highway|building=/);
      if (en) assert.doesNotMatch(texte.replace(/.*(témoin|Producteur).*/g, ""), FRANCAIS, nom);
      assert.ok(await dialogue.evaluate((el) => el.scrollWidth <= el.clientWidth), `débordement horizontal : ${nom}`);
      await page.setViewportSize({ width: largeur, height: 2200 });
      await fiche.screenshot({ path: `${OUT}/${nom}-${largeur}-${langue}.png` });
      await page.setViewportSize({ width: largeur, height: hauteur });
      return texte;
    };
    for (const [famille, nom] of FICHES) {
      const texte = await saisir(await ouvrir(famille), nom);
      if (nom === "usages") {
        const fiche = await ouvrir(famille);
        await fiche.getByText(en ? "Technical references" : "Références techniques", { exact: true }).click();
        assert.match(await saisir(fiche, "usages-references"), en ? /Exact value \d+\.\d{3,} m²/ : /Valeur exacte \d+\.\d{3,} m²/);
      }
      if (nom === "hierarchie") assert.match(texte, en ? /Residential street\s+200 m/ : /Rue résidentielle\s+200 m/);
      if (nom === "hierarchie") assert.match(texte, /valeur-hors-liste\s+20 m/);
      if (nom === "equipements") assert.match(texte, en ? /0 in the area\s+Nearest\s+Musée témoin, 64[01] m/ : /0 dans la zone\s+Le plus proche\s+Musée témoin, 64[01] m/);
      if (nom === "contraintes") assert.match(texte, en ? /Not regulatory/ : /Non réglementaire/);
    }
    const fiche = await ouvrir("isochrones"), champ = (fr, anglais, dans = fiche) => dans.locator("label", { has: page.getByText(en ? anglais : fr, { exact: true }) }).locator("select, input");
    const calculer = fiche.getByRole("button", { name: en ? "Calculate" : "Calculer", exact: true });
    await champ("Réseau", "Network").waitFor();
    // Aucun champ prérempli, et aucun bloc de résultat avant le calcul.
    assert.deepEqual(await fiche.locator("input, select").evaluateAll((l) => l.map((x) => x.value)), ["", "", ""]);
    assert.equal(await fiche.locator("dl").count(), 0);
    assert.ok(await calculer.isDisabled());
    await champ("Réseau", "Network").selectOption(reseaux[0].id);
    await champ("Mode", "Mode").selectOption("marche");
    await champ("Durée, minutes", "Duration, minutes").fill("10");
    assert.ok(await calculer.isDisabled(), "vitesse exigée");
    await champ("Vitesse, km/h", "Speed, km/h").fill("4");
    await calculer.click();
    await fiche.locator("dl").waitFor();
    assert.match(await saisir(fiche, "isochrones"), en ? /1 reached of 2/ : /1 atteint sur 2/);
    assert.match(await fiche.innerText(), en ? /From a point inside the area/ : /Depuis un point à l’intérieur de la zone/);
    await champ("Durée, minutes", "Duration, minutes").fill("15");
    await fiche.getByText(en ? /^Outdated result/ : /^Résultat périmé/).waitFor();
    await saisir(fiche, "isochrones-perime");
    await calculer.click();
    await fiche.locator(".gd-perime").waitFor({ state: "detached" });
    const acces = await ouvrir("accessibilité");
    await champ("Réseau", "Network", acces).selectOption(reseaux[0].id);
    await champ("Mode", "Mode", acces).selectOption("marche");
    await champ("Durée, minutes", "Duration, minutes", acces).fill("10");
    await champ("Vitesse, km/h", "Speed, km/h", acces).fill("4");
    await acces.getByRole("button", { name: en ? "Calculate" : "Calculer", exact: true }).click();
    await acces.locator("dl").waitFor();
    await saisir(acces, "accessibilite");
  }
  console.log("Contexte du site : fiches fermées sans source, valeurs mesurées, zéro seulement si la source couvre la zone, isochrones sur demande, FR et EN à 1 280 et 390 px.");
} finally { await jeu?.fermer(); await navigateur.close(); await vite.close(); }
