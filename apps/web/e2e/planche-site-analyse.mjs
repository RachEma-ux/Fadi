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
 *    et trottoirs saisis.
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

await inscrireDansLaPage(page, `site-analyse-${Date.now()}@example.com`, "planche-site-analyse-ci-123", BASE);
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
const attendreAvis = (motif) => page.waitForFunction((m) => [...document.querySelectorAll("[data-planche-avis-extension] [data-planche-avis-texte]")].some((e) => new RegExp(m).test(e.textContent ?? "")), motif, { timeout: 30000 });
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

// ——— Panneau « Site et terrain » par la porte (Maj+T, Maj+T), relevé chargé et tracé.
await porte("Shift+T", "Shift+T");
const panneauSite = page.locator('[data-planche-panneau="extension:site:site"]');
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

// ——— Pente : classes saisies, légende, copie colorée.
await f.locator('button[role="tab"]:has-text("Analyse du terrain")').click();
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
await f.locator('button:has-text("Retirer les couleurs")').click();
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

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "\nRecette de l'analyse du terrain : tout est conforme." : `\n${echecs} contrôle(s) en échec.`);
process.exit(echecs === 0 ? 0 : 1);
