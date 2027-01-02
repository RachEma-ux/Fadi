/**
 * Styles et vues de la carte : trait et hachures (GEO-048), galerie des styles (GEO-050), partage avec l'accord de l'auteur
 * (GEO-051), bandes d'altitude (GEO-055), pose et miniature d'une vue (GEO-128), à 1 280 px en français et 390 px en anglais.
 *
 * Chaque ligne « constat » est la preuve citée par docs/workstreams/geodata/V01-MATRICE-CLOTURE.tsv (C03, C05, C06, T03, K01).
 * Serveur, base et navigateur réels, deux comptes jetables. Seuls les services du relief sont interceptés, avec un plan
 * synthétique « test seulement » coloré par le module du serveur (`couleurBande`). Base jetable uniquement.
 *   FADI_RECETTE_JETABLE=oui BASE_URL=… node --import tsx apps/web/e2e/geodata-styles-vues.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE, couleurBande, lireBandes } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base), "Base jetable locale obligatoire");
const captures = process.env.OUT ?? null;
if (captures) mkdirSync(captures, { recursive: true });
const photo = async (page, nom) => { if (captures) await page.screenshot({ path: `${captures}/${nom}.png` }); };
const ligne = (id, verdict, texte) => console.log(`✓ ${id} ${verdict} : ${texte}`);

const LIEU = [7, 47];
const carre = (d) => ({ type: "Polygon", coordinates: [[[7 - d, 47 - d], [7 + d, 47 - d], [7 + d, 47 + d], [7 - d, 47 + d], [7 - d, 47 - d]]] });
const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }));
const erreurs = [];

async function ouvrirCompte(prefixe, viewport, langue) {
  const contexte = await browser.newContext({ acceptDownloads: true, viewport, deviceScaleFactor: captures ? 2 : 1 });
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await contexte.newPage();
  page.on("pageerror", (e) => erreurs.push(`${prefixe} : ${e.message}`));
  assert.equal((await inscrireAvecContexte(page.request, base, { email: `${prefixe}-${randomUUID()}@example.com`, password: "styles-" + randomUUID() })).status, 201);
  const appel = async (methode, chemin, data, attendu = 200) => {
    const r = await page.request.fetch(`${base}/geodata/api/${chemin}`, { method: methode, headers: { origin: base }, ...(data === undefined ? {} : { data }) });
    const texte = await r.text();
    assert.equal(r.status(), attendu, `${methode} ${chemin} ${texte.slice(0, 300)}`);
    return /json/.test(r.headers()["content-type"] ?? "") ? JSON.parse(texte) : texte;
  };
  return { page, appel };
}
/** Panneau d'un volet du menu, puis onglet du panneau de gauche. */
async function volet(p, v) {
  if (await p.locator(`[data-gd-volet-ouvert='${v}']`).count()) return;
  if (!(await p.locator("#gd-menu-liste").count())) await p.locator("[data-gd-menu]").click();
  if (!(await p.locator(`[data-gd-volet='${v}']`).isVisible())) await p.locator("[data-gd-menu-cartes]").click();
  await p.locator(`[data-gd-volet='${v}']`).click();
}
async function onglet(p, o) {
  if (!(await p.locator("[data-gd-panneau]").count())) await p.locator("[data-gd-donnees]").click();
  await p.locator(`[data-gd-onglet='${o}']`).click();
}
const deplier = async (section) => { if (!(await section.evaluate((d) => d.open))) await section.locator(":scope > summary").click(); };
/** Valeur d'un curseur ou d'une couleur, posée comme le ferait la personne : `input` pendant le geste, `change` à sa fin. */
const regler = (champ, valeur) => champ.evaluate((e, v) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, v);
  e.dispatchEvent(new Event("input", { bubbles: true }));
  e.dispatchEvent(new Event("change", { bubbles: true }));
}, String(valeur));
/** Couleurs lues dans l'image affichée, sur un carré de côté `cote` centré au point donné de la carte (0 à 1). */
async function couleurs(page, fx, fy, cote = 24) {
  const cadre = await page.locator("canvas.maplibregl-canvas").first().boundingBox();
  const clip = { x: Math.round(cadre.x + cadre.width * fx - cote / 2), y: Math.round(cadre.y + cadre.height * fy - cote / 2), width: cote, height: cote };
  const image = (await page.screenshot({ type: "png", clip })).toString("base64");
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
    const t = new OffscreenCanvas(img.width, img.height).getContext("2d");
    t.drawImage(img, 0, 0);
    const d = t.getImageData(0, 0, img.width, img.height).data, n = {};
    for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; n[k] = (n[k] ?? 0) + 1; }
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, image);
}
async function attendre(lire, juste, quoi) {
  let dernier;
  for (let i = 0; i < 60; i++) {
    dernier = await lire();
    if (juste(dernier)) return dernier;
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.fail(`${quoi} : ${JSON.stringify(dernier).slice(0, 400)}`);
}
const sansFond = { ...COMPOSITION_INITIALE, camera: { lon: LIEU[0], lat: LIEU[1], zoom: 13, cap: 0 } };

try {
  const a = await ouvrirCompte("styles-auteur", { width: 1280, height: 900 }, "fr");
  const recu = await a.appel("POST", "imports", { requestId: randomUUID(), nomFichier: "temoin.geojson", contenu: JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { code: "z" }, geometry: carre(0.012) }] }) }, 201);
  const k = await a.appel("POST", `imports/${recu.id}/confirmer`, { titre: "Couche témoin" }, 201);
  const couche = { coucheId: k.coucheId, versionId: k.versionId, visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#3366cc" } };
  const carte = await a.appel("POST", "cartes", { nom: "Carte témoin", composition: { ...sansFond, couches: [couche] } }, 201);
  const lireCarte = () => a.appel("GET", `cartes/${carte.id}`);

  // GEO-048 : remplissage, trait, épaisseur et hachures changés séparément, peints, enregistrés, relus.
  await a.page.goto(`${base}/geodata#carte=${carte.id}`);
  await a.page.locator("canvas.maplibregl-canvas").first().waitFor();
  await onglet(a.page, "couches");
  const active = a.page.locator(`[data-gd-couche-active='${k.coucheId}']`);
  await active.waitFor();
  const trait = active.locator("[data-gd-trait]"), galerie = active.locator("[data-gd-styles]");
  await attendre(() => couleurs(a.page, 0.5, 0.5), (c) => c.length === 1 && c[0] === "51,102,204", "remplissage uni");
  await deplier(trait);
  await trait.locator("[data-gd-hachures-choix='obliques']").check();
  await regler(trait.locator("[data-gd-trait-couleur]"), "#101010");
  await regler(trait.locator("[data-gd-trait-epaisseur]"), "3.5");
  const peintes = await attendre(() => couleurs(a.page, 0.5, 0.5), (c) => c.includes("51,102,204") && c.some((x) => x.split(",").every((n) => Number(n) < 60)), "hachures sur le remplissage");
  assert.ok(peintes.length > 1);
  await photo(a.page, "fr-1280-trait-hachures");
  await a.page.locator("[data-gd-mini-enregistrer]").click();
  const attendu = { trait: "#101010", epaisseur: 3.5, hachures: "obliques" };
  await attendre(lireCarte, (c) => c.revision > 1, "enregistrement de la carte");
  assert.deepEqual((await lireCarte()).composition.couches[0], { ...couche, dessin: attendu });
  await a.page.reload();
  await attendre(() => couleurs(a.page, 0.5, 0.5), (c) => c.includes("51,102,204") && c.length > 1, "hachures relues");
  ligne("C03", "constat", "trait, épaisseur et hachures réglés à part du remplissage, peints et relus sans perte");

  // GEO-050 : deux styles gardés, renommés, cherchés, triés ; la page rechargée rend la même galerie.
  await onglet(a.page, "couches");
  await deplier(galerie);
  const garder = async (nom) => {
    await galerie.locator("[data-gd-style-garder]").click();
    await galerie.locator("[data-gd-style-saisie] [data-gd-style-nom]").fill(nom);
    await galerie.locator("[data-gd-style-saisie] [data-gd-style-valider]").click();
    await galerie.locator("[data-gd-style] strong", { hasText: nom }).waitFor();
  };
  const noms = () => galerie.locator("[data-gd-style] strong").allTextContents();
  await garder("Zones humides");
  await garder("Bâti ancien");
  assert.deepEqual(await noms(), ["Bâti ancien", "Zones humides"]);
  await galerie.locator("[data-gd-style]", { hasText: "Zones humides" }).locator("[data-gd-style-renommer]").click();
  await galerie.locator("[data-gd-style] [data-gd-style-nom]").fill("Zones humides 2");
  await galerie.locator("[data-gd-style] [data-gd-style-valider]").click();
  await attendre(noms, (n) => n[0] === "Zones humides 2", "le style renommé passe en tête");
  assert.equal(await galerie.locator("[data-gd-style]").first().getAttribute("data-gd-style-revision"), "2");
  await galerie.locator("[data-gd-style-tri]").selectOption("nom");
  await attendre(noms, (n) => n.join("|") === "Bâti ancien|Zones humides 2", "tri par nom");
  await galerie.locator("[data-gd-style-recherche]").fill("humid");
  await attendre(noms, (n) => n.join("|") === "Zones humides 2", "recherche");
  await photo(a.page, "fr-1280-galerie");
  await galerie.locator("[data-gd-style-recherche]").fill("");
  await attendre(noms, (n) => n.length === 2, "recherche effacée");
  const prive = (await a.appel("GET", "styles?q=ancien")).miens[0], humide = (await a.appel("GET", "styles?q=humides")).miens[0];
  assert.deepEqual(humide.style, { schemaVersion: 1, couleur: "#3366cc", opacite: 1, dessin: attendu });
  ligne("C05", "constat", "deux styles gardés, version 2 après le renommage, recherche et tri");

  // GEO-051 : rien n'est partagé sans l'accord, qui dit ce qui part ; le second compte ne voit que ce style.
  const b = await ouvrirCompte("styles-lecteur", { width: 390, height: 844 }, "en");
  assert.deepEqual((await b.appel("GET", "styles")).partages, []);
  const fiche = galerie.locator(`[data-gd-style='${humide.id}']`);
  await fiche.locator("[data-gd-style-partager]").click();
  const accord = fiche.locator("[data-gd-style-accord]");
  assert.match(await accord.innerText(), /n'y mettez ni nom de personne, ni adresse/);
  assert.match(await accord.innerText(), /leurs miniatures et votre nom/);
  assert.deepEqual((await b.appel("GET", "styles")).partages, [], "ouvrir la question ne partage rien");
  await photo(a.page, "fr-1280-accord-partage");
  await fiche.locator("[data-gd-style-partager-oui]").click();
  await fiche.locator("[data-gd-style-arreter]").waitFor();
  const partages = (await b.appel("GET", "styles")).partages;
  assert.deepEqual(partages.map((s) => s.id), [humide.id]);
  assert.deepEqual(Object.keys(partages[0]).sort(), ["id", "mien", "modifieLe", "nom", "partageLe", "revision", "style"], "l'auteur n'est jamais indiqué");
  await b.appel("GET", `styles/${prive.id}`, undefined, 404);
  await b.appel("PATCH", `styles/${humide.id}`, { revisionAttendue: partages[0].revision, partage: false }, 404);
  await b.appel("DELETE", `styles/${humide.id}`, undefined, 404);

  // Le lien, ouvert par l'autre compte au téléphone et en anglais : ce style, sans la carte ni la couche de l'auteur.
  await b.page.goto(`${base}/geodata?style=${humide.id}`);
  const lien = b.page.locator("[data-gd-style-lien-ouvert]");
  await lien.locator("strong", { hasText: "Zones humides 2" }).waitFor();
  assert.match(await lien.innerText(), /Style received through a link/);
  assert.ok(!/Carte témoin|Couche témoin|Bâti ancien/.test(await b.page.locator("body").innerText()), "rien d'autre de l'auteur");
  await photo(b.page, "en-390-lien");
  await lien.locator("[data-gd-lien-copier]").click();
  await attendre(() => b.appel("GET", "styles"), (s) => s.miens.length === 1 && s.miens[0].partageLe === null, "copie privée");
  await b.page.goto(`${base}/geodata?style=${prive.id}`);
  await lien.getByRole("alert").filter({ hasText: "does not exist or is no longer shared" }).waitFor();
  // Une panne n'est pas dite comme un partage arrêté : elle se réessaie.
  await b.page.route(`**/geodata/api/styles/${humide.id}`, (route) => route.fulfill({ status: 503, json: { error: "indisponible", message: "Service témoin arrêté." } }));
  await b.page.goto(`${base}/geodata?style=${humide.id}`);
  await lien.getByRole("alert").filter({ hasText: "Service témoin arrêté." }).waitFor();
  await b.page.unroute(`**/geodata/api/styles/${humide.id}`);
  await lien.locator("[data-gd-style-lien-relire]").click();
  await lien.locator("strong", { hasText: "Zones humides 2" }).waitFor();
  await fiche.locator("[data-gd-style-arreter]").click();
  await fiche.locator("[data-gd-style-partager]").waitFor();
  await b.appel("GET", `styles/${humide.id}`, undefined, 404);
  assert.deepEqual((await b.appel("GET", "styles")).partages, []);
  ligne("C06", "constat", "partage après accord, lien ouvert par un second compte, style privé jamais révélé, arrêt immédiat");

  // Le même panneau au téléphone, sur une couche du second compte : le style copié s'applique.
  {
    const r = await b.appel("POST", "imports", { requestId: randomUUID(), nomFichier: "b.geojson", contenu: JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { code: "y" }, geometry: carre(0.012) }] }) }, 201);
    const kb = await b.appel("POST", `imports/${r.id}/confirmer`, { titre: "Couche du lecteur" }, 201);
    const cb = await b.appel("POST", "cartes", { nom: "Carte du lecteur", composition: { ...sansFond, couches: [{ ...couche, ...kb, titre: undefined, style: { mode: "simple", couleur: "#aa3300" }, coucheId: kb.coucheId, versionId: kb.versionId }] } }, 201);
    await b.page.goto(`${base}/geodata#carte=${cb.id}`);
    await onglet(b.page, "couches");
    const galerieB = b.page.locator("[data-gd-styles]");
    await deplier(galerieB);
    await galerieB.locator("[data-gd-style-appliquer]").first().click();
    await photo(b.page, "en-390-galerie");
    // Retrait par un administrateur : droits joués contre la base par `geodata-styles.test.ts` ; ici, l'écran seul.
    const temoin = { id: randomUUID(), nom: "Témoin partagé", style: humide.style, revision: 1, modifieLe: "2026-12-25T10:00:00.000Z", mien: false, partageLe: "2026-12-25T10:00:00.000Z" };
    let partages = [temoin], coupes = true;
    const retraits = [];
    await b.page.route(/\/geodata\/api\/styles(\/|\?)/, (route) => {
      if (route.request().method() !== "DELETE") return route.fulfill({ json: { miens: [{ ...temoin, id: randomUUID(), nom: "Retiré", mien: true, partageLe: null, retireLe: temoin.partageLe }], partages, limite: 200, partagesCoupes: coupes, moderation: true } });
      retraits.push(new URL(route.request().url()).pathname);
      partages = []; coupes = false;
      return route.fulfill({ status: 204 });
    });
    await galerieB.locator("[data-gd-style-recherche]").fill("t");
    await galerieB.locator("[data-gd-style-retire]").filter({ hasText: "can no longer be shared" }).waitFor();
    assert.equal(await galerieB.locator("[data-gd-style-partager]").count(), 0, "un partage retiré ne se propose plus");
    await galerieB.locator("[data-gd-styles-partages]").click();
    assert.equal((await galerieB.locator("[data-gd-styles-partages]").innerText()).trim(), "Shared (more than 200)");
    await galerieB.locator("[data-gd-style-retirer]").click();
    await galerieB.getByRole("alert").filter({ hasText: "Withdraw this style from sharing?" }).waitFor();
    await photo(b.page, "en-390-retrait");
    assert.equal(retraits.length, 0, "rien ne part avant la confirmation");
    await galerieB.locator("[data-gd-style-retirer-oui]").click();
    await galerieB.locator(`[data-gd-style='${temoin.id}']`).waitFor({ state: "detached" });
    assert.deepEqual(retraits, [`/geodata/api/styles/${temoin.id}/partage`]);
    await b.page.unroute(/\/geodata\/api\/styles(\/|\?)/);
    await b.page.locator("[data-gd-fermer-panneau]").click();
    await b.page.locator("[data-gd-mini-enregistrer]").click();
    await attendre(() => b.appel("GET", `cartes/${cb.id}`), (c) => c.composition.couches[0].dessin?.hachures === "obliques" && c.composition.couches[0].style.couleur === "#3366cc", "style appliqué puis enregistré");
    const largeur = await b.page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(largeur <= 390, `débordement à 390 px : ${largeur}`);
    ligne("C06", "constat", "style copié, appliqué et enregistré au téléphone, sans débordement");
  }

  // GEO-128 : la pose et la projection se rouvrent exactement ; la miniature n'est lue que par son auteur.
  await volet(a.page, "cartes");
  await regler(a.page.locator("[data-gd-inclinaison]"), 45);
  await a.page.locator("[data-gd-globe]").check();
  await a.page.locator("[data-gd-creer-vue]").click();
  assert.match(await a.page.locator("[data-gd-formulaire-enregistrer]").innerText(), /ne part ni dans un partage, ni dans un lien/);
  await a.page.locator("[data-gd-nom-carte]").fill("Vue inclinée");
  await a.page.locator("[data-gd-enregistrer-sous]").click();
  const vue = await attendre(async () => (await a.appel("GET", "cartes")).cartes.find((c) => c.nom === "Vue inclinée"), Boolean, "vue enregistrée");
  const pose = (await a.appel("GET", `cartes/${vue.id}`)).composition.camera;
  assert.equal(pose.inclinaison, 45);
  assert.equal(pose.projection, "globe");
  assert.equal(vue.miniature, true);
  const vignette = a.page.locator(`[data-gd-carte='${vue.id}'] [data-gd-miniature]`);
  await vignette.scrollIntoViewIfNeeded();
  await attendre(() => vignette.evaluate((i) => i.naturalWidth), (l) => l > 50, "miniature affichée");
  await photo(a.page, "fr-1280-vues");
  await b.appel("GET", `cartes/${vue.id}/miniature`, undefined, 404);
  await b.appel("GET", `cartes/${vue.id}`, undefined, 404);
  // Le même lien de carte, ouvert par l'autre compte : ni la carte, ni la couche.
  await b.page.goto(`${base}/geodata#carte=${vue.id}`);
  await b.page.locator("canvas.maplibregl-canvas").first().waitFor();
  await b.page.waitForLoadState("networkidle");
  assert.ok(!/Vue inclinée|Couche témoin/.test(await b.page.locator("body").innerText()), "rien de la carte privée au second compte");
  await a.page.goto(`${base}/geodata#carte=${carte.id}`);
  await a.page.reload();
  await volet(a.page, "cartes");
  assert.equal(await a.page.locator("[data-gd-inclinaison]").inputValue(), "0", "l'autre carte reste à plat");
  await a.page.locator(`[data-gd-ouvrir-carte='${vue.id}']`).click();
  await attendre(() => a.page.locator("[data-gd-inclinaison]").inputValue(), (v) => v === "45", "inclinaison rendue");
  assert.equal(await a.page.locator("[data-gd-globe]").isChecked(), true);
  assert.deepEqual((await a.appel("GET", `cartes/${vue.id}`)).composition.camera, pose, "rouvrir ne change pas la vue");
  ligne("K01", "constat", "inclinaison et globe rouverts exactement, miniature lue par son auteur seul");

  // GEO-055 : relief synthétique, plan incliné d'ouest en est de 400 à 600 m ; tuiles colorées par le module du serveur.
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const png = (cote, pixel) => {
    const crc = (o) => { let c = 0xffffffff; for (const x of o) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const bloc = (type, data) => { const l = Buffer.alloc(4), t = Buffer.concat([Buffer.from(type), data]), s = Buffer.alloc(4); l.writeUInt32BE(data.length); s.writeUInt32BE(crc(t)); return Buffer.concat([l, t, s]); };
    const tete = Buffer.alloc(13); tete.writeUInt32BE(cote, 0); tete.writeUInt32BE(cote, 4); tete[8] = 8; tete[9] = 6;
    const lignes = Buffer.alloc(cote * (cote * 4 + 1));
    for (let y = 0; y < cote; y++) for (let x = 0; x < cote; x++) lignes.set(pixel(x), y * (cote * 4 + 1) + 1 + x * 4);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", tete), bloc("IDAT", deflateSync(lignes)), bloc("IEND", Buffer.alloc(0))]);
  };
  const altitude = (lon) => 500 + (lon - LIEU[0]) * 5000;
  let droitExport = "autorise";
  const jeu = () => ({ versionId: "ter-essai", cle: "ter-essai", titre: "Relief synthétique", produit: "MNT", niveau: "leve-local", etiquette: "Données synthétiques — test seulement",
    pas: { metres: 1, declare: { valeur: 1, unite: "m" } }, referenceVerticale: { statut: "declaree", code: "EPSG:5728", libelle: "Référence fictive de test", origine: "documentation", source: "essai" },
    unite: "m", qualite: { etat: "conforme", rmsez: 0.1, p95: 0.2, n: 10 }, precisionDeclaree: null, date: "2026-01-15", publieeLe: "2026-11-01T09:00:00.000Z", attribution: "Essai Fadi", licence: { nom: "Essai", url: null },
    couverture: { type: "MultiPolygon", coordinates: [[[[6.8, 46.8], [7.2, 46.8], [7.2, 47.2], [6.8, 47.2], [6.8, 46.8]]]] }, plageAltitude: [400, 600], courbes: { equidistanceMinimale: 1, calculees: [1] },
    droits: { consultation: "autorise", calcul: "autorise", tuiles: "autorise", export: droitExport } });
  let imagesDemandees = 0;
  const intercepter = (page) => page.route("**/geodata/api/terrain/**", async (route) => {
    const u = new URL(route.request().url()), chemin = u.pathname.split("/terrain/")[1];
    if (chemin.startsWith("jeux")) return route.fulfill({ json: { jeux: [jeu()] } });
    if (chemin.endsWith("/image")) { imagesDemandees++; return route.fulfill({ json: { versionId: "ter-essai", titre: "Relief synthétique", attribution: "Essai Fadi" } }); }
    const t = /^tuiles\/ter-essai\/altitude\/(\d+)\/(\d+)\/(\d+)/.exec(chemin);
    if (!t) return route.fulfill({ status: 404, json: { error: "not_found" } });
    const bandes = u.searchParams.has("bandes") ? lireBandes(u.searchParams.get("bandes")) : null;
    const lon = (x) => ((Number(t[2]) + (x + 0.5) / 256) / 2 ** Number(t[1])) * 360 - 180;
    return route.fulfill({ contentType: "image/png", body: png(256, (x) => (bandes ? couleurBande(altitude(lon(x)), bandes) : [120, 160, 120, 255])) });
  });
  for (const [qui, nom, fr] of [[a, "fr-1280", true], [b, "en-390", false]]) {
    const { page } = qui;
    await intercepter(page);
    const vide = await qui.appel("POST", "cartes", { nom: "Relief seul", composition: sansFond }, 201);
    await page.goto(`${base}/geodata#carte=${vide.id}`);
    await page.reload();
    await page.locator("canvas.maplibregl-canvas").first().waitFor();
    await page.locator("[data-gd-terrain-bouton]").click();
    await page.locator("[data-gd-terrain-jeu='ter-essai'] input:checked").waitFor({ state: "attached" });
    const affiche = page.locator("[data-gd-terrain-visible='altitude']");
    if (!(await affiche.isChecked())) await affiche.check();
    await page.locator("[data-gd-rendu-bandes]").click();
    const limites = page.locator("[data-gd-bandes-limites]");
    await limites.fill("600 ; 500");
    await limites.press("Enter");
    await page.locator("[data-gd-bandes] [role=alert]").waitFor();
    await limites.fill("450 ; 500 ; 550");
    await limites.press("Enter");
    const legende = page.locator("[data-gd-terrain-legende='bandes'] li");
    assert.deepEqual(await legende.allInnerTexts(), ["< 450 m", "450 m – < 500 m", "500 m – < 550 m", "≥ 550 m"]);
    assert.match(await page.locator("[data-gd-bandes]").innerText(), fr ? /choix d'affichage/ : /display choice/);
    for (const [i, c] of ["#1b5e20", "#fdd835", "#ef6c00", "#b71c1c"].entries()) await regler(page.locator(`[data-gd-bande-couleur='${i}']`), c);
    // Trente mouvements dans le sélecteur : la pastille suit, aucune tuile n'est demandée avant la fin du geste.
    {
      const demandees = [], noter = (r) => {
        // Couleurs du geste seulement : les tuiles des limites posées juste avant peuvent encore arriver.
        if (/\/tuiles\/ter-essai\/altitude\/.*00(6[4-9a-f]|7[0-9a-f]|8[01])00/i.test(r.url())) demandees.push(r.url());
      };
      page.on("request", noter);
      const pastille = page.locator("[data-gd-bande-couleur='0']");
      await pastille.evaluate(async (e) => {
        const poser = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        for (let i = 0; i < 30; i++) {
          poser.call(e, "#00" + (100 + i).toString(16) + "00");
          e.dispatchEvent(new Event("input", { bubbles: true }));
          await new Promise(requestAnimationFrame);
        }
      });
      assert.equal(await pastille.inputValue(), "#008100");
      assert.deepEqual(demandees, [], "tuiles redemandées pendant le geste");
      await pastille.evaluate((e) => e.dispatchEvent(new Event("change", { bubbles: true })));
      await attendre(async () => demandees.length, (n) => n > 0, "tuiles redemandées à la fin du geste");
      assert.ok(demandees.every((u) => /008100/.test(u)), "seule la dernière couleur part");
      page.off("request", noter);
      await regler(pastille, "#1b5e20");
    }
    if (fr) {
      // Au zoom 13, tuiles de 512 px : 0,012 degré vaut 140 px ; bandes de 0,01 degré autour du centre (500 m).
      const largeur = (await page.locator("canvas.maplibregl-canvas").first().boundingBox()).width, px = (512 * 2 ** 13) / 360;
      const lues = async () => Promise.all([-0.015, -0.005, 0.005, 0.015].map(async (d) => (await couleurs(page, 0.5 + (d * px) / largeur, 0.3, 6))[0]));
      const peint = [];
      await attendre(async () => { peint.length = 0; for (const d of [-0.015, -0.005, 0.005, 0.015]) peint.push((await couleurs(page, 0.5 + (d * px) / largeur, 0.3, 6))[0].split(",").map(Number)); return peint; },
        (c) => [[27, 94, 32], [253, 216, 53], [239, 108, 0], [183, 28, 28]].every((v, i) => v.every((n, j) => Math.abs(n - c[i][j]) <= 60)) && new Set(c.map(String)).size === 4, "quatre bandes peintes à leur place");
    }
    await page.locator("[data-gd-bandes]").scrollIntoViewIfNeeded();
    await photo(page, `${nom}-bandes`);
    const [telecharge] = await Promise.all([page.waitForEvent("download"), page.locator("[data-gd-terrain-image]").click()]);
    assert.equal(telecharge.suggestedFilename(), "geodata-altitude.png");
    if (captures) await telecharge.saveAs(`${captures}/${nom}-export-altitude.png`);
    await page.locator("[data-gd-bandes-egales]").click();
    assert.equal(await legende.count(), 5);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= page.viewportSize().width, "aucun débordement");
  }
  // Avec une couche affichée : l'image ne garde que le relief, et la carte est remise sans relire une seule tuile.
  {
    await a.page.goto(`${base}/geodata#carte=${carte.id}`);
    await a.page.reload();
    await a.page.locator("[data-gd-terrain-bouton]").click();
    await a.page.locator("[data-gd-terrain-jeu='ter-essai'] input:checked").waitFor({ state: "attached" });
    await a.page.locator("[data-gd-terrain-image]:enabled").waitFor();
    await attendre(() => couleurs(a.page, 0.5, 0.5), (c) => c.includes("51,102,204"), "couche au-dessus du relief");
    await a.page.waitForLoadState("networkidle");
    let relues = 0;
    a.page.on("request", (r) => { if (/tuiles/.test(r.url())) relues++; });
    const [image] = await Promise.all([a.page.waitForEvent("download"), a.page.locator("[data-gd-terrain-image]").click()]);
    if (captures) await image.saveAs(`${captures}/fr-1280-export-altitude-seule.png`);
    await attendre(() => couleurs(a.page, 0.5, 0.5), (c) => c.includes("51,102,204"), "couche remise");
    assert.equal(relues, 0, "aucune tuile relue");
    imagesDemandees--;
  }
  assert.equal(imagesDemandees, 2, "chaque image demande son accord au serveur");
  droitExport = "refuse";
  await a.page.reload();
  await a.page.locator("[data-gd-terrain-bouton]").click();
  assert.equal(await a.page.locator("[data-gd-terrain-image]").isDisabled(), true, "droit d'export refusé : bouton éteint");
  ligne("T03", "constat", "bornes et couleurs posées, bandes peintes, légende et image ; droit d'export refusé respecté");
  assert.deepEqual(erreurs, []);
  console.log("Styles et vues de la carte : recette verte.");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
