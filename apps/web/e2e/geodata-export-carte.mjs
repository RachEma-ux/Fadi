#!/usr/bin/env node
/**
 * GEO-105, GEO-107, GEO-108 (E64) : image PNG de taille choisie, carte entière en feuille SVG et PDF. Vraie API, données
 * SYNTHÉTIQUES, base jetable. Les tailles sont lues dans les fichiers, et l'échelle est mesurée entre les objets dessinés,
 * contre les distances que PostGIS calcule sur l'ellipsoïde : un juge qui ne partage aucun calcul avec le produit.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… API_LOG=… OUT=atelier-captures/geodata-export-carte node apps/web/e2e/geodata-export-carte.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3001");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname), "données synthétiques : API locale et base jetable uniquement");
const OUT = process.env.OUT ?? "atelier-captures/geodata-export-carte";
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
mkdirSync(OUT, { recursive: true });
const run = Date.now().toString(36), headers = { origin: base.origin }, api = `${base.origin}/geodata/api`;
const ok = (nom, detail = "") => console.log(`✓ ${nom}${detail ? ` — ${detail}` : ""}`);
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

/** Distance entre deux points sur l'ellipsoïde WGS 84, en mètres (PostGIS, `geography`). */
const distance = async (a, b) => Number((await sql.query("SELECT ST_Distance(ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, true) AS d", [...a, ...b])).rows[0].d);
/** Plus grand écart relatif entre les distances dessinées (mm) et les distances du terrain, pour des repères de même ordre. */
async function ecartMesure(mm, geo, echelle) {
  let max = 0;
  for (let i = 0; i < geo.length; i++) for (let j = i + 1; j < geo.length; j++) {
    const papier = (Math.hypot(mm[i][0] - mm[j][0], mm[i][1] - mm[j][1]) / 1000) * echelle;
    max = Math.max(max, Math.abs(papier / (await distance(geo[i], geo[j])) - 1));
  }
  return max;
}

