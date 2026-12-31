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
/** Centres des repères dessinés en disques dans la page d'un PDF, relus dans son contenu. */
const disquesPdf = (texte) => [...texte.slice(0, texte.indexOf("/CadrePlan")).matchAll(/^(?:.* w )?((?:-?[\d.]+ -?[\d.]+ [ml] ){23}-?[\d.]+ -?[\d.]+ l) h B$/gm)].map(([, d]) => {
  const n = d.replace(/[ml]/g, "").trim().split(/\s+/).map(Number);
  return [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2)].map((v) => v.reduce((s, x) => s + x, 0) / v.length);
});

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
    await page.addInitScript((l) => { localStorage.setItem("fadi.langue", l); }, langue);
    page.erreurs = [];
    page.on("pageerror", (e) => page.erreurs.push(e.message));
    await page.goto(`${base.origin}/geodata/#${new URLSearchParams({ carte: idCarte })}`);
    await page.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
    await page.locator("[data-gd-menu]").click();
    await page.locator("[data-gd-volet='export']").click();
    await page.locator("[data-gd-export-format='png']").waitFor();
    await page.locator("[data-gd-export] option[value='vue']").filter({ hasText: /\d\s+x\s+\d/ }).waitFor({ state: "attached" });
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
      const disques = disquesPdf(texte);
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

  // --- Au 1:100, la plus grande échelle : l'écart entre les objets reste sous celui que la feuille annonce ---
  const PRES = [];
  for (const [az, m] of [[0, 0], [0.7, 8], [2.3, 8], [3.9, 8], [5.6, 8]]) PRES.push((({ x, y }) => [x, y])((await sql.query("SELECT ST_X(p) AS x, ST_Y(p) AS y FROM (SELECT ST_Project(ST_SetSRID(ST_MakePoint(-8.7, 30.2), 4326)::geography, $1::float8, $2::float8)::geometry AS p) q", [m, az])).rows[0]));
  const importer = async (nomFichier, titre, points) => {
    const un = await poster("imports", { requestId: `e64-${run}-${points.length}-${nomFichier.length}`, nomFichier, contenu: JSON.stringify({ type: "FeatureCollection", features: points.map((coordinates, i) => ({ type: "Feature", properties: { code: `P${i + 1}`, nom: `P${i + 1}` }, geometry: { type: "Point", coordinates } })) }) });
    const { coucheId: id } = await poster(`imports/${un.id}/confirmer`, { titre });
    return (await sql.query("SELECT id, version_id FROM geodata_couches WHERE id = $1", [id])).rows[0];
  };
  const pres = await importer("reperes-proches.geojson", "Repères proches", PRES);
  const detail = await creer("Détail", [calque(pres, { mode: "simple", couleur: "#b5485d" })]);
  for (const format of ["svg", "pdf"]) {
    const { feuille } = await poster("exports", { carteId: detail.id, revisionAttendue: detail.revision ?? 1, feuille: { format, papier: "A4", orientation: "paysage", langue: "fr", echelle: 100, vue: [-8.7001, 30.1999, -8.6999, 30.2001] } });
    const texte = Buffer.from(feuille.contenu, "base64").toString("latin1");
    const mm = format === "svg" ? [...texte.slice(texte.indexOf(`id="calque-${pres.id}"`), texte.indexOf('id="cadre-plan"')).matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].slice(0, 5).map((c) => [Number(c[1]), Number(c[2])]) : disquesPdf(texte);
    assert.equal(mm.length, 5, "cinq repères au 1:100");
    const ecart = await ecartMesure(mm, PRES, 100);
    assert.ok(ecart < 0.0001, `écart au 1:100 : ${ecart}`);
    ok(`${format.toUpperCase()} au 1:100 : écart entre les objets sous 0,01 %`, `${(ecart * 100).toFixed(5)} %`);
  }

  // --- Crédit et titre en arabe : le PDF les porte en image nette, ou le navigateur refuse. Jamais de carrés ---
  const arabe = await importer("طرق المدينة.geojson", "الطرق الرئيسية", REPERES);
  const carteArabe = await creer("خريطة المدينة", [calque(arabe, { mode: "simple", couleur: "#1a6b70" })]);
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const a = await ouvrir(langue, largeur, carteArabe.id);
    await a.locator("[data-gd-export-format='pdf']").check();
    // L'appareil sait-il dessiner ces lettres ? Un point de code jamais attribué donne le dessin d'un caractère absent.
    const dessinable = await a.evaluate(() => {
      const c = Object.assign(document.createElement("canvas"), { width: 60, height: 60 }).getContext("2d");
      c.font = "30px Arial, sans-serif";
      const vu = (s) => { c.clearRect(0, 0, 60, 60); c.fillText(s, 10, 40); return c.canvas.toDataURL(); };
      return [..."خريطة"].every((l) => vu(l) !== vu("\u0378"));
    });
    if (dessinable) {
      const texte = (await telecharger(a, `feuille-arabe-${langue}.pdf`)).toString("latin1");
      const images = [...texte.matchAll(/\/Subtype \/Image \/ImageMask true \/BitsPerComponent 1 \/Width (\d+) \/Height (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      assert.ok(images.length >= 3, `titre, légende et crédit en images : ${images.length}`);
      assert.ok(images.every(([l, h]) => l > 200 && h > 60), "images nettes (1 200 points par pouce)");
      assert.ok(!/<0000>|<(?:[0-9A-F]{4})*0000(?:[0-9A-F]{4})*> Tj/.test(texte.replace(/<0000> <FFFF>/, "")), "aucun caractère sans dessin");
      assert.ok(texte.includes("/ActualText <FEFF" + [..."خريطة"].map((l) => l.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")).join("")), "texte copiable");
      ok(`PDF ${langue} : textes arabes en images nettes`, `${images.length} lignes`);
    } else {
      await a.locator("[data-gd-exporter]").click();
      const alerte = await a.locator("[role='alert'].gd-alerte").innerText();
      assert.match(alerte, langue === "fr" ? /n'a pas de police/ : /has no font/);
      ok(`PDF ${langue} : cet appareil n'a pas de police arabe, l'export est refusé avec sa raison`);
    }
    await capturer(a, `${langue}-${largeur}-arabe`);
    assert.deepEqual(a.erreurs, []);
    await a.close();
  }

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
  await e.close();

  // --- Site privé actif (SU-3) : export permis, et rien du site dans le SVG, le PDF ni le PNG ---
  // Deux sites voisins, de tailles différentes, chacun cadré par sa carte : si les fichiers sont identiques à leurs
  // identifiants près, aucun ne dit lequel était actif. Une zone reprend chaque fois le contour du site.
  const NOM_SITE = "Site confidentiel témoin", NOM_ZONE = "Zone reprise du site";
  const effacer = (chemin) => contexte.request.delete(`${api}/${chemin}`, { headers }).then((x) => assert.ok(x.ok(), `${chemin} : ${x.status()}`));
  const essayer = async ([lon, lat], demi, zoom) => {
    const anneau = [[-1, -1], [1, -1], [1, 0.4], [0.2, 1], [-1, 1], [-1, -1]].map(([x, y]) => [Number((lon + x * demi).toFixed(7)), Number((lat + y * demi).toFixed(7))]);
    const c = await poster("cartes", { nom: "Carte autour du site", composition: { ...composition, fond: "neutre", camera: { ...composition.camera, lon, lat, zoom }, couches: [...vecteurs, calque(pres, { mode: "simple", couleur: "#b5485d" })] } });
    const vue = [lon - demi * 2, lat - demi * 2, lon + demi * 2, lat + demi * 2];
    const feuille = { format: "svg", papier: "A4", orientation: "paysage", langue: "fr", echelle: 25000, vue };
    const lire64 = (contenu) => Buffer.from(contenu, "base64").toString("utf8");
    const dessinDe = (contenu) => lire64(contenu).replace(/<metadata>[\s\S]*?<\/metadata>/, "").replace(/gdexp_[A-Za-z0-9-]+/g, "DECISION");
    const sansSite = await poster("exports", { carteId: c.id, revisionAttendue: c.revision ?? 1, feuille });
    assert.equal(sansSite.sitePrive, undefined);
    assert.ok(!lire64(sansSite.feuille.contenu).includes("centre&quot;") && !lire64(sansSite.feuille.contenu).includes('"centre"'), "le centre de la vue n'est jamais écrit dans le fichier");
    const site = await poster("sites", { nom: NOM_SITE, origine: "dessin", geometrie: { repere: "geographic", type: "Polygon", coordinates: [anneau] } });
    const idSite = (site.site ?? site).id;
    await lire(await contexte.request.post(`${api}/sites/${idSite}/activer`, { headers, data: {} }), 200);
    const zone = await poster("zones", { nom: NOM_ZONE, nature: "zone", geometrie: { type: "Polygon", coordinates: [anneau] } });
    const avec = await poster("exports", { carteId: c.id, revisionAttendue: c.revision ?? 1, feuille });
    assert.equal(avec.etat, "autorise", "l'export reste permis");
    assert.deepEqual(avec.sitePrive, { zonesMasquees: [zone.id] });
    assert.notEqual(dessinDe(avec.feuille.contenu), dessinDe(sansSite.feuille.contenu), "la feuille n'est plus cadrée sur le site");
    for (const corps of [{}, { feuille }]) {
      const filtre = await poster("exports", { carteId: c.id, revisionAttendue: c.revision ?? 1, zoneFiltre: zone.id, ...corps });
      assert.equal(filtre.etat, "refuse", "un filtre qui suit le site est refusé");
      assert.match(filtre.refus[0].motif, /même étendue que votre site privé/);
    }
    const s = await ouvrir("fr", 1280, c.id);
    await s.locator("[data-gd-export-site]").waitFor();
    const camera = () => s.locator(".maplibregl-canvas").evaluate(() => location.hash);
    const avant = await camera();
    const sorties = {};
    for (const [format, taille] of [["png", null], ["png", "0"], ["svg", null], ["pdf", null]]) {
      await s.locator(`[data-gd-export-format='${format}']`).check();
      if (taille) await s.locator("[data-gd-export-taille]").selectOption(taille);
      sorties[format + (taille ?? "")] = await telecharger(s, `site-${format}${taille ?? ""}-${demi}.${format}`);
      assert.match(await s.locator("[data-gd-export-site-masque]").innerText(), /Site privé masqué.*Une zone d'étude de même étendue/s);
    }
    await capturer(s, "fr-1280-site-masque");
    assert.equal(await camera(), avant, "la vue de la personne est rendue");
    const fiche = await (await contexte.request.get(base.origin + (await s.locator("[data-gd-export-ok] a").getAttribute("href")))).text();
    // Texte, nom, identifiants et sommets : dans les fichiers et dans la fiche de sources.
    const interdits = [NOM_SITE, NOM_ZONE, idSite, zone.id, ...anneau.flat().map(String)];
    for (const [nom, contenu] of [["svg", sorties.svg.toString("utf8")], ["pdf", sorties.pdf.toString("latin1")], ["png", sorties.png.toString("latin1")], ["png0", sorties.png0.toString("latin1")], ["fiche", fiche]])
      for (const mot of interdits) {
        const utf16 = [...mot].map((l) => l.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")).join("");
        assert.ok(!contenu.includes(mot) && !contenu.includes(utf16), `${nom} contient ${mot}`);
      }
    // Image : la partie carte seule, relue pixel par pixel ; aucune teinte du site ni de la zone.
    const carteVue = async (o, sousEmpreinte) => s.evaluate(async ([b64, vueSeule]) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const toile = document.querySelector(".maplibregl-canvas");
      const l = vueSeule ? toile.width : Math.round(img.width * 0.6), h = vueSeule ? toile.height : Math.round(img.height * 0.8);
      const g = Object.assign(document.createElement("canvas"), { width: l, height: h }).getContext("2d");
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, l, h).data;
      let teintes = 0, reperes = 0;
      for (let i = 0; i < d.length; i += 4) for (const [r, v, b] of [[0x7b, 0x3f, 0xa0], [0xc7, 0x7b, 0x35]]) if (Math.abs(d[i] - r) + Math.abs(d[i + 1] - v) + Math.abs(d[i + 2] - b) < 24) teintes++;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0xb5) + Math.abs(d[i + 1] - 0x48) + Math.abs(d[i + 2] - 0x5d) < 60) reperes++;
      const e = await crypto.subtle.digest("SHA-256", d);
      return { teintes, reperes, empreinte: [...new Uint8Array(e)].map((x) => x.toString(16).padStart(2, "0")).join("") };
    }, [o.toString("base64"), sousEmpreinte]);
    const images = [await carteVue(sorties.png, true), await carteVue(sorties.png0, false)];
    // Les repères proches sont dessinés : un décalage de la vue d'un seul pixel changerait l'image.
    for (const i of images) assert.ok(i.reperes > 20, `repères dans l'image : ${i.reperes}`);
    for (const i of images) assert.equal(i.teintes, 0, "ni contour du site ni zone de même étendue dans l'image");
    assert.deepEqual(s.erreurs, []);
    await s.close();
    for (const [langue, largeur] of [["en", 390], ["en", 1280], ["fr", 390]]) {
      const p = await ouvrir(langue, largeur, c.id);
      assert.match(await p.locator("[data-gd-export-site]").innerText(), langue === "en" ? /^Your active private site/ : /^Votre site privé actif/);
      await capturer(p, `${langue}-${largeur}-site-actif`);
      await p.close();
    }
    await poster(`zones/${zone.id}/archiver`, {}, 200);
    await effacer(`sites/${idSite}`);
    const neutre = (o) => o.toString("latin1").replaceAll(c.id, "CARTE").replace(/gdexp_[A-Za-z0-9-]+/g, "DECISION");
    return { svg: neutre(sorties.svg), pdf: neutre(sorties.pdf), images: images.map((i) => i.empreinte) };
  };
  const un = await essayer([-8.70137, 30.20211], 0.0061, 13.62), deux = await essayer([-8.70131, 30.20206], 0.0057, 13.71);
  assert.equal(un.svg, deux.svg, "SVG : même fichier pour deux sites voisins");
  assert.equal(un.pdf, deux.pdf, "PDF : même fichier pour deux sites voisins");
  assert.deepEqual(un.images, deux.images, "PNG : même image pour deux sites voisins");
  ok("site privé actif : export permis, mêmes SVG, PDF et PNG pour deux sites voisins, avis donné, vue rendue");
} finally {
  await navigateur.close();
  await sql.end();
}
