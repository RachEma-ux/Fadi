/**
 * Recette de la famille F09, lots 5 et 6 (extension « Site et terrain ») : retouches du terrain fini et terrassement.
 *  - un relevé est tracé, puis le terrain fini est créé (copie du naturel) ;
 *  - (lot 5) l'outil Maj+T, M porte la cote d'un sommet saisie dans la boîte de l'extension, en un pas ; une ligne
 *    tracée sur le terrain est imposée comme rupture (Maj+T, Maj+M), à la cote des lignes ;
 *  - (lot 5) le pinceau Maj+T, J n’écrit qu’à Appliquer, conserve le groupe et ses références, puis Undo/Rétablir ;
 *  - (lot 6) une emprise en lignes bouclées, des talus saisis : la cote d'équilibre est proposée (Maj+T, Maj+V) et placée
 *    dans le champ, la plateforme est posée (Maj+T, H) en un pas, les volumes de déblai et de remblai s'affichent et
 *    s'égalisent à la cote d'équilibre ; le terrain naturel reste intact.
 *
 *   DATABASE_URL=… BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-site-terrassement node apps/web/e2e/planche-site-terrassement.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-site-terrassement";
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
await sql.end();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" });
const page = await context.newPage();
// Règle 11 c : l'écouteur du sélecteur de fichiers est posé dès la création de la page (course sous charge, #606).
page.on("filechooser", (f) => f.setFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(releve) }));
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("crash", () => console.error("Chromium : la page de recette a planté."));

await inscrireDansLaPage(page, `site-terrassement-${Date.now()}@example.com`, "planche-site-terrassement-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/extensions`);
const liste = page.locator("[data-extensions-page]");
await liste.locator('[data-extensions-option="disponibles"]').click();
await liste.locator('[data-extension="site"] [data-extension-installer]').click();
await page.waitForTimeout(800);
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
const attendreAvis = (motif) => page.waitForFunction((m) => [...document.querySelectorAll("[data-planche-avis-extension] [data-planche-avis-texte]")].some((e) => new RegExp(m).test(e.textContent ?? "")), motif, { timeout: 30000 }).catch(async (e) => {
  await page.screenshot({ path: `${OUT}/echec.png` }).catch((capture) => console.error("Capture indisponible :", capture.message));
  console.log("AVIS", motif, (await avis().catch(() => [])).join(" | "));
  throw e;
});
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

// ——— Terrain fini (copie du naturel).
await f.locator('button:has-text("Créer le terrain fini")').click();
await attendreAvis("Terrain fini créé");
check("terrain fini créé, copie du terrain naturel", (await noms()).includes("Terrain fini"), (await noms()).join(", "));
const naturelAvant = await naturel();
await fermerAvis();

// Le panneau est refermé (il couvrirait le terrain), la vue cadrée sur le dessin.
const fermerPanneau = async () => {
  if (await panneauSite.isVisible()) {
    await panneauSite.locator("button.canevas-fermer").click();
    await panneauSite.waitFor({ state: "hidden" });
  }
  await page.locator('button:has-text("Cadrer")').click();
  await page.waitForTimeout(800);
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

// ——— Lot 5 : pinceau (Maj+T, J). Aperçu natif sans écriture, un Undo, références et terrain naturel intacts.
const structureTerrainFini = () => page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  const o = Object.values(m.racine.occurrences).find((x) => m.definitions[x.definition].nom === "Terrain fini");
  const c = m.definitions[o.definition].contenu;
  return {
    occurrence: o, points: c.sommets, aretes: c.aretes,
    bords: Object.values(c.faces).map((v) => [v.id, v.exterieur, v.trous]),
  };
});
const pointPinceauEcran = async (q) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((p) => window.fadiPlanche.versEcran(p), q);
  const pos = { x: b.x + e.x, y: b.y + e.y };
  const visible = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest("[data-planche-vue]"), pos);
  if (!visible) throw new Error(`Le point du pinceau est couvert dans la vue : ${JSON.stringify(pos)}`);
  return pos;
};
const activerPinceau = async () => {
  await porte("Shift+T", "j");
  await page.locator('[data-planche-outil-extension="extension:site:pinceau-terrain"]').waitFor();
  await panneauSite.waitFor();
  await f.locator('button[role="tab"][aria-selected="true"]:has-text("Retouches du terrain")').waitFor();
};
const tracerPinceau = async (a, b) => {
  const p = await pointPinceauEcran(a), q = await pointPinceauEcran(b);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(q.x, q.y, { steps: 11 });
  await page.mouse.up();
};
await fermerPanneau();
await activerPinceau();
const appliquerPinceau = f.getByRole("button", { name: "Appliquer le pinceau", exact: true });
const annulerPinceau = f.getByRole("button", { name: "Annuler le pinceau", exact: true });
const rayonPinceau = f.locator("#champ-pinceauRayon");
const deltaPinceau = f.locator("#champ-pinceauDelta");
check("Maj+T J active le pinceau natif sans toucher à Disperser", /extension:site:pinceau-terrain/.test((await vue.getAttribute("data-planche-curseur")) ?? ""));
check("sans rayon ni variation : Appliquer est indisponible", await appliquerPinceau.isDisabled());
const aP = { x: 15, y: 15, z: zDe(15, 15) }, bP = { x: 20, y: 15, z: zDe(20, 15) };
await rayonPinceau.fill("4,5");
await deltaPinceau.fill("+0,30");
await deltaPinceau.press("Tab");
await page.waitForTimeout(800);
const beforePinceau = await structureTerrainFini(), pasAvantPinceau = await pas();
const pointSurvole = await pointPinceauEcran(aP);
await page.mouse.move(pointSurvole.x, pointSurvole.y);
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.description?.contours?.length === 1);
check("le survol affiche le cercle natif et les sommets réellement touchés", await page.evaluate(() => window.fadiPlanche.etatOutil().description.points.length > 0) && await pas() === pasAvantPinceau);
await tracerPinceau(aP, bP);
await appliquerPinceau.and(f.locator("button:enabled")).waitFor();
check("le glisser-relâcher prépare un aperçu et ne modifie pas le modèle", await pas() === pasAvantPinceau && JSON.stringify(await structureTerrainFini()) === JSON.stringify(beforePinceau));
await page.screenshot({ path: `${OUT}/0-pinceau-apercu.png` });
await annulerPinceau.click();
await appliquerPinceau.and(f.locator("button:disabled")).waitFor();
check("Annuler l’aperçu garde le modèle et l’historique", await pas() === pasAvantPinceau && JSON.stringify(await structureTerrainFini()) === JSON.stringify(beforePinceau));
await tracerPinceau(aP, bP);
await appliquerPinceau.and(f.locator("button:enabled")).waitFor();
await appliquerPinceau.click();
await attendreAvis("Pinceau appliqué");
const afterPinceau = await structureTerrainFini();
check("Appliquer le pinceau effectue exactement un pas natif", await pas() === pasAvantPinceau + 1);
check("l’identité et les métadonnées du terrain fini sont préservées", JSON.stringify(afterPinceau.occurrence) === JSON.stringify(beforePinceau.occurrence));
check("les arêtes, les faces et la connectivité restent inchangées", JSON.stringify(afterPinceau.aretes) === JSON.stringify(beforePinceau.aretes) && JSON.stringify(afterPinceau.bords) === JSON.stringify(beforePinceau.bords));
const avantPts = Object.values(beforePinceau.points);
const apresPts = Object.values(afterPinceau.points);
check("XY et les sommets hors influence sont intacts, Z est localement rehaussé",
  avantPts.length === apresPts.length && avantPts.every((v) => Math.abs(v.position.x - afterPinceau.points[v.id].position.x) < 1e-7 && Math.abs(v.position.y - afterPinceau.points[v.id].position.y) < 1e-7)
  && avantPts.some((v) => afterPinceau.points[v.id].position.z > v.position.z + 0.1)
  && avantPts.some((v) => Math.abs(afterPinceau.points[v.id].position.z - v.position.z) < 1e-8));
check("terrain naturel inchangé par le pinceau", await naturel() === naturelAvant);
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+z");
await page.waitForFunction((attendu) => window.fadiPlanche.pas() === attendu, pasAvantPinceau, { timeout: 5000 });
check("Undo rétablit point par point le terrain fini", JSON.stringify(await structureTerrainFini()) === JSON.stringify(beforePinceau));
await page.keyboard.press("Control+Shift+z");
await page.waitForTimeout(500);
check("Rétablir rejoue exactement le même relief et la même identité", JSON.stringify(await structureTerrainFini()) === JSON.stringify(afterPinceau));
await page.keyboard.press("Control+z");
await page.waitForTimeout(500);
await fermerAvis();

// ——— Lot 5 : cote d'un sommet (outil Maj+T, M), saisie dans la boîte de l'extension.
await fermerPanneau();
await porte("Shift+T", "m");
await page.waitForFunction(() => /sommet du terrain fini/.test(document.querySelector(".planche-consigne")?.textContent ?? ""), null, { timeout: 15000 });
check("Maj+T, M active l'outil « Retoucher le terrain »", /extension:site:retoucher-terrain/.test((await vue.getAttribute("data-planche-curseur")) ?? ""), await vue.getAttribute("data-planche-curseur"));
const S = await ecran({ x: 15, y: 15, z: zDe(15, 15) });
await page.mouse.move(S.x - 15, S.y - 5, { steps: 3 });
await page.mouse.move(S.x, S.y, { steps: 3 });
await page.waitForTimeout(600);
const pasSommet = await pas();
await page.mouse.click(S.x, S.y);
const saisie = page.locator("[data-planche-saisie-extension]");
await saisie.waitFor();
await saisie.locator('[data-saisie-champ="cote"]').fill("435");
await saisie.locator("[data-planche-saisie-valider]").click();
await attendreAvis("^Sommet porté de ");
check("cote d'un sommet : portée à 435,00 m en un pas", (await avis()).some((t) => /^Sommet porté de 43\d,\d\d m à 435,00 m\.$/.test(t)) && (await pas()) === pasSommet + 1, (await avis()).join(" | "));
await page.screenshot({ path: `${OUT}/1-sommet.png` });
await page.keyboard.press("Escape");
await fermerAvis();

// ——— Lot 5 : rupture imposée le long d'une ligne tracée sur le terrain.
const ligne = await tracerLignes([{ x: 22, y: 7, z: 431 }, { x: 22, y: 28, z: 432 }]);
check("rupture : une ligne tracée sur le terrain", ligne.length === 1, `${ligne.length} arêtes`);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), ligne);
await page.waitForTimeout(800);
const pasRupture = await pas();
await porte("Shift+T", "Shift+M");
await attendreAvis("rupture|Rupture");
check("rupture (Maj+T, Maj+M) : imposée à la cote des lignes, en un pas", (await avis()).some((t) => /rupture.* imposés?, à la cote des lignes\.$/.test(t)) && (await pas()) === pasRupture + 1, (await avis()).join(" | "));
await page.screenshot({ path: `${OUT}/2-rupture.png` });
await fermerAvis();
await fermerPanneau();

// ——— Lot 6 : emprise en lignes bouclées, talus saisis, cote d'équilibre, plateforme, volumes.
const boucle = await tracerLignes([{ x: 8, y: 10, z: 431 }, { x: 18, y: 10, z: 431 }, { x: 18, y: 20, z: 432 }, { x: 8, y: 20, z: 432 }, { x: 8, y: 10, z: 431 }]);
check("terrassement : emprise de quatre lignes en boucle", boucle.length === 4, `${boucle.length} arêtes`);
await ouvrirPanneau("Terrassement");
await f.locator("#champ-talusDeblai").fill("1,5");
await f.locator("#champ-talusRemblai").fill("2");
await f.locator("#champ-talusRemblai").press("Tab");
await page.waitForTimeout(600);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), boucle);
await page.waitForTimeout(800);
const pasEquilibre = await pas();
await porte("Shift+T", "Shift+V");
await attendreAvis("^Cote d'équilibre proposée");
const cote = ((await avis()).map((t) => /^Cote d'équilibre proposée : (43\d,\d\d) m\. Elle est placée dans le champ ; posez la plateforme pour l'appliquer\.$/.exec(t)).find(Boolean) ?? [])[1] ?? "";
await page.waitForTimeout(800);
check("cote d'équilibre (Maj+T, Maj+V) : proposée au centimètre, placée dans le champ, rien n'est posé", cote !== "" && (await f.locator("#champ-cotePlateforme").inputValue()) === cote && (await pas()) === pasEquilibre, `${cote} · ${await f.locator("#champ-cotePlateforme").inputValue()} · ${(await avis()).join(" | ")}`);
await fermerAvis();
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), boucle);
await page.waitForTimeout(800);
const pasPlateforme = await pas();
await porte("Shift+T", "h");
await attendreAvis("^Plateforme posée");
check("plateforme (Maj+T, H) : posée à la cote, talus raccordés, en un pas", (await avis()).some((t) => t.startsWith(`Plateforme posée à ${cote} m (`) && /\(\d+,\d m²\), talus raccordés au terrain fini\.$/.test(t)) && (await pas()) === pasPlateforme + 1 && (await derniereOp()) === "Poser une plateforme", `${await derniereOp()} · ${(await avis()).join(" | ")}`);
check("le terrain naturel reste intact", (await naturel()) === naturelAvant);
await page.waitForTimeout(800);
const lignes = await f.locator("table tbody tr").allTextContents();
const nombre = (l) => Number((lignes.find((t) => t.startsWith(l)) ?? "").slice(l.length).replace(/[\s  ]/g, "").replace(",", "."));
check("volumes affichés : déblai et remblai positifs, solde nul à la cote d'équilibre (au mètre cube près)", nombre("Déblai") > 0 && nombre("Remblai") > 0 && Math.abs(nombre("Remblai") - nombre("Déblai")) <= 1.5, lignes.join(" | "));
await page.screenshot({ path: `${OUT}/3-plateforme.png` });
await fermerAvis();
const pasVolumes = await pas();
await porte("Shift+T", "v");
await attendreAvis("^Volumes : déblai ");
check("volumes (Maj+T, V) : recalculés sans modifier le dessin", (await avis()).some((t) => /^Volumes : déblai \d+,\d m³, remblai \d+,\d m³\.$/.test(t)) && (await pas()) === pasVolumes, (await avis()).join(" | "));

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`\n${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("\nRecette du terrassement : tous les contrôles passent.");