try {
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const email = `export-carte-${run}@example.test`;
  assert.equal((await inscrireAvecContexte(contexte.request, base.origin, { email, password: "gd-recette-locale-123" })).status, 201);
  const lire = async (r, statut) => { assert.equal(r.status(), statut, await r.text()); return r.json(); };
  const poster = (chemin, data, statut = 201) => contexte.request.post(`${api}/${chemin}`, { headers, data }).then((r) => lire(r, statut));
  const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });
  for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", email, "--role", role]);
  for (const f of ["unites", "raster"]) npmApi("geodata:import-reference", ["--fiche", join(RACINE, `apps/api/test-corpus/geodata/synthetique-${f}.fiche.json`), ...(f === "unites" ? ["--fichier", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.geojson")] : []), "--preparateur", email, "--publier-par", email]);
  const publiee = async (cle) => (await sql.query("SELECT c.id, c.version_id, c.titre, c.style_defaut FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id JOIN geodata_sources s ON s.id = v.source_id WHERE s.cle = $1 AND v.etat = 'publiee' ORDER BY v.publiee_le DESC LIMIT 1", [cle])).rows[0];
  const unites = await publiee("geodata-synthetique-unites"), raster = await publiee("test-raster-synthetique");
  assert.ok(unites && raster, "couches synthétiques publiées");

  // Quatre repères ponctuels et une route, couche privée importée.
  const REPERES = [[-8.95, 30.05], [-8.45, 30.05], [-8.95, 30.35], [-8.45, 30.35]];
  const contenu = JSON.stringify({ type: "FeatureCollection", features: REPERES.map((coordinates, i) => ({ type: "Feature", properties: { code: `R${i + 1}`, nom: `Repère ${i + 1}` }, geometry: { type: "Point", coordinates } })) });
  const imp = await poster("imports", { requestId: `e64-${run}-reperes`, nomFichier: "reperes.geojson", contenu });
  assert.equal(imp.etat, "valide");
  const { coucheId } = await poster(`imports/${imp.id}/confirmer`, { titre: "Repères synthétiques" });
  const { rows: [reperes] } = await sql.query("SELECT id, version_id, titre FROM geodata_couches WHERE id = $1", [coucheId]);
  await poster("zones", { nom: "Zone d'essai", nature: "zone", geometrie: { type: "Polygon", coordinates: [[[-8.8, 30.1], [-8.6, 30.1], [-8.6, 30.3], [-8.8, 30.3], [-8.8, 30.1]]] } });
  const vide = await poster("cartes", { nom: "Amorce" });
  const { composition } = await lire(await contexte.request.get(`${api}/cartes/${vide.id}`), 200);
  const calque = (c, style) => ({ coucheId: c.id, versionId: c.version_id, visible: true, opacite: 0.8, style, filtre: null });
  const creer = (nom, couches, fond = "neutre") => poster("cartes", { nom, composition: { ...composition, fond, camera: { ...composition.camera, lon: -8.7, lat: 30.2, zoom: 9 }, couches } });
  const vecteurs = [calque(unites, { mode: "simple", couleur: "#5b6fb3" }), calque(reperes, { mode: "simple", couleur: "#b5485d" })];
  const carte = await creer("Carte d'essai", vecteurs);
  const mixte = await creer("Carte avec grille", [calque(raster, { mode: "raster", palette: raster.style_defaut?.palette ?? "jaune-rouge" }), ...vecteurs]);

  const ouvrir = async (langue, largeur, idCarte) => {
    const page = await contexte.newPage();
    await page.setViewportSize({ width: largeur, height: largeur < 600 ? 844 : 900 });
    await page.addInitScript(([l, c]) => { localStorage.setItem("fadi.langue", l); localStorage.setItem("geodata.derniere-carte", c); }, [langue, idCarte]);
    page.erreurs = [];
    page.on("pageerror", (e) => page.erreurs.push(e.message));
    await page.goto(`${base.origin}/geodata/`);
    await page.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
    await page.locator("[data-gd-menu]").click();
    await page.locator("[data-gd-volet='export']").click();
    await page.locator("[data-gd-export-format='png']").waitFor();
    await page.locator("[data-gd-export] option[value='vue']").filter({ hasText: "×" }).waitFor({ state: "attached" });
    return page;
  };
  const capturer = async (page, nom) => { const v = page.locator(".gd-volet"); await v.screenshot({ path: join(OUT, `${nom}.png`) }); };
  const telecharger = async (page, nom) => {
    const attendu = page.waitForEvent("download", { timeout: 60_000 });
    await page.locator("[data-gd-exporter]").click();
    const f = await attendu, chemin = join(OUT, nom);
    await f.saveAs(chemin);
    await page.locator("[data-gd-export-ok]").waitFor();
    return readFileSync(chemin);
  };
  const taillePng = (o) => { assert.equal(o.subarray(1, 4).toString(), "PNG"); return [o.readUInt32BE(16), o.readUInt32BE(20)]; };

  // --- GEO-105 : taille de l'image ---
  const page = await ouvrir("fr", 1280, carte.id);
  await capturer(page, "fr-1280-png-vue");
  const vue = await page.locator(".maplibregl-canvas").evaluate((c) => [c.width, c.height, c.clientWidth, c.clientHeight]);
  const parVue = taillePng(await telecharger(page, "vue.png"));
  assert.ok(parVue[0] > vue[0] && parVue[1] > vue[1]);
  ok("PNG à la taille de la vue, légende autour", parVue.join(" × "));
  for (const [i, attendu] of [[1920, 1080], [2560, 1440], [3840, 2160]].entries()) {
    await page.locator("[data-gd-export-taille]").selectOption(String(i));
    assert.deepEqual(taillePng(await telecharger(page, `taille-${attendu[0]}.png`)), attendu);
  }
  await capturer(page, "fr-1280-png-ok");
  ok("PNG 1 920 × 1 080, 2 560 × 1 440 et 3 840 × 2 160 : tailles lues dans les fichiers");
  assert.deepEqual(await page.locator(".maplibregl-canvas").evaluate((c) => [c.width, c.height, c.clientWidth, c.clientHeight]), vue);
  ok("la carte reprend sa taille à l'écran");
  await page.locator("[data-gd-export-taille]").selectOption("autre");
  await page.locator("[data-gd-export-cote='largeur']").fill("700");
  await page.locator("[data-gd-export-cote='hauteur']").fill("100");
  await page.locator("[data-gd-export-bloque]").waitFor();
  assert.equal(await page.locator("[data-gd-exporter]").isDisabled(), true);
  assert.match(await page.locator("[data-gd-export-bloque]").innerText(), /480 à 8\s000 pixels/);
  // Légende plus haute que l'image : refus au-dessus du bouton, hauteur suffisante choisie d'un clic.
  const nombreuses = [];
  for (let i = 1; i <= 9; i++) {
    const x = -9 + i * 0.05;
    const un = await poster("imports", { requestId: `e64-${run}-couche-${i}`, nomFichier: `couche-${i}.geojson`, contenu: JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { code: "A", nom: "A" }, geometry: { type: "Polygon", coordinates: [[[x, 30.1], [x + 0.03, 30.1], [x + 0.03, 30.3], [x, 30.3], [x, 30.1]]] } }] }) });
    const { coucheId: id } = await poster(`imports/${un.id}/confirmer`, { titre: `Couche synthétique ${i}` });
    nombreuses.push(calque((await sql.query("SELECT id, version_id FROM geodata_couches WHERE id = $1", [id])).rows[0], { mode: "simple", couleur: "#1a6b70" }));
  }
  const longue = await creer("Carte à longue légende", nombreuses);
  await page.close();
  const l = await ouvrir("fr", 1280, longue.id);
  await l.locator("[data-gd-export-taille]").selectOption("autre");
  await l.locator("[data-gd-export-cote='largeur']").fill("2400");
  await l.locator("[data-gd-export-cote='hauteur']").fill("480");
  await l.locator("[data-gd-export-hauteur]").waitFor();
  {
    const bloc = await l.locator("[data-gd-export-bloque]").boundingBox(), bouton = await l.locator("[data-gd-exporter]").boundingBox();
    assert.ok(bloc.y + bloc.height <= bouton.y, "le refus se lit au-dessus du bouton");
    await capturer(l, "fr-1280-png-refus");
    await l.locator("[data-gd-export-hauteur]").click();
    const h = Number(await l.locator("[data-gd-export-cote='hauteur']").inputValue());
    assert.equal(await l.locator("[data-gd-export-bloque]").count(), 0);
    assert.deepEqual(taillePng(await telecharger(l, "legende.png")), [2400, h]);
    ok("légende trop haute : refus avant l'export, hauteur proposée d'un clic", `2400 × ${h}`);
  }
  assert.deepEqual(l.erreurs, []);
  await l.close();

  // --- GEO-107 et GEO-108 : feuilles ---
  const f = await ouvrir("fr", 1280, carte.id);
  for (const [format, papier, orientation, page_] of [["svg", "A4", "paysage", [297, 210]], ["pdf", "A3", "portrait", [297, 420]], ["pdf", "A4", "paysage", [297, 210]]]) {
    await f.locator(`[data-gd-export-format='${format}']`).check();
    await f.locator("[data-gd-export-papier]").selectOption(papier);
    await f.locator("[data-gd-export-orientation]").selectOption(orientation);
    const attente = f.waitForResponse((r) => r.url().endsWith("/exports") && r.request().method() === "POST");
    const octets = await telecharger(f, `feuille-${papier}-${orientation}.${format}`);
    const { feuille } = await (await attente).json();
    const texte = octets.toString("latin1");
    let mm;
    if (format === "svg") {
      assert.match(texte, new RegExp(`<svg[^>]*width="${page_[0]}mm"[^>]*height="${page_[1]}mm"`));
      const lus = await f.evaluate(([svg, id]) => {
        const d = new DOMParser().parseFromString(svg, "image/svg+xml");
        if (d.querySelector("parsererror")) return null;
        return [...d.querySelectorAll(`#calque-${id} circle`)].map((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))]);
      }, [octets.toString("utf8"), reperes.id]);
      assert.equal(lus?.length, 4, "quatre repères dans leur groupe");
      mm = lus;
      const ecart = await ecartMesure(mm, REPERES, feuille.echelle);
      assert.ok(ecart < 0.001, `écart ${ecart}`);
      ok(`SVG ${papier} ${orientation} : ${page_.join(" × ")} mm, 1:${feuille.echelle}`, `écart mesuré entre les repères ${(ecart * 100).toFixed(4)} %, annoncé ${(feuille.ecart * 100).toFixed(4)} %`);
    } else {
      const boite = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(texte);
      assert.ok(Math.abs(Number(boite[1]) * 25.4 / 72 - page_[0]) < 0.01 && Math.abs(Number(boite[2]) * 25.4 / 72 - page_[1]) < 0.01, boite[0]);
      assert.ok(texte.includes("/FontFile2"), "police incorporée");
      // Quatre repères dessinés en disques : centre de chacun, relu dans le contenu de la page.
      const disques = [...texte.slice(0, texte.indexOf("/CadrePlan")).matchAll(/^(?:.* w )?((?:-?[\d.]+ -?[\d.]+ [ml] ){23}-?[\d.]+ -?[\d.]+ l) h B$/gm)].map(([, d]) => {
        const n = d.replace(/[ml]/g, "").trim().split(/\s+/).map(Number);
        return [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2)].map((v) => v.reduce((s, x) => s + x, 0) / v.length);
      });
      assert.equal(disques.length, 4, "quatre repères dans la page");
      const ecart = await ecartMesure(disques, REPERES, feuille.echelle);
      assert.ok(ecart < 0.001, `écart ${ecart}`);
      ok(`PDF ${papier} ${orientation} : ${page_.join(" × ")} mm, police incorporée, 1:${feuille.echelle}`, `écart mesuré entre les repères ${(ecart * 100).toFixed(4)} %, annoncé ${(feuille.ecart * 100).toFixed(4)} %`);
    }
    assert.match(await f.locator("[data-gd-export-ecart]").innerText(), /^Écart d'échelle mesuré dans le fichier : /);
    await capturer(f, `fr-1280-${format}-${papier}-ok`);
  }
  assert.deepEqual(f.erreurs, []);
  await f.close();

  // --- Couche matricielle : nommée avant l'export, refusée aussi par le serveur ---
  const r = await ouvrir("en", 390, mixte.id);
  await r.locator("[data-gd-export-format='svg']").check();
  const avis = await r.locator("[data-gd-export-bloque]").innerText();
  assert.ok(avis.includes(raster.titre) && /raster layer/i.test(avis), avis);
  assert.equal(await r.locator("[data-gd-exporter]").isDisabled(), true);
  assert.equal(await r.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, "aucun débordement à 390 px");
  await r.locator("[data-gd-exporter]").scrollIntoViewIfNeeded();
  await capturer(r, "en-390-matricielle");
  await r.close();
  const refus = await poster("exports", { carteId: mixte.id, revisionAttendue: mixte.revision ?? 1, feuille: { format: "svg", papier: "A4", orientation: "paysage", langue: "fr", echelle: 500000, vue: [-9, 30, -8.4, 30.4] } });
  assert.equal(refus.etat, "refuse"); assert.equal(refus.feuille, null); assert.equal(refus.refus[0].titre, raster.titre);
  ok("couche matricielle nommée avant l'export, et refusée par le serveur", raster.titre);
  const e = await ouvrir("en", 390, carte.id);
  await e.locator("[data-gd-export-format='pdf']").check();
  await capturer(e, "en-390-pdf");
  await telecharger(e, "feuille-en.pdf");
  assert.match(await e.locator("[data-gd-export-ecart]").innerText(), /^Scale deviation measured in the file: .*%\.$/);
  const residus = (await e.locator("[data-gd-export] .gd-export, [data-gd-export-ok] > p:not([translate])").allInnerTexts()).join("\n");
  assert.ok(!/[éèêà]|feuille|échelle|taille/i.test(residus), residus);
  await capturer(e, "en-390-pdf-ok");
  ok("volet anglais à 390 px");
  assert.deepEqual(e.erreurs, []);
} finally {
  await navigateur.close();
  await sql.end();
}
