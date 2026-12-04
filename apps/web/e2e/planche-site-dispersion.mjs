/**
 * Recette de la famille F09, lots 7 et 8 (extension « Site et terrain ») : disperser des composants et giration.
 *  - un relevé est tracé ; une extension d'essai pose deux composants, une zone et une exclusion en lignes bouclées,
 *    un tracé de voirie en lignes ouvertes et un obstacle (mode d'essai de la CI : FADI_EXTENSIONS_HORS_DEPOT=essai) ;
 *  - (lot 7) Maj+T, O sans zone dit ce qui manque ; composants, zone et exclusion pris, réglages saisis : la dispersion est
 *    posée en un pas sous la balise « Dispersion », le nouveau tirage la remplace, « Masquer ou montrer » masque la balise ;
 *  - (lot 8) aucun véhicule fourni : la table d'essai est chargée, le tracé et l'obstacle pris ; la giration est tracée
 *    en un pas sous la balise « Giration », l'empiètement signalé ; Maj+T, Maj+G la retrace en la remplaçant.
 *
 *   DATABASE_URL=… BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-site-dispersion node apps/web/e2e/planche-site-dispersion.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-site-dispersion";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// Relevé d'essai : grille de 8 × 8 points espacés de 5 m, altitudes de 430 à 433,15 m.
const Z = [
  [430.0, 430.15, 430.3, 430.45, 430.6, 430.75, 430.9, 431.05],
  [430.93, 430.93, 430.71, 430.43, 430.31, 430.46, 430.89, 431.47],
  [431.38, 431.35, 431.03, 430.66, 430.47, 430.62, 431.12, 431.8],
  [431.24, 431.31, 431.26, 431.18, 431.18, 431.33, 431.63, 432.01],
  [430.85, 431.08, 431.44, 431.83, 432.13, 432.28, 432.27, 432.18],
  [430.72, 431.05, 431.67, 432.34, 432.84, 432.98, 432.78, 432.4],
  [431.18, 431.48, 431.99, 432.56, 432.98, 433.13, 433.0, 432.73],
  [432.11, 432.26, 432.4, 432.54, 432.69, 432.84, 432.99, 433.15],
];
const releve = ["# points", ...Z.flatMap((ligne, i) => ligne.map((z, j) => `${i * 8 + j + 1};${i * 5};${j * 5};${z.toFixed(2)}`))].join("\n");

// Les extensions du dépôt sont déposées en base par la recette (la CI coupe le dépôt automatique : EXTENSIONS_DEPOT_AUTO=non).
const dbUrl = process.env.DATABASE_URL ?? "";
if (dbUrl === "" || !["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) {
  console.log("✗ DATABASE_URL local requis : la recette dépose « Site et terrain » en base");
  process.exit(1);
}
const pg = (await import("pg")).default;
const sql = new pg.Client({ connectionString: dbUrl });
await sql.connect();
for (const id of ["site"]) {
  const paquet = JSON.parse(readFileSync(new URL(`../extensions/${id}/${id}.fadi-addon.json`, import.meta.url), "utf8"));
  await sql.query(
    "INSERT INTO addon_packages (addon_id, version, package, state, default_active) VALUES ($1, $2, $3::jsonb, 'disponible', false) ON CONFLICT (addon_id) DO UPDATE SET version = EXCLUDED.version, package = EXCLUDED.package, state = 'disponible', default_active = false",
    [id, paquet.fiche.version, JSON.stringify(paquet)],
  );
}
// Extension d'essai (hors dépôt, mode d'essai) : deux composants hors du terrain, zone et exclusion bouclées, tracé de
// voirie ouvert et obstacle (une boîte), posés à la commande Ctrl+Alt+Maj+M.
const codeEssai = `
async function compo(coin, l, h, nom) {
  var avant = {}; (await planche.modele.lire()).faces.forEach(function (f) { avant[f.id] = true; });
  await planche.modele.boite(coin, l, l, h);
  var faces = (await planche.modele.lire()).faces.filter(function (f) { return !avant[f.id]; }).map(function (f) { return f.id; });
  return planche.modele.composant(faces, nom);
}
planche.sur("commande.poser-essai", async function () {
  await compo([45, 10, 431], 0.8, 6, "Arbre");
  await compo([45, 16, 431], 1.6, 1.2, "Massif");
  var Z = 431.6;
  var boucle = function (a, b, c, d) { return [[[a, b, Z], [c, b, Z]], [[c, b, Z], [c, d, Z]], [[c, d, Z], [a, d, Z]], [[a, d, Z], [a, b, Z]]]; };
  await planche.modele.lignes(boucle(4, 4, 31, 28));
  await planche.modele.lignes(boucle(13, 11, 22, 19));
  var W = 431.7, pts = [[2, 2], [16, 2]];
  for (var k = 1; k <= 12; k++) { var a = (k / 12) * (Math.PI / 2); pts.push([16 + 6 * Math.sin(a), 8 - 6 * Math.cos(a)]); }
  pts.push([22, 33]);
  var segs = [];
  for (var i = 1; i < pts.length; i++) segs.push([[pts[i - 1][0], pts[i - 1][1], W], [pts[i][0], pts[i][1], W]]);
  await planche.modele.lignes(segs);
  await planche.modele.boite([16.5, 4.5, 431], 2.5, 2.5, 1.2);
});`;
const essai = { format: "fadi-addon/1", fiche: { id: "essai-f09-dispersion", nom: { fr: "Essai F09", en: "F09 trial" }, description: { fr: "Pose les objets d'essai de la recette.", en: "Lays the recipe's trial objects." }, version: "1.0.0", auteur: "Fadi", protocole: "1.1", permissions: ["modele.lire", "modele.modifier"], commandes: [{ id: "poser-essai", libelle: { fr: "Poser l'essai", en: "Lay trial" }, icone: "e.svg", raccourci: "Ctrl+Alt+Maj+M" }], outils: [], panneaux: [], abonnements: [] }, code: codeEssai, pages: { "e.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>' } };
await sql.query(
  "INSERT INTO addon_packages (addon_id, version, package, state, default_active) VALUES ($1, $2, $3::jsonb, 'disponible', true) ON CONFLICT (addon_id) DO UPDATE SET version = EXCLUDED.version, package = EXCLUDED.package, state = 'disponible', default_active = true",
  [essai.fiche.id, essai.fiche.version, JSON.stringify(essai)],
);
await sql.end();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" });
const page = await context.newPage();
// Règle 11 c : l'écouteur du sélecteur de fichiers est posé dès la création de la page (course sous charge, #606).
page.on("filechooser", (f) => f.setFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(releve) }));
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));

await inscrireDansLaPage(page, `site-dispersion-${Date.now()}@example.com`, "planche-site-dispersion-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/extensions`);
const liste = page.locator("[data-extensions-page]");
await liste.locator('[data-extensions-option="disponibles"]').click();
await liste.locator('[data-extension="site"] [data-extension-installer]').click();
await page.waitForTimeout(800);
if ((await liste.locator('[data-extension="essai-f09-dispersion"] [data-extension-installer]').count()) > 0) {
  await liste.locator('[data-extension="essai-f09-dispersion"] [data-extension-installer]').click();
  await page.waitForTimeout(800);
}
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(1500);

const vue = page.locator("[data-planche-vue]").first();
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const derniereOp = () => page.evaluate(() => window.fadiPlanche.derniereOperation());
const noms = async () => {
  const m = await modele();
  return Object.values(m.racine.occurrences).map((o) => m.definitions[o.definition].nom).sort();
};
const balises = async () => Object.fromEntries(Object.values((await modele()).annotations?.balises ?? {}).map((b) => [b.nom, b.visible]));
const avis = () => page.locator("[data-planche-avis-extension] [data-planche-avis-texte]").allTextContents();
const attendreAvis = (motif) => page.waitForFunction((m) => [...document.querySelectorAll("[data-planche-avis-extension] [data-planche-avis-texte]")].some((e) => new RegExp(m).test(e.textContent ?? "")), motif, { timeout: 30000 }).catch(async (e) => { await page.screenshot({ path: `${OUT}/echec.png` }); console.log("AVIS", motif, (await avis()).join(" | ")); throw e; });
const fermerAvis = async () => {
  while ((await page.locator("[data-planche-avis-fermer]").count()) > 0) await page.locator("[data-planche-avis-fermer]").first().click();
};
const porte = async (...touches) => {
  await vue.click({ position: { x: 500, y: 40 } });
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(250);
  for (const t of touches) {
    await page.keyboard.press(t);
    await page.waitForTimeout(250);
  }
};

// Le panneau se redessine à chaque changement du dessin : un onglet est recliqué tant qu'il n'est pas actif.
const onglet = async (cadre, nom) => {
  const o = cadre.locator(`button[role="tab"]:has-text("${nom}")`);
  for (let essai = 0; essai < 5; essai++) {
    await o.click();
    if (await cadre.locator(`button[role="tab"][aria-selected="true"]:has-text("${nom}")`).waitFor({ timeout: 3000 }).then(() => true, () => false)) return;
  }
};

// ——— Panneau « Site et terrain » par la porte (Maj+T, Maj+T), relevé chargé et tracé.
await porte("Shift+T", "Shift+T");
const panneauSite = page.locator('[data-planche-panneau="extension:site:site"]');
await page.waitForFunction(() => document.querySelectorAll("iframe").length > 0);
await page.waitForTimeout(1500);
const f = panneauSite.frameLocator("iframe[data-planche-panneau-cadre]");
await f.locator('button:has-text("Charger le relevé")').click();
const fen = page.locator('[data-planche-fichier-extension="ouvrir"]');
await fen.waitFor();
await fen.locator("[data-planche-fichier-champ]").setInputFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(releve) });
await page.waitForTimeout(1500);
await f.locator('button:has-text("Tracer le terrain")').click();
await attendreAvis("Terrain tracé");
check("terrain naturel tracé depuis le relevé", (await noms()).includes("Terrain naturel"), (await noms()).join(", "));
await fermerAvis();


const toile = await page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => {
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return { x: toile.x + e.x, y: toile.y + e.y };
};
// Cote du relevé au point (i, j) de la grille : x = 5 i, y = 5 j.
const zDe = (x, y) => Z[x / 5][y / 5];
// Lignes tracées sur le terrain, au clic (outil Ligne) ; rend les arêtes nouvelles.
const tracerLignes = async (points) => {
  const avant = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.aretes));
  await page.keyboard.press("Escape");
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press(" ");
  await page.waitForTimeout(300);
  await page.keyboard.press("l");
  await page.waitForTimeout(300);
  for (const q of points) {
    const e = await ecran(q);
    await page.mouse.move(e.x, e.y, { steps: 4 });
    await page.mouse.click(e.x, e.y);
    await page.waitForTimeout(300);
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press(" ");
  return page.evaluate((a) => Object.keys(window.fadiPlanche.modele().racine.aretes).filter((k) => !a.includes(k)), avant);
};
const naturel = async () => {
  const m = await modele();
  const o = Object.values(m.racine.occurrences).find((x) => m.definitions[x.definition].nom === "Terrain naturel");
  return JSON.stringify(m.definitions[o.definition].contenu);
};

const ouvrirPanneau = async (nom) => {
  if (!(await panneauSite.isVisible())) {
    await porte("Shift+T", "Shift+T");
    await panneauSite.waitFor();
    await page.waitForTimeout(1000);
  }
  await onglet(f, nom);
  await page.waitForTimeout(600);
};
const choisir = (ids) => page.evaluate((a) => window.fadiPlanche.choisir(a), ids);
const bouton = (texte) => f.locator(`button:has-text("${texte}")`).first();
// Le panneau se redessine à chaque changement de sélection : un clic perdu pendant le redessin est rejoué.
const agir = async (texte, motif) => {
  const avant = await pas();
  for (let essai = 0; essai < 4; essai++) {
    // Un clic déjà pris (le pas d'historique a avancé) n'est jamais répété : on attend seulement son avis.
    if (essai > 0 && (await pas()) !== avant) break;
    await page.waitForTimeout(400);
    await bouton(texte).click();
    const vu = await page.waitForFunction((m) => [...document.querySelectorAll("[data-planche-avis-extension] [data-planche-avis-texte]")].some((e) => new RegExp(m).test(e.textContent ?? "")), motif, { timeout: 6000 }).then(() => true, () => false);
    if (vu) return;
  }
  await attendreAvis(motif);
};

// ——— Objets d'essai.
await vue.click({ position: { x: 500, y: 40 } });
await page.keyboard.press("Control+Alt+Shift+M");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.aretes).length >= 22, null, { timeout: 30000 });
const lu = await page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  const occ = Object.values(m.racine.occurrences).map((o) => ({ id: o.id, nom: m.definitions[o.definition].nom }));
  const ar = Object.values(m.racine.aretes).map((a) => ({ id: a.id, pts: [m.racine.sommets[a.a].position, m.racine.sommets[a.b].position] }));
  const fa = Object.values(m.racine.faces).map((x) => ({ id: x.id, z: Math.min(...x.exterieur.map((s) => m.racine.sommets[s].position.z)) }));
  return { occ, ar, fa };
});
const surBord = (a, x0, y0, x1, y1) => a.pts.every((q) => Math.abs(q.z - 431.6) < 1e-6 && q.x >= x0 - 1e-6 && q.x <= x1 + 1e-6 && q.y >= y0 - 1e-6 && q.y <= y1 + 1e-6);
const composants = lu.occ.filter((o) => o.nom === "Arbre" || o.nom === "Massif").map((o) => o.id);
const zone = lu.ar.filter((a) => surBord(a, 4, 4, 31, 28) && !surBord(a, 13, 11, 22, 19)).map((a) => a.id);
const exclusion = lu.ar.filter((a) => surBord(a, 13, 11, 22, 19)).map((a) => a.id);
const trace = lu.ar.filter((a) => a.pts.every((q) => Math.abs(q.z - 431.7) < 1e-6)).map((a) => a.id);
const obstacle = lu.fa.filter((x) => Math.abs(x.z - 432.2) < 1e-6).map((x) => x.id);
check("objets d'essai posés : deux composants, zone, exclusion, tracé, obstacle", composants.length === 2 && zone.length === 4 && exclusion.length === 4 && trace.length === 14 && obstacle.length === 1, `${composants.length} ${zone.length} ${exclusion.length} ${trace.length} ${obstacle.length}`);

// ——— Lot 7 : Maj+T, O sans rien de pris dit ce qui manque.
await porte("Shift+T", "o");
await attendreAvis("^Prenez d'abord la zone de dispersion");
check("Maj+T, O sans zone : refus motivé", true);
await fermerAvis();
await ouvrirPanneau("Disperser");
await choisir(composants);
await agir("Prendre les composants", "^2 composants pris");
await choisir(zone);
await agir("Prendre la zone", "^Zone prise : 648,0 m²");
await choisir(exclusion);
await agir("Ajouter une exclusion", "^1 exclusion dans la zone");
// Chaque champ part au code à sa validation (« change ») : saisi puis validé un par un, l'état suivant du panneau
// faisant foi ; un formulaire redessiné entre deux saisies est rattrapé par la boucle d'attente ci-dessous.
const reglages = [["densite", "6"], ["distanceMin", "1,5"], ["echelleMin", "0,8"], ["echelleMax", "1,3"], ["proportions", "2 ; 1"]];
const saisirReglages = async () => {
  for (const [id, v] of reglages) {
    await f.locator(`#champ-${id}`).fill(v);
    await f.locator(`#champ-${id}`).press("Tab");
    await page.waitForTimeout(250);
  }
};
await saisirReglages();
await page.waitForTimeout(600);
await fermerAvis();
const pasD = await pas();
// Les réglages partent au code avec l'état suivant du panneau : le bouton s'active quand ils y sont arrivés.
const disperser = f.locator('button:has-text("Disperser")').last();
for (let i = 0; i < 40 && (await disperser.isDisabled()); i++) {
  if (i % 10 === 9) await saisirReglages();
  await page.waitForTimeout(250);
}
if (await disperser.isDisabled()) console.log(`(Disperser inactif : ${await disperser.getAttribute("title")})`);
await disperser.click();
await attendreAvis("instances posées");
const posees = Number(((await avis()).find((t) => /instances posées/.test(t)) ?? "").match(/^(\d+)/)?.[1] ?? 0);
check("dispersion posée en un pas", (await pas()) === pasD + 1 && posees > 20, `${posees} instances, pas ${pasD} → ${await pas()}`);
const dispersions = async () => (await noms()).filter((n) => n.startsWith("Dispersion"));
check("un groupe « Dispersion » sous sa balise", (await dispersions()).length === 1 && (await balises())["Dispersion"] === true, (await dispersions()).join(", "));
const instances = await page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  const g = Object.values(m.racine.occurrences).find((o) => m.definitions[o.definition].nom.startsWith("Dispersion"));
  return Object.values(m.definitions[g.definition].contenu.occurrences).map((o) => m.definitions[o.definition].nom);
});
check("instances des deux composants (même définition), mélange 2 : 1", instances.length === posees && instances.includes("Arbre") && instances.includes("Massif") && instances.filter((n) => n === "Arbre").length > instances.filter((n) => n === "Massif").length, `${instances.length}`);
await fermerAvis();
await agir("Nouveau tirage", "instances posées");
const graine = await f.locator("#champ-graine").inputValue();
// Le résumé du panneau suit l'avis d'un rendu : attendre la graine suivante (état observable), sans figer de délai.
let resume = "";
for (let i = 0; i < 40; i++) {
  resume = (await f.locator("text=/instances · graine \\d+/").first().textContent().catch(() => "")) ?? "";
  if (/graine 2$/.test(resume.trim())) break;
  await page.waitForTimeout(250);
}
check("nouveau tirage : la dispersion est remplacée, graine suivante", (await dispersions()).length === 1 && /graine 2$/.test((resume ?? "").trim()), `${(await dispersions()).join(", ")} ; ${resume} ; champ ${graine}`);
await fermerAvis();
await agir("Masquer ou montrer", "^Dispersion masquée");
check("« Masquer ou montrer » masque la balise « Dispersion »", (await balises())["Dispersion"] === false);
await fermerAvis();

// ——— Lot 8 : giration, aucun véhicule fourni.
await ouvrirPanneau("Giration");
check("sans table : « Tracer la giration » inactif", await bouton("Tracer la giration").isDisabled());
const table = { format: "fadi-vehicules/1", source: "Table d'essai de la recette (valeurs non sourcées)", date: "2026-12-04", vehicules: [{ nom: "Porteur d'essai", empattement: 5, porteAFauxAvant: 1.4, porteAFauxArriere: 2.6, largeur: 2.5, voie: 2.1, braquage: 42 }] };
await bouton("Charger la table de véhicules").click();
const fenV = page.locator('[data-planche-fichier-extension="ouvrir"]');
await fenV.waitFor();
await fenV.locator("[data-planche-fichier-champ]").setInputFiles({ name: "vehicules-essai.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(table)) });
await attendreAvis("^1 véhicule chargé");
await choisir(trace);
await agir("Prendre le tracé", "^Tracé pris : ");
await choisir(obstacle);
await agir("Prendre les obstacles", "^1 obstacle pris");
await choisir([]);
await fermerAvis();
const pasG = await pas();
await bouton("Tracer la giration").click();
await attendreAvis("^Giration tracée pour « Porteur d'essai »");
await attendreAvis("^Empiètement sur 1 obstacle");
check("giration tracée en un pas, empiètement signalé", (await pas()) === pasG + 1, `pas ${pasG} → ${await pas()}`);
const girations = async () => (await noms()).filter((n) => n.startsWith("Giration"));
check("un groupe « Giration — Porteur d'essai » sous sa balise", (await girations()).join() === "Giration — Porteur d'essai" && (await balises())["Giration"] === true, (await girations()).join(", "));
const lignes = await f.locator("tbody tr").allTextContents().catch(() => []);
check("contrôles affichés : braquage, largeur, empiètement", lignes.some((l) => /Braquage requis/.test(l)) && lignes.some((l) => /Largeur balayée/.test(l)) && lignes.some((l) => /Empiètement/.test(l)), lignes.join(" | "));
await fermerAvis();
await porte("Shift+T", "Shift+G");
await page.waitForFunction(() => [...document.querySelectorAll("[data-planche-avis-extension] [data-planche-avis-texte]")].filter((e) => /^Giration tracée/.test(e.textContent ?? "")).length >= 1, null, { timeout: 30000 });
check("Maj+T, Maj+G retrace et remplace", (await girations()).length === 1, (await girations()).join(", "));

await page.screenshot({ path: `${OUT}/fin.png` });
check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Recette F09 lots 7 et 8 : tous les contrôles sont verts");
process.exit(echecs ? 1 : 0);
