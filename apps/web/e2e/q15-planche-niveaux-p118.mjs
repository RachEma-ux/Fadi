#!/usr/bin/env node
/**
 * Recette LOD-0, Q15 · Niveau Planche : les six niveaux de P.118 (corpus p118-demo-v819) dans la Planche, prouvés par
 * identifiant après import, enregistrement serveur, réouverture et export IFC relu.
 * - témoin : IFC réel exporté par l'Atelier depuis `p118-native-model.json` (6 IfcBuildingStorey) ;
 * - Ctrl+Maj+Espace puis O, fichier choisi, Maj+O : étages en niveaux, objets rattachés par GlobalId d'étage ;
 * - le serveur relit la Planche avec ses 6 niveaux et leur étage d'origine ; la page rechargée la rouvre ;
 * - Ctrl+Maj+Espace puis U, Maj+U : l'IFC exporté est relu ; chaque étage garde son GlobalId source ;
 * - verdict par niveau (identité, élévation, nom, objets, hauteur) : un critère non prouvé est refusé avec son motif ;
 *   la hauteur, absente des IfcBuildingStorey, est « déduite » ou « non évaluée » et affichée comme telle ;
 * - aucune erreur JavaScript.
 *
 *   NODE_OPTIONS=--import=tsx BASE_URL=http://localhost:3001 OUT=atelier-captures/q15-planche-niveaux-p118 node apps/web/e2e/q15-planche-niveaux-p118.mjs
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { ligneVerdict, lireIfcStructure, temoinIfcQ15, verdictsQ15 } from "./q15-preuves-p118.mjs";
import { modeleVide } from "../../../packages/sandbox-planche-model/src/geometrie-libre.ts";
import { attendrePlancheAffichee } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/q15-planche-niveaux-p118";
const PLANCHE = "recette-q15-p118";
mkdirSync(OUT, { recursive: true });

// Le dessin de P.118 en entier (8,5 Mio) dépasse la borne d'enregistrement du serveur (8 Mo) : les 870 solides libres sont
// laissés hors du témoin. Les six étages, murs, baies, poteaux, dalles et escaliers restent ; la chaîne pure
// (q15-preuves-p118.mjs) et LOD-P4 couvrent les 1 421 objets.
const ifc = temoinIfcQ15({ sans: ["solide"] });
writeFileSync(`${OUT}/p118-atelier.ifc`, ifc);
const source = lireIfcStructure(ifc);
assert.equal(source.etages.length, 6, "témoin : six IfcBuildingStorey");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `q15-${Date.now()}@example.com`, `Recette-${randomBytes(18).toString("base64url")}-1`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);

  // Planche vide du compte, ouverte par la liste (le brouillon du navigateur n'est pas une preuve d'enregistrement).
  const vide = await context.request.put(`${BASE}/sandbox/planches/${PLANCHE}`, { data: { nom: "Recette Q15", modele: modeleVide(), versionBase: 0, operations: [] } });
  assert(vide.ok(), `Planche vide : ${vide.status()} ${await vide.text()}`);
  const ouvrir = async () => {
    await page.waitForFunction(() => Boolean(window.fadiPlanche));
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator(`[data-planche-ouvrir-compte='${PLANCHE}']`).or(page.locator(`[data-planche-ouvrir='${PLANCHE}']`)).first().click();
    await attendrePlancheAffichee(page, PLANCHE);
  };
  await page.goto(`${BASE}/sandbox`);
  await ouvrir();
  await page.waitForSelector("[data-planche-vue] canvas");
  const vue = page.locator("[data-planche-vue]");
  const deuxTemps = async (touche) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press(touche);
    await page.waitForTimeout(80);
  };

  // --- Import par le dialogue -----------------------------------------------------------------------------------------
  await deuxTemps("o");
  const imp = page.locator("[data-planche-import-ifc]");
  await imp.waitFor();
  await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/p118-atelier.ifc`);
  await page.waitForFunction(() => Number(document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc")) > 0, null, { timeout: 120000 });
  assert(((await imp.textContent()) ?? "").includes("6 étages en niveaux"), "dialogue : six étages lus");
  await deuxTemps("Shift+O");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 6, null, { timeout: 120000 });
  const importe = await page.evaluate(() => window.fadiPlanche.modele());
  await page.screenshot({ path: `${OUT}/01-import.png` });

  // --- Enregistrement serveur, puis réouverture --------------------------------------------------------------------------
  // Lecture du serveur hors de la page : un fetch de la page peut être servi par le cache.
  let serveur = null;
  for (const fin = Date.now() + 120000; ; await page.waitForTimeout(1000)) {
    const r = await context.request.get(`${BASE}/sandbox/planches/${PLANCHE}`, { headers: { "Cache-Control": "no-cache" } });
    const m = r.ok() ? (await r.json()).modele : null;
    if (m && Object.values(m.annotations?.niveaux ?? {}).filter((n) => n.ifc).length === 6 && Object.keys(m.racine.occurrences).length === Object.keys(importe.racine.occurrences).length) { serveur = m; break; }
    assert(Date.now() < fin, "serveur : la Planche importée n'est pas enregistrée");
  }
  await page.reload();
  await page.waitForFunction(() => Boolean(window.fadiPlanche));
  await ouvrir();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 6, null, { timeout: 120000 });
  const rouvert = await page.evaluate(() => window.fadiPlanche.modele());

  // Panneau Niveaux : la hauteur importée affiche sa provenance (cinq déduites, la dernière non évaluée).
  await page.locator("[data-planche-panneau-icone='niveaux']").click();
  const provenances = await page.locator("[data-planche-niveau-hauteur]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-niveau-hauteur")));
  assert.deepEqual([...provenances].sort(), ["deduite", "deduite", "deduite", "deduite", "deduite", "non-evaluee"], `panneau : ${provenances}`);
  assert(((await page.locator("[data-planche-niveau-hauteur='non-evaluee']").textContent()) ?? "").includes("non évaluée"), "panneau : « non évaluée » à côté de la valeur");
  await page.screenshot({ path: `${OUT}/02-niveaux-rouverts.png` });

  // --- Export IFC de la Planche, relu -------------------------------------------------------------------------------------
  const telechargement = page.waitForEvent("download", { timeout: 120000 });
  await deuxTemps("u");
  await page.locator("[data-planche-ifc]").waitFor();
  await deuxTemps("Shift+U");
  const d = await telechargement;
  const texte = readFileSync(await d.path(), "utf8");
  writeFileSync(`${OUT}/${d.suggestedFilename()}`, texte);
  const exporte = lireIfcStructure(texte);

  // --- Verdict par niveau, par identifiant --------------------------------------------------------------------------------
  const verdicts = verdictsQ15(source, [importe, serveur, rouvert], exporte);
  writeFileSync(`${OUT}/verdicts.json`, JSON.stringify(verdicts, null, 2));
  for (const v of verdicts) console.log(`${v.identite.prouve && v.elevation.prouve && v.nom.prouve && v.objets.prouve ? "✓" : "✗"} ${ligneVerdict(v)}`);
  assert.equal(verdicts.length, 6);
  for (const v of verdicts) {
    assert(v.identite.prouve, `identité refusée : ${ligneVerdict(v)}`);
    assert(v.elevation.prouve, `élévation refusée : ${ligneVerdict(v)}`);
    assert(v.nom.prouve, `nom refusé : ${ligneVerdict(v)}`);
    assert(v.objets.prouve, `objets refusés : ${ligneVerdict(v)}`);
    // La hauteur n'est jamais prouvée par un IFC : déduite (cinq) ou non évaluée (dernier).
    assert(!v.hauteur.prouve && /^(deduite|non-evaluee)/.test(v.hauteur.motif), `hauteur : ${v.hauteur.motif}`);
  }
  assert.equal(verdicts.filter((v) => v.hauteur.motif.startsWith("non-evaluee")).length, 1, "un seul niveau à hauteur non évaluée (le dernier)");
  assert.deepEqual(erreurs, [], `erreurs JavaScript : ${erreurs.join(" | ")}`);
  console.log("Q15 : six niveaux de P.118 prouvés par identifiant (identité, élévation, nom, objets) après import, enregistrement, réouverture et export IFC relu ; hauteurs déduites ou non évaluées.");
} finally {
  await browser.close();
}
