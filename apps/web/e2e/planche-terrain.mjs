/**
 * Recette « Terrain du site » de la Planche (cas 4 du catalogue des extensions, lot C3, étape 1 : D6-F8-040, D6-S-005,
 * D6-S-009 ; maquettes `analyses/catalogue-extensions/cas-4/maquettes/c3-etape-1a-terrain.png` et
 * `c3-etape-1b-altitude-grille.png`, point 50 validé le 29 novembre 2026) :
 * - Ctrl+Maj+Espace, Maj+T, G ouvre le panneau « Terrain du site » : emprise, pas, nombre de points et de triangles,
 *   emprise dessinée dans la vue, Ctrl+molette change le pas ;
 * - les services de terrain de GeoData sont simulés par la recette (`page.route`) : un plan incliné d'essai, un point sans
 *   donnée, aucune donnée réelle ; GeoData n'est ni importé ni modifié ;
 * - une source dont la référence verticale n'est pas celle du ±0,00 est refusée, rien n'est posé ;
 * - « Charger » pose le terrain en un pas : groupe verrouillé, cotes relatives au ±0,00, lacune laissée en trou ; Annuler le retire ;
 * - Maj+T, A : altitude lue au survol, cote NGF posée au clic ; Maj+T, N : grille de cotes, remplacée quand le pas change ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-terrain node apps/web/e2e/planche-terrain.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendu } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-terrain";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// --- GeoData simulé : plan incliné d'essai autour du centre (aucune donnée réelle) ------------------------------------------
const LAT0 = 46.5191;
const LON0 = 6.6323;
const RAD = Math.PI / 180;
/** Mètres approchés est / nord depuis le centre (sphère locale) : suffisants pour un plan d'essai. */
const versMetres = (lon, lat) => ({ x: (lon - LON0) * RAD * 6_388_000 * Math.cos(LAT0 * RAD), y: (lat - LAT0) * RAD * 6_367_000 });
const altEssai = (x, y) => 412 + 0.05 * x - 0.02 * y;
const SOURCE = (code, libelle) => ({ versionId: "essai-v1", titre: "MNT d'essai", produit: "MNT", pas: { metres: 1 }, date: "2026-11-01", attribution: "Données d'essai de la recette", qualite: { etat: "contrôlée" }, referenceVerticale: { statut: "declaree", code, libelle } });
let source = SOURCE("EPSG:5720", "NGF-IGN69");
/** Le point sans donnée (une lacune) : rang 10, colonne 20 de la grille par défaut, soit (−20 ; −20) dans le dessin. */
let trou = null;
const profils = [];
const brancherGeoData = async (page) => {
  const empreinte = "b".repeat(64);
  await page.route("**/geodata/api/terrain/jeux?**", route => route.fulfill({ json: { jeux: [{ ...source, empreinte, versionId: "autre-version", pas: { metres: 0.5 } }, { ...source, empreinte }] } }));
  await page.route("**/geodata/api/terrain/profil", async (route) => {
    const corps = JSON.parse(route.request().postData() ?? "{}");
    assert.equal(corps.versionId,source.versionId);
    assert.equal(corps.empreinte,empreinte);
    const ligne = corps.ligne ?? [];
    const pas = corps.pas ?? 1;
    profils.push(ligne.length);
    const [a, b] = [ligne[0], ligne[ligne.length - 1]];
    const ma = versMetres(a[0], a[1]);
    const mb = versMetres(b[0], b[1]);
    const longueur = Math.hypot(mb.x - ma.x, mb.y - ma.y);
    const n = Math.max(1, Math.ceil(longueur / pas - 1e-9));
    const points = [];
    for (let k = 0; k <= n; k++) {
      const f = Math.min(1, (k * pas) / longueur);
      const lon = a[0] + (b[0] - a[0]) * f;
      const lat = a[1] + (b[1] - a[1]) * f;
      const m = versMetres(lon, lat);
      const manque = trou && profils.length - 1 === trou.rang && k === trou.colonne;
      points.push({ lon, lat, altitude: manque ? null : altEssai(m.x, m.y), source: "essai-v1", interpolee: false });
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ points, sources: [source],
      recu: { versionId: source.versionId, empreinte, droits: { consultation: "autorise", calcul: "autorise" },
        echantillons: points.filter(p => p.altitude !== null) } }) });
  });
  await page.route("**/geodata/api/terrain/point?**", async (route) => {
    const u = new URL(route.request().url());
    const m = versMetres(Number(u.searchParams.get("lon")), Number(u.searchParams.get("lat")));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ altitude: altEssai(m.x, m.y), source, motif: null }) });
  });
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" });
const page = await context.newPage();
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text().slice(0, 300));
});
await brancherGeoData(page);
await inscrireDansLaPage(page, `terrain-${Date.now()}@example.com`, "planche-terrain-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
const toile = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => {
  const b = await toile();
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return { x: b.x + e.x, y: b.y + e.y };
};
const icone = async (id) => {
  await racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
};
const accord = async (lettre) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+T");
  await page.keyboard.press(lettre);
  if (lettre === "a") await page.waitForFunction(() => window.fadiPlanche.outil() === "pointage-altitude-terrain");
};

