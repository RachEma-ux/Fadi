/**
 * Recette de l'analyse du terrain (famille F09, lot 1, point 77 validé le 30 novembre 2026) : extension « Site et
 * terrain », onglet « Analyse du terrain », dans la vraie Planche.
 *
 *  - un relevé de 64 points est tracé en terrain naturel ;
 *  - « Colorer le terrain » selon la pente (classes saisies) : légende de 4 classes avec pastilles, copie colorée en un
 *    pas, terrain naturel intact et sa balise masquée ;
 *  - Maj+T, Z (porte « Site ») colore par tranches d'altitude de 0,5 m : l'analyse précédente est remplacée, aucun
 *    triangle d'aire nulle n'est refusé par la Planche ;
 *  - « Retirer les couleurs » efface l'analyse et rend la balise visible ;
 *  - courbes de niveau depuis le terrain (équidistance 0,25 m) et grille de coordonnées (pas 10 m, axes locaux) ;
 *  - Maj+T, L active l'outil « Lire le terrain » : au survol, altitude, pente et orientation (non évaluée sans nord) ;
 *    deux clics donnent le dénivelé ;
 *  - une copie du tracé est drapée sur le terrain actif, annulée, puis retrouvée après réouverture.
 *  - (lot 2) une polyligne tracée sur le terrain sert d'axe au profil de voirie (Maj+T, Maj+R) : chaussée, bordures
 *    et trottoirs saisis ;
 *  - (lot 3) un contour de lignes bouclées rogne le terrain (Maj+T, K), la part dehors sur la balise « Hors périmètre »
 *    masquée ; les arbres d'un DXF sont posés (Maj+T, W), un arbre sans hauteur reste « non dimensionné ».
 *  - (lot 4) une parcelle en L tracée sur un niveau est déclarée ; Maj+T, I ouvre les ratios d'urbanisme : la table de
 *    règles sourcée est chargée, chaque ratio a son état, le tableau s'exporte en CSV ; le gabarit de l'extension
 *    « Gabarits et servitudes » se construit sur cette parcelle non convexe, découpée en deux parties convexes.
 *
 *   DATABASE_URL=… BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-site-analyse node apps/web/e2e/planche-site-analyse.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-site-analyse";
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

// L'extension du dépôt est déposée en base par la recette (la CI coupe le dépôt automatique : EXTENSIONS_DEPOT_AUTO=non).
const dbUrl = process.env.DATABASE_URL ?? "";
if (dbUrl === "" || !["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) {
  console.log("✗ DATABASE_URL local requis : la recette dépose l'extension « Site et terrain » en base");
// Les extensions du dépôt sont déposées en base par la recette (la CI coupe le dépôt automatique : EXTENSIONS_DEPOT_AUTO=non).
const dbUrl = process.env.DATABASE_URL ?? "";
if (dbUrl === "" || !["localhost", "127.0.0.1"].includes(new URL(dbUrl).hostname)) {
  console.log("✗ DATABASE_URL local requis : la recette dépose « Site et terrain » et « Gabarits et servitudes » en base");
  process.exit(1);
}
const pg = (await import("pg")).default;
const sql = new pg.Client({ connectionString: dbUrl });
await sql.connect();
for (const id of ["site"]) {
for (const id of ["site", "gabarits-servitudes"]) {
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

await inscrireDansLaPage(page, `site-analyse-${Date.now()}@example.com`, "planche-site-analyse-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/extensions`);
const liste = page.locator("[data-extensions-page]");
await liste.locator('[data-extensions-option="disponibles"]').click();
await liste.locator('[data-extension="site"] [data-extension-installer]').click();
await page.waitForTimeout(800);
await liste.locator('[data-extension="gabarits-servitudes"] [data-extension-installer]').click();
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
    if (await cadre.waitForSelector(`button[role="tab"][aria-selected="true"]:has-text("${nom}")`, { timeout: 3000 }).then(() => true, () => false)) return;
  }
};

// ——— Panneau « Site et terrain » par la porte (Maj+T, Maj+T), relevé chargé et tracé.
await porte("Shift+T", "Shift+T");
const panneauSite = page.locator('[data-planche-panneau="extension:site:site"]');
const f = panneauSite.frameLocator("iframe[data-planche-panneau-cadre]");
await page.waitForFunction(() => document.querySelectorAll("iframe").length > 0);
await page.waitForTimeout(1500);
// Le cadre du panneau « Site et terrain » (reconnu à son onglet, une autre extension pouvant avoir le sien).
let f = null;
for (let i = 0; i < 40 && !f; i++) {
  for (const x of page.frames()) if (x !== page.mainFrame() && (await x.locator('button[role="tab"]:has-text("Terrain depuis des points")').count().catch(() => 0))) f = x;
  if (!f) await page.waitForTimeout(300);
}
await f.locator('button:has-text("Charger le relevé")').click();
const fen = page.locator('[data-planche-fichier-extension="ouvrir"]');
await fen.waitFor();
await fen.locator("[data-planche-fichier-champ]").setInputFiles({ name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(releve) });
await page.waitForTimeout(1500);
await f.locator('button:has-text("Tracer le terrain")').click();
await attendreAvis("Terrain tracé");
check("terrain naturel tracé depuis le relevé", (await noms()).includes("Terrain naturel"), (await noms()).join(", "));
await fermerAvis();

// ——— Pente : classes saisies, légende, copie colorée.
await onglet(f, "Analyse du terrain");
await page.waitForTimeout(600);
await f.locator("#champ-classes").fill("5 ; 10 ; 20");
await f.locator("#champ-equidistance").fill("0,25");
await f.locator("#champ-pasGrille").fill("10");
await page.waitForTimeout(500);
const pasAvant = await pas();
await f.locator('button:has-text("Colorer le terrain")').click();
await attendreAvis("selon la pente");
await page.waitForTimeout(500);
check("pente : 4 classes, légende avec pastilles", (await f.locator("td .pastille, .pastille").count()) === 4, `${await f.locator(".pastille").count()} pastilles`);
check("pente : copie colorée en un seul pas, terrain naturel intact", (await pas()) === pasAvant + 1 && (await derniereOp()) === "Colorer le terrain" && JSON.stringify(await noms()) === JSON.stringify(["Analyse du terrain — la pente", "Terrain naturel"]), `${await derniereOp()} · ${(await noms()).join(", ")}`);
check("pente : balise du terrain masquée le temps de l'analyse", (await balises())["Terrain naturel"] === false && (await balises())["Analyse du terrain"] === true, JSON.stringify(await balises()));
await page.screenshot({ path: `${OUT}/1-pente.png` });
await fermerAvis();

// ——— Altitude par la porte (Maj+T, Z) : remplace l'analyse, aucun triangle refusé.
await f.locator("#champ-analyse").selectOption("altitude");
await page.waitForTimeout(600);
await f.locator("#champ-tranche").fill("0,5");
await page.waitForTimeout(600);
await porte("Shift+T", "z");
await attendreAvis("selon l'altitude|aire nulle");
const a2 = await avis();
check("altitude (Maj+T, Z) : 7 tranches de 0,5 m, aucun triangle d'aire nulle refusé", a2.some((t) => /selon l'altitude : 7 classes/.test(t)) && !a2.some((t) => /aire nulle/.test(t)), a2.join(" | "));
check("altitude : une seule analyse à la fois", JSON.stringify(await noms()) === JSON.stringify(["Analyse du terrain — l'altitude", "Terrain naturel"]), (await noms()).join(", "));
await page.screenshot({ path: `${OUT}/2-altitude.png` });
await fermerAvis();

// ——— Retirer les couleurs.
// Le panneau se redessine à chaque changement du dessin : un clic tombé pendant un redessin est relancé.
for (let essai = 0; essai < 3; essai++) {
  await f.locator('button:has-text("Retirer les couleurs")').click();
  const vu = await page.waitForFunction(() => [...document.querySelectorAll("[data-planche-avis-extension] [data-planche-avis-texte]")].some((e) => /Analyse retirée/.test(e.textContent ?? "")), null, { timeout: 8000 }).then(() => true, () => false);
  if (vu) break;
}
await attendreAvis("Analyse retirée");
check("retirer : l'analyse est effacée, la balise du terrain de nouveau visible", JSON.stringify(await noms()) === JSON.stringify(["Terrain naturel"]) && (await balises())["Terrain naturel"] === true, JSON.stringify(await balises()));
await fermerAvis();

// ——— Courbes depuis le terrain, grille de coordonnées.
await f.locator('button:has-text("Tracer les courbes")').click();
await attendreAvis("courbes tracées");
check("courbes de niveau depuis le terrain, équidistance saisie", (await avis()).some((t) => /^12 courbes tracées depuis le terrain, équidistance 0,25 m\./.test(t)), (await avis()).join(" | "));
await fermerAvis();
await f.locator('button:has-text("Tracer la grille")').click();
await attendreAvis("Grille tracée");
check("grille : axes locaux dits tels quels (système non déclaré)", (await avis()).some((t) => /Grille tracée : 10 lignes, axes locaux du dessin/.test(t)), (await avis()).join(" | "));
const etiquettesGrille = Object.values((await modele()).annotations?.textes ?? {}).map((t) => t.texte);
check("grille : étiquettes x / y", etiquettesGrille.includes("x 0") && etiquettesGrille.includes("y 40"), etiquettesGrille.join(", "));
await page.screenshot({ path: `${OUT}/3-courbes-grille.png` });
await fermerAvis();

// ——— Outil « Lire le terrain » (Maj+T, L).
await panneauSite.locator("button.canevas-fermer").click();
await panneauSite.waitFor({ state: "hidden" });
await page.locator('button:has-text("Cadrer")').click();
await page.waitForTimeout(800);
const pasLecture = await pas();
await porte("Shift+T", "l");
await page.waitForFunction(() => /Survolez le terrain/.test(document.querySelector(".planche-consigne")?.textContent ?? ""), null, { timeout: 15000 });
check("Maj+T, L active l'outil « Lire le terrain »", /extension:site:lire-terrain/.test((await vue.getAttribute("data-planche-curseur")) ?? ""), await vue.getAttribute("data-planche-curseur"));
const toile = await page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => {
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return { x: toile.x + e.x, y: toile.y + e.y };
};
const etiquettes = () => page.locator(".planche-etiquettes > *").allTextContents();
const attendreEtiquette = (motif) => page.waitForFunction((m) => [...document.querySelectorAll(".planche-etiquettes > *")].some((e) => new RegExp(m).test(e.textContent ?? "")), motif, { timeout: 15000 });
const A = await ecran({ x: 12, y: 12, z: 431.2 });
const B = await ecran({ x: 27, y: 22, z: 432.8 });
await page.mouse.move(A.x, A.y, { steps: 5 });
await attendreEtiquette("^z \\d+,\\d\\d m · pente \\d+,\\d % · orientation non évaluée$").catch(() => {});
check("au survol : altitude, pente, orientation non évaluée sans nord", (await etiquettes()).some((t) => /^z 43\d,\d\d m · pente \d+,\d % · orientation non évaluée$/.test(t)), (await etiquettes()).join(" | "));
await page.mouse.click(A.x, A.y);
await page.waitForTimeout(500);
await page.mouse.move(B.x, B.y, { steps: 5 });
await page.mouse.click(B.x, B.y);
await attendreEtiquette("^dénivelé ").catch(() => {});
check("deux clics : dénivelé, distance et pente", (await etiquettes()).some((t) => /^dénivelé \+\d,\d\d m · distance \d+,\d\d m · pente \d+,\d %$/.test(t)), (await etiquettes()).join(" | "));
check("la lecture ne modifie pas le dessin", (await pas()) === pasLecture);
await page.screenshot({ path: `${OUT}/4-lire.png` });


// ——— F09 lot 2a : sauvegarde et réouverture via l’API et l’interface réelles, sur la fixture ci-dessus.
{
  const source = await modele();
  const traceId = "a" + (source.prochainId + 2);
  const a = "s" + source.prochainId, b = "s" + (source.prochainId + 1);
  source.prochainId += 3;
  source.racine.sommets[a] = { id: a, position: { x: 8, y: 15, z: 436 } };
  source.racine.sommets[b] = { id: b, position: { x: 25, y: 15, z: 436 } };
  source.racine.aretes[traceId] = { id: traceId, a, b };
  const ouvrirSauvegarde = async (id, nom, m) => {
    const r = await context.request.put(BASE + "/sandbox/planches/" + id, { data: { nom, modele: m, versionBase: 0, operations: [] } });
    if (!r.ok()) throw new Error("Sauvegarde " + id + ": " + r.status());
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator("[data-planche-ouvrir-compte='" + id + "']").click();
    await page.waitForFunction((id) => Object.hasOwn(window.fadiPlanche.modele().racine.aretes, id), traceId);
  };
  await ouvrirSauvegarde("fdrapageessai01", "Essai de drapage", source);
  await page.locator("[data-planche-cadrer]").first().click();
  await vue.focus();
  await page.keyboard.press("Space");
  const point = await page.evaluate(() => window.fadiPlanche.versEcran({ x: 16.5, y: 15, z: 436 }));
  const canvas = await page.locator("[data-planche-vue] canvas").boundingBox();
  if (!point || !canvas) throw new Error("Tracé non visible");
  await page.mouse.click(canvas.x + point.x, canvas.y + point.y);
  await page.waitForFunction((id) => window.fadiPlanche.selection().includes(id), traceId);
  await page.locator('[data-planche-panneau-icone="extension:site:site"]').click();
  await panneauSite.waitFor();
  await f.getByRole("tab", { name: "Analyse du terrain", exact: true }).click();
  const boutonDrapage = f.getByRole("button", { name: "Draper une copie du tracé", exact: true });
  await boutonDrapage.waitFor();
  check("drapage : le bouton reste accessible dans le panneau", await boutonDrapage.isEnabled());
  await panneauSite.locator("button.canevas-fermer").click();
  await panneauSite.waitFor({ state: "hidden" });
  await vue.focus();
  const avantDrapage = await pas();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+T");
  const entreeDrapage = page.locator('[data-planche-deux-temps-commande="extension:site:draper-trace"]');
  await entreeDrapage.waitFor();
  check("drapage : entrée et raccourci R dans la porte Site", /Draper une copie du tracé/.test(await entreeDrapage.innerText()) && (await entreeDrapage.locator("kbd").allTextContents()).includes("R"));
  // Observer seulement la première demande du nouveau cadre : elle doit lire, pas choisir un onglet.
  await page.evaluate(() => {
    delete window.etatInitialDrapage;
    const observer = (ev) => {
      const cadre = document.querySelector('[data-planche-panneau="extension:site:site"] iframe[data-planche-panneau-cadre]');
      if (!cadre || ev.source !== cadre.contentWindow || ev.data?.fadi !== "action" || ev.data.nom !== "etat") return;
      window.etatInitialDrapage = ev.data.donnees;
      window.removeEventListener("message", observer);
    };
    window.addEventListener("message", observer);
  });
  await page.keyboard.press("r");
  await attendreAvis("Copie drapée");
  await panneauSite.waitFor();
  const ongletDrapage = f.getByRole("tab", { name: "Analyse du terrain", selected: true, exact: true });
  await page.waitForFunction(() => window.etatInitialDrapage !== undefined);
  const lectureInitiale = await page.evaluate(() => window.etatInitialDrapage);
  check("drapage par R : le cadre ne remplace pas l’onglet du worker au démarrage", lectureInitiale?.langue === "fr" && !Object.hasOwn(lectureInitiale, "onglet") && !Object.hasOwn(lectureInitiale, "valeurs"), JSON.stringify(lectureInitiale));
  await ongletDrapage.waitFor();
  await f.locator("#champ-analyse").waitFor();
  check("drapage par R : ouvre le panneau sur Analyse du terrain", await ongletDrapage.isVisible());
  // Un clic, contrairement à l’amorçage, doit encore transmettre et appliquer l’onglet choisi.
  await f.getByRole("tab", { name: "Terrain depuis des points", exact: true }).click();
  await f.getByRole("button", { name: "Charger le relevé", exact: true }).waitFor();
  check("drapage par R : le clic volontaire peut encore choisir Terrain", await f.getByRole("tab", { name: "Terrain depuis des points", selected: true, exact: true }).isVisible());
  const apres = await modele();
  const copie = Object.values(apres.racine.occurrences).find((o) => apres.definitions[o.definition].nom === "Tracé drapé");
  check("drapage : copie distincte et tracé original conservé en un pas", !!copie && Object.hasOwn(apres.racine.aretes, traceId) && (await pas()) === avantDrapage + 1);
  if (!copie) throw new Error("L’avis de succès n’a pas créé de groupe « Tracé drapé ».");
  await panneauSite.locator("button.canevas-fermer").click();
  await panneauSite.waitFor({ state: "hidden" });
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((id) => !Object.hasOwn(window.fadiPlanche.modele().racine.occurrences, id), copie.id);
  check("Annuler retire seulement la copie", Object.hasOwn((await modele()).racine.aretes, traceId));
  await ouvrirSauvegarde("fdrapageessai02", "Drapage enregistré", apres);
  await page.waitForFunction((id) => Object.hasOwn(window.fadiPlanche.modele().racine.occurrences, id), copie.id);
  check("la réouverture restaure le groupe drapé et ses arêtes", Object.keys((await modele()).definitions[copie.definition].contenu.aretes).length > 0);
}
// ——— Lot 2 : balayer un profil de voirie le long d'une polyligne tracée sur le terrain (le drapage est celui du lot 2a).
await page.keyboard.press("Escape");
await page.locator("[data-planche-vue]").focus();
const avantAxe = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.aretes));
await page.keyboard.press("l");
for (const q of [{ x: 5, y: 6, z: 431 }, { x: 15, y: 16, z: 431.5 }, { x: 28, y: 24, z: 432.5 }]) {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(300);
}
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
const axe = await page.evaluate((avant) => Object.keys(window.fadiPlanche.modele().racine.aretes).filter((k) => !avant.includes(k)), avantAxe);
check("lot 2 : polyligne de deux lignes tracée à la racine", axe.length === 2, `${axe.length} arêtes`);
await page.evaluate(() => {
  let e = document.querySelector("iframe");
  while (e.parentElement && e.parentElement.getBoundingClientRect().width < 700) e = e.parentElement;
  e.style.visibility = "";
});
await f.locator('button[role="tab"]:has-text("Poser et voirie")').click();
await onglet(f, "Draper et poser");
await page.waitForTimeout(600);
await f.locator("#champ-chaussee").fill("6");
await f.locator("#champ-trottoir").fill("1,5");
await f.locator("#champ-bordure").fill("0,15");
await f.locator("#champ-devers").fill("2,5");
await page.waitForTimeout(500);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), axe);
await page.waitForTimeout(800);
await porte("Shift+T", "Shift+R");
await attendreAvis("Profil de voirie|sort du terrain");
check("profil de voirie (Maj+T, Maj+R) : balayé le long de l'axe drapé, groupe « Voirie » à part", (await avis()).some((t) => /^Profil de voirie balayé sur \d+,\d\d m le long de l'axe drapé ; pente en long jusqu'à \d+,\d %\. Le terrain n'est pas modifié\.$/.test(t)) && (await noms()).includes("Voirie — chaussée 6 m"), (await avis()).join(" | "));
await page.screenshot({ path: `${OUT}/5-draper-voirie.png` });
await fermerAvis();

// ——— Lot 3 : rogner au périmètre (contour en lignes bouclées), puis arbres du relevé DXF.
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("l");
for (const q of [{ x: 8, y: 8, z: 431 }, { x: 28, y: 8, z: 431 }, { x: 28, y: 28, z: 433 }, { x: 8, y: 28, z: 431 }, { x: 8, y: 8, z: 431 }]) {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(300);
}
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
const boucle = await page.evaluate((avant) => Object.keys(window.fadiPlanche.modele().racine.aretes).filter((k) => !avant.includes(k)), axe);
check("lot 3 : contour de quatre lignes en boucle", boucle.length === 4, `${boucle.length} arêtes`);
await onglet(f, "Périmètre et arbres");
await page.waitForTimeout(600);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), boucle);
await page.waitForTimeout(800);
const pasRogner = await pas();
await porte("Shift+T", "k");
await attendreAvis("Périmètre appliqué|contour");
check("rogner (Maj+T, K) : terrain coupé au contour en un pas, part dehors masquée", (await avis()).some((t) => /^Périmètre appliqué : 1 terrain coupé, \d+ objets? hors du périmètre masqués? \(balise « Hors périmètre »\)/.test(t)) && (await pas()) === pasRogner + 1 && (await balises())["Hors périmètre"] === false, (await avis()).join(" | "));
// Emprises en plan (coordonnées du dessin) du contour tracé et du terrain gardé.
const emprises = await page.evaluate((ids) => {
  const m = window.fadiPlanche.modele();
  const boite = (pts) => [Math.min(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.y))];
  const r = m.racine;
  const contour = boite(ids.flatMap((id) => [r.sommets[r.aretes[id].a].position, r.sommets[r.aretes[id].b].position]));
  const o = Object.values(r.occurrences).find((k) => m.definitions[k.definition].nom === "Terrain naturel");
  const t = o.transformation;
  const terrain = boite(Object.values(m.definitions[o.definition].contenu.sommets).map((v) => ({ x: v.position.x + t[3], y: v.position.y + t[7] })));
  return { contour, terrain };
}, boucle);
const { contour: bc, terrain: bt } = emprises;
check("rogner : le terrain gardé tient dans le périmètre", bt[0] >= bc[0] - 1e-6 && bt[1] <= bc[1] + 1e-6 && bt[2] >= bc[2] - 1e-6 && bt[3] <= bc[3] + 1e-6, `contour ${bc.map((v) => v.toFixed(2)).join(" ")} · terrain ${bt.map((v) => v.toFixed(2)).join(" ")}`);
// Les arbres du relevé sont placés au centre du contour (là où le terrain est gardé).
const cx = (bc[0] + bc[1]) / 2, cy = (bc[2] + bc[3]) / 2;
await page.screenshot({ path: `${OUT}/6-perimetre.png` });
await fermerAvis();
const L = [0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 6, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES"];
L.push(0, "INSERT", 8, "ARBRES", 66, 1, 2, "ARBRE", 10, cx - 2, 20, cy - 2, 30, 0, 0, "ATTRIB", 8, "ARBRES", 2, "HOUPPIER", 1, "5", 0, "ATTRIB", 8, "ARBRES", 2, "HAUTEUR", 1, "9", 0, "ATTRIB", 8, "ARBRES", 2, "TRONC", 1, "0,35", 0, "SEQEND");
L.push(0, "CIRCLE", 8, "ARBRES", 10, cx + 2, 20, cy + 2, 30, 0, 40, 2.5);
L.push(0, "LINE", 8, "LIMITE", 10, 0, 20, 0, 30, 0, 11, 35, 21, 0, 31, 0, 0, "ENDSEC", 0, "EOF");
await onglet(f, "Courbes de niveau");
await page.waitForTimeout(600);
await f.locator('button:has-text("Charger le DXF")').click();
const fenDxf = page.locator('[data-planche-fichier-extension="ouvrir"]');
await fenDxf.waitFor();
await fenDxf.locator("[data-planche-fichier-champ]").setInputFiles({ name: "arbres.dxf", mimeType: "application/dxf", buffer: Buffer.from(L.join("\r\n") + "\r\n") });
await attendreAvis("DXF chargé");
await fermerAvis();
await onglet(f, "Périmètre et arbres");
await page.waitForTimeout(800);
await f.locator("#champ-calqueArbres").selectOption("ARBRES");
await page.waitForTimeout(800);
await porte("Shift+T", "w");
await attendreAvis("arbres? posés?|Aucun arbre");
check("arbres (Maj+T, W) : taille lue, posé à la cote du terrain ; l'autre non dimensionné, marqué d'un texte", (await avis()).some((t) => t === "1 arbre posé à la cote du terrain ; 1 non dimensionné (texte à leur place).") && (await noms()).includes("Arbres existants") && Object.values((await modele()).annotations?.textes ?? {}).some((t) => t.texte === "Arbre non dimensionné"), (await avis()).join(" | "));
await page.screenshot({ path: `${OUT}/7-arbres.png` });

// ——— Lot 4 : parcelle en L tracée sur un niveau (au-dessus du terrain et des arbres), ratios d'urbanisme, gabarit non convexe.
await fermerAvis();
await page.locator("[data-planche-panneau-icone='niveaux']").click();
const pn = page.locator("[data-planche-niveaux]");
await pn.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await pn.locator("[data-planche-niveau-champ='altitude']").fill("445");
await pn.locator("[data-planche-niveau-champ='hauteur']").fill("3");
await pn.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 1);
await pn.locator("[data-planche-commande='travailler-niveau']").first().click();
await page.waitForTimeout(500);
const facesAvant = Object.keys((await modele()).racine.faces);
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("l");
const LP = [[12, 12], [22, 12], [22, 17], [17, 17], [17, 22], [12, 22], [12, 12]];
// Points saisis en coordonnées absolues dans Mesures : rien n'accroche au terrain ni aux arbres.
for (const [x, y] of LP) {
  await page.keyboard.type(`[${x};${y};445]`);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
}
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
const parcelleL = Object.keys((await modele()).racine.faces).filter((k) => !facesAvant.includes(k));
check("lot 4 : parcelle en L tracée (une face)", parcelleL.length === 1, parcelleL.join(" "));
// Le panneau Niveaux a pris la colonne : la porte rouvre « Site et terrain » (Maj+T, Maj+T), puis l'onglet de l'unité foncière.
await porte("Shift+T", "Shift+T");
let f4 = null;
for (let i = 0; i < 40 && !f4; i++) {
  for (const x of page.frames()) if (x !== page.mainFrame() && (await x.locator('button[role="tab"]:has-text("Unité foncière")').count().catch(() => 0))) f4 = x;
  if (!f4) await page.waitForTimeout(300);
}
await onglet(f4, "Unité foncière");
await page.waitForTimeout(500);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), parcelleL);
await page.waitForTimeout(500);
await f4.locator('button:has-text("Déclarer la parcelle")').click();
const saisie = page.locator("[data-planche-saisie-extension]");
await saisie.waitFor();
await saisie.locator('[data-saisie-champ="reference"]').fill("AB 4");
await saisie.locator('[data-saisie-champ="contenance"]').fill("75");
await saisie.locator("[data-planche-saisie-valider]").click();
await attendreAvis("Parcelle « AB 4 » déclarée");
await fermerAvis();
await porte("Shift+T", "i");
await f4.locator('button[role="tab"][aria-selected="true"]:has-text("Ratios d\'urbanisme")').waitFor();
check("Maj+T, I ouvre l'onglet « Ratios d'urbanisme » ; terrain mesuré 75,0 m²", (await f4.locator("#resultats").textContent()).includes("75,0 m²"), await f4.locator("#resultats").textContent());
const SRC = "Recette : valeur d'essai, pas un texte réglementaire";
const URBA = { format: "fadi-regles-urbanisme/1", commune: "Essai", zone: "UB", version: "1", date: "2026-11-30", regles: { emprise: { valeur: 30, source: SRC, relu: true }, densite: { valeur: 0.6, source: SRC, relu: true }, pleineTerre: { valeur: 20, source: SRC }, hauteurCoupe: { valeur: 1, source: SRC, relu: true } } };
await f4.locator('button:has-text("Charger la table de règles")').click();
const fenTable = page.locator('[data-planche-fichier-extension="ouvrir"]');
await fenTable.waitFor();
await fenTable.locator("[data-planche-fichier-champ]").setInputFiles({ name: "regles-urbanisme.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(URBA)) });
await attendreAvis("Table de règles");
await f4.locator('#lignes td:has-text("≤ 30,0 %")').waitFor();
const lignesRatios = await f4.locator("#lignes tr").evaluateAll((l) => l.map((tr) => [...tr.children].map((td) => td.textContent)));
check("table chargée et archivée ; trois ratios avec règle et état (non évalué sans balise ni pleine terre)", (await avis()).includes("Table de règles chargée et archivée : 4 règles lues.") && JSON.stringify(lignesRatios.map((l) => [l[0], l[2], l[3]])) === JSON.stringify([["Emprise au sol / terrain", "≤ 30,0 %", "Non évalué"], ["Surface coupée des niveaux / terrain", "≤ 0,60", "Non évalué"], ["Pleine terre / terrain", "≥ 20,0 % · non relue", "Non évalué"]]), JSON.stringify(lignesRatios) + " | " + (await avis()).join(" | "));
await fermerAvis();
const enregistrer = page.locator('[data-planche-fichier-extension="enregistrer"]');
await f4.locator('button:has-text("Exporter le tableau (CSV)")').click();
await enregistrer.waitFor();
check("export CSV : nom et en-tête avec la source et l'état", (await enregistrer.locator("[data-planche-fichier-nom]").textContent()) === "ratios-urbanisme.csv" && (await enregistrer.locator("[data-planche-fichier-apercu]").textContent()).startsWith("Ratio;Projet;Règle;Source;Relue;État"), await enregistrer.locator("[data-planche-fichier-apercu]").textContent());
await page.screenshot({ path: `${OUT}/8-ratios.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(400);
await fermerAvis();
// Gabarit sur la parcelle en L (extension « Gabarits et servitudes », Ctrl+Alt+H).
await vue.click({ position: { x: 500, y: 40 } });
await page.keyboard.press("Control+Alt+H");
let g = null;
for (let i = 0; i < 30 && !g; i++) {
  for (const x of page.frames()) if (x !== page.mainFrame() && (await x.locator('button[role="tab"]:has-text("Servitudes")').count().catch(() => 0))) g = x;
  if (!g) await page.waitForTimeout(300);
}
const GAB = { format: "fadi-regles-gabarit/1", jeux: [{ id: "plu", nature: "PLU", commune: "Essai", version: "1", date: "2026-11-30", regles: { hauteur: { valeur: 9, source: SRC, relu: true }, limites: { separative: { retrait: 1, source: SRC, relu: true } } } }] };
await g.locator('button:has-text("Charger la table des règles")').first().click();
const fenGab = page.locator('[data-planche-fichier-extension="ouvrir"]');
await fenGab.waitFor();
await fenGab.locator("[data-planche-fichier-champ]").setInputFiles({ name: "regles-gabarit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(GAB)) });
await attendreAvis("^Table chargée");
await fermerAvis();
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), parcelleL);
await page.waitForTimeout(400);
await g.locator('button:has-text("Retenir la parcelle")').click();
await attendreAvis("Parcelle retenue");
check("gabarit : la parcelle en L (non convexe) est retenue", (await avis()).includes("Parcelle retenue : 75,00 m²."), (await avis()).join(" | "));
await fermerAvis();
await g.locator('button:has-text("Construire le gabarit")').click();
await attendreAvis("Gabarit construit|aucun volume");
const resGab = await g.locator("#resultats").textContent();
check("gabarit construit sur deux parties convexes, emprise sous la parcelle", (await avis()).some((t) => /^Gabarit construit : \d+ m³\.$/.test(t)) && /Parties convexes \(parcelle non convexe\)\s*2/.test(resGab) && (await noms()).some((n) => n.startsWith("Gabarit PLU")), (await avis()).join(" | ") + " | " + resGab);
await page.screenshot({ path: `${OUT}/9-gabarit-l.png` });

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "\nRecette de l'analyse du terrain : tout est conforme." : `\n${echecs} contrôle(s) en échec.`);
process.exit(echecs === 0 ? 0 : 1);