// --- Préalables : extension Emplacement, position, ±0,00 et point de base avec son système vertical ------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await icone("emplacement");
const lieu = racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", "46,5191"], ["longitude", "6,6323"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForFunction(() => !!window.fadiPlanche.modele().annotations?.reglages?.emplacement);
const zero = racine.locator("[data-planche-zero]");
// Section pliée par défaut : on l'ouvre pour saisir.
await zero.locator("summary").click();
await zero.locator("[data-planche-zero-valeur]").click();
await zero.locator("[data-planche-zero-saisie]").fill("410,00");
await zero.locator("[data-planche-zero-saisie]").press("Enter");
await racine.locator('[data-planche-zero="410"]').waitFor();
await zero.locator("[data-planche-zero-systeme]").fill("NGF-IGN69");
await zero.locator("[data-planche-zero-systeme]").press("Enter");
check("±0,00 déclaré à 410,00", (await zero.getAttribute("data-planche-zero")) === "410");
for (const [champ, valeur] of [["e", "2537000"], ["n", "1152000"], ["systeme", "EPSG:2056"], ["rotation", "0"]]) await racine.locator(`[data-planche-point-de-base-champ="${champ}"]`).fill(valeur);
await racine.locator("[data-planche-point-de-base-enregistrer]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systemeVertical === "NGF-IGN69");
check("point de base enregistré avec son système vertical", (await modele()).annotations?.reglages?.pointDeBase?.systemeVertical === "NGF-IGN69");

// --- 1. Ouverture par la famille Site, réglages, emprise ---------------------------------------------------------------
await accord("g");
const panneau = racine.locator("[data-planche-terrain]");
await panneau.waitFor();
check("Ctrl+Maj+Espace, Maj+T, G ouvre le panneau « Terrain du site »", (await page.evaluate(() => window.fadiPlanche.panneau())) === "terrain-site" && (await panneau.getAttribute("data-planche-terrain")) === "reglage");
check("centre lu dans l'Emplacement", (await panneau.locator("[data-planche-terrain-centre]").getAttribute("data-planche-terrain-centre")) === "oui");
check("120 × 80 m au pas de 2 m : 61 × 41 points", (await panneau.locator("[data-planche-terrain-compte]").getAttribute("data-planche-terrain-compte")) === "2501", await panneau.locator("[data-planche-terrain-compte]").innerText());
check("cotes relatives au ±0,00 de 410,00", (await panneau.locator("[data-planche-terrain-zero]").getAttribute("data-planche-terrain-zero")) === "410");
check("emprise dessinée dans la vue", JSON.stringify(await page.evaluate(() => window.fadiPlanche.empriseTerrain())) === JSON.stringify({ largeur: 120, profondeur: 80 }));
await attendu(page.waitForFunction(() => document.querySelector("[data-planche-terrain-source]")?.getAttribute("data-planche-terrain-source") === "essai-v1", null, { timeout: 10000 }), "source du terrain affichée");
check("source lue au centre avant le chargement, même référence que le ±0,00", (await panneau.locator("[data-planche-terrain-source]").getAttribute("data-planche-terrain-source")) === "essai-v1" && (await panneau.locator("[data-planche-terrain-reference]").getAttribute("data-planche-terrain-reference")) === "meme");
// Ctrl+molette : le pas change (÷1,25 vers l'avant), puis revient.
const b = await toile();
// Hors du panneau (qui couvre la droite de la vue).
await page.mouse.move(b.x + 250, b.y + b.height / 2);
await page.keyboard.down("Control");
await page.mouse.wheel(0, -100);
await page.keyboard.up("Control");
await page.waitForFunction(() => document.querySelector('[data-planche-terrain-saisie="pas"]')?.value === "1,60");
const pasMolette = await panneau.locator('[data-planche-terrain-saisie="pas"]').inputValue();
check("Ctrl+molette : pas 2,00 → 1,60", pasMolette === "1,60", pasMolette);
await panneau.locator('[data-planche-terrain-saisie="pas"]').fill("2,00");
await page.screenshot({ path: `${OUT}/1-reglages-emprise.png` });

// --- 2. Référence verticale différente : refus, rien n'est posé ---------------------------------------------------------
source = SOURCE("EPSG:3855", "EGM2008");
const pasAvant = await pas();
await panneau.locator("[data-planche-terrain-charger]").click();
await panneau.locator("[data-planche-terrain-erreur]").waitFor();
check("source en EGM2008 : refus nommé, rien de posé", (await pas()) === pasAvant && Object.keys((await modele()).racine.occurrences).length === 0, await panneau.locator("[data-planche-terrain-erreur]").innerText());

// --- 3. Chargement en un pas : groupe verrouillé, lacune, cotes relatives ---------------------------------------------
source = SOURCE("EPSG:5720", "NGF-IGN69");
profils.length = 0;
trou = { rang: 10, colonne: 20 };
await panneau.locator("[data-planche-terrain-charger]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasAvant, { timeout: 30000 });
const occs = Object.values((await modele()).racine.occurrences);
const info = occs[0]?.donnees?.["terrain-site"] ?? null;
check("41 profils lus, un par rang", profils.length === 41, String(profils.length));
check("terrain posé en un pas : un groupe verrouillé", occs.length === 1 && occs[0].verrouille === true);
check("1 lacune laissée en trou : 4 800 − 6 triangles", info?.lacunes === 1 && info?.triangles === 4794, JSON.stringify({ lacunes: info?.lacunes, triangles: info?.triangles }));
check("système vertical du ±0,00 gardé sur le terrain (recette F09 : pas de « NGF » en dur)", info?.systemeVertical === "NGF-IGN69", String(info?.systemeVertical));
check("centre dit en hémisphères (recette F09 : jamais « -x E »)", /\d N · \d+,\d{4} [EO]$/.test(await panneau.locator("[data-planche-terrain-centre]").innerText().then((t) => t.replace(/\s*Modifier$/, "").trim())), await panneau.locator("[data-planche-terrain-centre]").innerText());
check("panneau : terrain chargé, lacune dite", (await panneau.getAttribute("data-planche-terrain")) === "charge" && (await panneau.locator("[data-planche-terrain-lacunes]").getAttribute("data-planche-terrain-lacunes")) === "1");
await page.screenshot({ path: `${OUT}/2-terrain-charge.png` });

// --- 4. Altitude au point : survol puis clic (cote NGF en un pas) --------------------------------------------------------
// Vue cadrée sur le terrain entier, pour viser un point connu.
await racine.locator("[data-planche-cadrer]").first().click();
await accord("a");
check("Maj+T, A choisit l'outil Altitude du terrain", (await outil()) === "pointage-altitude-terrain", await outil());
// Le panneau couvrirait le point visé : il est refermé, l'outil reste actif.
await racine.locator("section.planche-panneau .canevas-fermer").first().click();
await panneau.waitFor({ state: "hidden" });
check("panneau refermé, l'outil Altitude reste actif", (await outil()) === "pointage-altitude-terrain");
const cible = { x: 10, y: 5, z: altEssai(10, 5) - 410 };
const e = await ecran(cible);
await page.mouse.move(e.x, e.y, { steps: 4 });
await racine.locator("[data-planche-terrain-lecture]").waitFor();
const lecture = racine.locator("[data-planche-terrain-lecture]");
const zLu = Number(await lecture.getAttribute("data-planche-terrain-lecture").catch(() => "NaN"));
check("survol : altitude du terrain lue (plan d'essai, ±30 cm)", Number.isFinite(zLu) && Math.abs(zLu - (altEssai(10, 5) - 410)) < 0.3, String(zLu));
await page.screenshot({ path: `${OUT}/3-altitude-survol.png` });
const pasCote = await pas();
const cotesAvant = Object.keys((await modele()).annotations?.cotes ?? {}).length;
await page.mouse.click(e.x, e.y);
await attendu(page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasCote, { timeout: 10000 }), "cote posée");
const cotes1 = Object.values((await modele()).annotations?.cotes ?? {});
check("clic : une cote de niveau NGF posée en un pas", (await pas()) === pasCote + 1 && cotes1.length === cotesAvant + 1 && cotes1.some((c) => c.genre === "niveau" && c.reference === "ngf"));
check("la cote garde le zéro du terrain et son système vertical (recette F09)", cotes1.some((c) => c.genre === "niveau" && c.altitudeZero === 410 && c.systeme === "NGF-IGN69"), JSON.stringify(cotes1.filter((c) => c.genre === "niveau").map((c) => [c.altitudeZero, c.systeme])));
await page.keyboard.press("Escape");
if ((await racine.locator("[data-planche-terrain]").count()) === 0) await accord("g");

// --- 5. Grille de cotes : posée, puis remplacée quand le pas change -----------------------------------------------------
await panneau.locator('[data-planche-terrain-saisie="pasCotes"]').fill("20,00");
await accord("n");
await page.waitForFunction(n => Object.values(window.fadiPlanche.modele().annotations?.cotes ?? {}).filter(c => c.genre === "niveau" && c.reference === "ngf").length === n, 35);
const ngf = (m) => Object.values(m.annotations?.cotes ?? {}).filter((c) => c.genre === "niveau" && c.reference === "ngf").length;
const g1 = ngf(await modele());
// 20 m sur 120 × 80 : 7 × 5 = 35 points, dont (−20 ; −20) dans la lacune ; plus la cote posée au clic.
check("Maj+T, N : grille au pas de 20 m (34 cotes, 1 omise dans la lacune)", g1 === 35, String(g1));
await panneau.locator('[data-planche-terrain-saisie="pasCotes"]').fill("40,00");
await panneau.locator("[data-planche-terrain-grille]").click();
await page.waitForFunction(n => Object.values(window.fadiPlanche.modele().annotations?.cotes ?? {}).filter(c => c.genre === "niveau" && c.reference === "ngf").length === n, 13);
const g2 = ngf(await modele());
check("pas de 40 m : la grille est remplacée (4 × 3 = 12 cotes)", g2 === 13, String(g2));
await page.screenshot({ path: `${OUT}/4-grille-cotes.png` });

// --- 5 bis. Recharger le relief (X-377) : la cote posée au clic reste telle quelle ; seule la grille calculée est à refaire ------
const poseeAuClic = cotes1.find((c) => c.genre === "niveau" && c.reference === "ngf");
await panneau.locator("[data-planche-terrain-charger]").click();
await attendu(page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.cotes ?? {}).filter((c) => c.genre === "niveau" && c.reference === "ngf").length === 1, null, { timeout: 30000 }), "relief rechargé : seules les cotes recalculables disparaissent");
const apresRecharge = await modele();
check("relief rechargé : la cote posée au clic reste identique", !!poseeAuClic && JSON.stringify(apresRecharge.annotations?.cotes?.[poseeAuClic.id]) === JSON.stringify(poseeAuClic) && ngf(apresRecharge) === 1);
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.cotes ?? {}).filter((c) => c.genre === "niveau" && c.reference === "ngf").length === 13);
check("Annuler rend la grille d'avant le rechargement", ngf(await modele()) === 13);

// --- 6. Annuler retire la grille, puis Échap ferme le panneau ---------------------------------------------------------
const pasGrille = await pas();
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction((k) => window.fadiPlanche.pas() === k - 1, pasGrille);
check("Annuler rend la grille précédente", ngf(await modele()) === 35);

// --- 6 bis. Planche rouverte : le volet reprend les réglages du relief en place, « Charger » ne le rétrécit pas (X-377) ----------
await panneau.locator('[data-planche-terrain-saisie="largeur"]').fill("100,00");
await panneau.locator('[data-planche-terrain-saisie="profondeur"]').fill("60,00");
await panneau.locator("[data-planche-terrain-charger]").click();
const largeurPosee = () => page.waitForFunction(() => Object.values(window.fadiPlanche?.modele?.().racine.occurrences ?? {}).some((o) => Object.values(o.donnees ?? {}).some((d) => d?.largeur === 100 && d?.profondeur === 60)), null, { timeout: 30000 });
await largeurPosee();
await page.waitForTimeout(1500);
await page.reload();
await largeurPosee();
await accord("g");
await panneau.waitFor();
await attendu(page.waitForFunction(() => document.querySelector('[data-planche-terrain-saisie="largeur"]')?.value === "100,00", null, { timeout: 10000 }), "relief rouvert : largeur de 100 m chargée");
const repris = [await panneau.locator('[data-planche-terrain-saisie="largeur"]').inputValue(), await panneau.locator('[data-planche-terrain-saisie="profondeur"]').inputValue(), await panneau.locator('[data-planche-terrain-saisie="pas"]').inputValue()];
check("Planche rouverte : le volet part des réglages du relief en place", repris.join() === "100,00,60,00,2,00", repris.join(" "));
await panneau.locator("[data-planche-terrain-annuler]").click();
await page.waitForFunction(() => !window.fadiPlanche.empriseTerrain());
check("Annuler du panneau le ferme, l'emprise disparaît", (await racine.locator("[data-planche-terrain]").count()) === 0 && (await page.evaluate(() => window.fadiPlanche.empriseTerrain())) === null);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du terrain du site : tous les contrôles passent.");
