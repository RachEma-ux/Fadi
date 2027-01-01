/**
 * Recette « Étude solaire et diagramme 3D » de la Planche (famille F17 « Analyses », lots 1 et 2 ; maquettes
 * `analyses/familles/F17-Analyses/maquettes/f17-lot1a` à `f17-lot2b`, validées le 29 novembre 2026, point 34) :
 * - Étude solaire (Ctrl+Maj+Espace, Maj+T, E) : dates et heures dans Ombres, une scène par date et par heure depuis la
 *   vue courante, en un pas ; scène du même nom gardée ; date du calendrier ajoutée ; refus motivé ;
 * - Série d'images (Maj+T, Maj+E) : scènes cochées, un seul .zip, images nommées comme les scènes, pied d'image ;
 * - Diagramme solaire 3D (Maj+T, D) : quatre courses, heures, cardinaux, soleil du moment, rayon par Mesures et par la
 *   poignée glissée, affichage seul ; « Poser dans le modèle » (Maj+T, Maj+D) : groupe sous la balise « Étude solaire » ;
 * - Course solaire depuis un point : la date des Ombres en quatrième course, périodes masquées dans Ombres ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-etude-solaire node apps/web/e2e/planche-etude-solaire.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-etude-solaire";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
// Fuseau du navigateur fixé : la liste des fuseaux et l'heure légale ne dépendent pas de la machine de recette.
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text().slice(0, 300));
});
await inscrireDansLaPage(page, `etude-solaire-${Date.now()}@example.com`, "planche-etude-solaire-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
const toile = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => {
  const b = await toile();
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return { x: b.x + e.x, y: b.y + e.y };
};
const survoler = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  return e;
};
const cliquer = async (q) => {
  const e = await survoler(q);
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(40);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
};
const fermerPanneau = async () => {
  if (await racine.locator("section.planche-panneau .canevas-fermer").count()) await racine.locator("section.planche-panneau .canevas-fermer").first().click();
  await page.waitForTimeout(150);
};
const icone = async (id) => {
  await racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
  await page.waitForTimeout(200);
};
/** Altitudes (z) extrêmes des sommets de la racine. */
const zRacine = async () => {
  const c = (await modele()).racine;
  const z = Object.values(c.sommets).map((s) => s.position.z);
  return { min: Math.round(Math.min(...z) * 1000) / 1000, max: Math.round(Math.max(...z) * 1000) / 1000 };
};
const faceA = async (z) => {
  const c = (await modele()).racine;
  return Object.values(c.faces).find((f) => f.exterieur.every((s) => Math.abs(c.sommets[s].position.z - z) < 1e-6))?.id ?? null;
};

// Boîte 4 × 3 × 3 en géométrie libre (rectangle au sol, Pousser/Tirer).
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 2, y: 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 0 });
await saisir("3");
await page.keyboard.press("Escape");
const zMax = async () => Math.max(...Object.values((await modele()).racine.sommets).map((s) => s.position.z));
check("boîte 4 × 3 × 3 dessinée", (await zMax()) === 3);

// Emplacement déclaré (Genève, exemple de recette), fuseau Europe/Zurich, date des Ombres le 15 août à 14 h 30.
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await icone("emplacement");
const lieu = racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Parcelle exemple"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForTimeout(400);
await icone("ombres");
const ombres = racine.locator("[data-planche-ombres]");
await ombres.locator("[data-planche-ombres-fuseau]").selectOption("Europe/Zurich");
await ombres.locator('[data-planche-option="date"]').fill("2026-08-15");
await ombres.locator('[data-planche-option="heure"]').fill("14.5");
await ombres.locator('[data-planche-option="heure"]').dispatchEvent("input");
await page.waitForTimeout(300);

// 1. Étude solaire (lot 1) : trois dates proposées, de 9:00 à 17:00 par 2 h = 15 scènes.
const etude = racine.locator("[data-planche-etude-solaire]");
check("Étude solaire : section dans le panneau Ombres", (await etude.count()) === 1);
check("Étude solaire : 21 mars, 21 juin, 21 décembre proposés", (await etude.locator("[data-planche-etude-date]").allTextContents()).join("|") === "21 mars|21 juin|21 décembre", (await etude.locator("[data-planche-etude-date]").allTextContents()).join("|"));
const compte = async () => (await etude.locator("[data-planche-etude-compte] b").innerText()).trim();
check("Étude solaire : 3 dates × 5 heures = 15", (await compte()) === "3 dates × 5 heures = 15", await compte());
check("Étude solaire : heures légales (fuseau déclaré)", (await etude.innerText()).includes("Heures (heure légale)"));
check("Étude solaire : bouton « Créer les scènes » avec son raccourci", (await etude.locator('[data-planche-commande="etude-solaire"]').innerText()).includes("Maj+T, E"));
await etude.screenshot({ path: `${OUT}/1-etude-solaire-panneau.png` });
await vue.focus();
const scenes = async () => Object.values((await modele()).annotations?.scenes ?? {});
const commande = async (...touches) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press("Shift+T");
  await page.waitForTimeout(80);
  for (const t of touches) await page.keyboard.press(t);
  await page.waitForTimeout(300);
};
await commande("e");
let s = await scenes();
check("Étude solaire : Ctrl+Maj+Espace, Maj+T, E crée 15 scènes", s.length === 15, String(s.length));
const juin13 = s.find((x) => x.nom === "21 juin, 13:00");
check("Étude solaire : scène « 21 juin, 13:00 » avec date, heure et année du soleil", !!juin13 && juin13.soleil?.jour === 172 && juin13.soleil?.heure === 13 && juin13.soleil?.annee === 2026 && juin13.ombres === true, JSON.stringify(juin13?.soleil));
await page.keyboard.press("Control+z");
await page.waitForTimeout(250);
check("Étude solaire : un seul pas d'annulation pour les 15 scènes", (await scenes()).length === 0, String((await scenes()).length));
await commande("e");
await commande("e");
check("Étude solaire : relancée, les scènes du même nom sont gardées (pas de doublon)", (await scenes()).length === 15, String((await scenes()).length));
// Date du calendrier ajoutée : le 15 août, 4 × 5 = 20 ; seules les 5 nouvelles sont créées.
await etude.locator("[data-planche-etude-ajouter-date]").click();
await etude.locator("[data-planche-etude-calendrier]").fill("2026-08-15");
await page.waitForTimeout(150);
check("Étude solaire : date du calendrier ajoutée (4 × 5 = 20)", (await compte()) === "4 dates × 5 heures = 20", await compte());
await commande("e");
check("Étude solaire : 5 scènes du 15 août ajoutées, 15 gardées", (await scenes()).length === 20 && (await scenes()).some((x) => x.nom === "15 août, 17:00"), String((await scenes()).length));
// Refus motivé : trop de scènes (0:00 à 23:45 par quart d'heure).
await etude.locator("[data-planche-etude-de]").fill("00:00");
await etude.locator("[data-planche-etude-a]").fill("23:45");
await etude.locator("[data-planche-etude-pas]").selectOption("0.25");
await page.waitForTimeout(150);
check("Étude solaire : trop de scènes, refus motivé affiché", (await etude.locator("[data-planche-etude-refus]").innerText()).includes("Trop de scènes"), await etude.locator("[data-planche-etude-refus]").innerText().catch(() => ""));
await etude.locator("[data-planche-etude-de]").fill("09:00");
await etude.locator("[data-planche-etude-a]").fill("17:00");
await etude.locator("[data-planche-etude-pas]").selectOption("2");
await page.waitForTimeout(150);
check("Étude solaire : réglage rétabli (20 scènes)", (await compte()) === "4 dates × 5 heures = 20", await compte());

// 2. Série d'images (lot 1) : scènes cochées, une image PNG par scène dans un seul .zip, pied d'image.
await icone("scenes");
const panScenes = racine.locator("[data-planche-liste-scenes]");
check("Série : chaque scène a sa case, cochée par défaut", (await panScenes.locator("[data-planche-scene-cochee]:checked").count()) === 20);
check("Série : « soleil gardé » sur les scènes de l'étude", (await panScenes.innerText()).includes("soleil gardé"));
// On garde deux scènes à la même heure : été (UTC+2) et hiver (UTC+1).
const ids = (await scenes()).filter((x) => x.nom !== "21 décembre, 13:00" && x.nom !== "21 juin, 13:00").map((x) => x.id);
for (const id of ids) await panScenes.locator(`[data-planche-scene-cochee="${id}"]`).uncheck();
const serie = racine.locator("[data-planche-serie-images]");
check("Série : 2 scènes cochées", (await serie.locator("[data-planche-serie-cochees] b").innerText()).trim() === "2");
await serie.screenshot({ path: `${OUT}/2-serie-images-panneau.png` });
// S’écarter de la caméra mémorisée dans les scènes avant l’export.
await vue.hover();
await page.mouse.wheel(0, -220);
await page.waitForTimeout(150);
const etatVue = () => page.evaluate(() => ({ options: window.fadiPlanche.options(), camera: window.fadiPlanche.camera() }));
const avant = await etatVue();
// putImageData reçoit les pixels du rendu WebGL immédiatement après la lecture hors écran.
await page.evaluate(() => {
  const prototype = CanvasRenderingContext2D.prototype;
  const pixels = prototype.putImageData;
  const texte = prototype.fillText;
  const captures = [], pieds = [];
  prototype.putImageData = function (...args) {
    const { jour, heure, decalage } = window.fadiPlanche.options();
    captures.push({ jour, heure, decalage });
    return pixels.apply(this, args);
  };
  prototype.fillText = function (...args) {
    if (String(args[0]).includes("heure légale (Europe/Zurich, UTC")) pieds.push(args[0]);
    return texte.apply(this, args);
  };
  window.verifierExportSolaire = () => {
    prototype.putImageData = pixels;
    prototype.fillText = texte;
    delete window.verifierExportSolaire;
    return { captures, pieds };
  };
});
const [telechargement] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), commande("Shift+E")]);
const chemin = `${OUT}/serie.zip`;
await telechargement.saveAs(chemin);
const { readFileSync, writeFileSync } = await import("node:fs");
const zip = readFileSync(chemin);
// Entrées du .zip lues dans le répertoire central (signature PK\x01\x02) : noms et tailles.
const entrees = [];
for (let i = 0; i + 46 < zip.length; i++) {
  if (zip.readUInt32LE(i) !== 0x02014b50) continue;
  const taille = zip.readUInt32LE(i + 24);
  const n = zip.readUInt16LE(i + 28);
  const local = zip.readUInt32LE(i + 42);
  entrees.push({ nom: zip.subarray(i + 46, i + 46 + n).toString("utf8"), taille, local });
}
check("Série : un seul .zip nommé d'après la Planche", /etude-solaire\.zip$/.test(telechargement.suggestedFilename()), telechargement.suggestedFilename());
check("Série : deux images nommées comme leurs scènes", entrees.map((e) => e.nom).sort().join("|") === "21-décembre_13h00.png|21-juin_13h00.png", entrees.map((e) => e.nom).join("|"));
// Image du 21 juin 13:00 extraite (stockée sans compression) ; hauteur = vue + pied d'image.
const e13 = entrees.find((e) => e.nom === "21-juin_13h00.png");
if (e13) {
  const debut = e13.local + 30 + zip.readUInt16LE(e13.local + 26) + zip.readUInt16LE(e13.local + 28);
  const png = zip.subarray(debut, debut + e13.taille);
  writeFileSync(`${OUT}/3-image-21-juin-13h00.png`, png);
  const largeur = png.readUInt32BE(16);
  const hauteur = png.readUInt32BE(20);
  const toileVue = await toile();
  check("Série : image à la taille de la vue (non vide), avec un pied d'image en plus", png.readUInt32BE(0) === 0x89504e47 && png.length > 15000 && largeur === Math.round(toileVue.width) && hauteur > Math.round(toileVue.height), `${largeur} × ${hauteur} pour une vue ${toileVue.width} × ${toileVue.height}`);
}
const { captures, pieds } = await page.evaluate(() => window.verifierExportSolaire());
check("Série : le rendu utilise le décalage de la scène avant la capture", captures.some((c) => c.jour === 172 && c.heure === 13 && c.decalage === 120) && captures.some((c) => c.jour === 355 && c.heure === 13 && c.decalage === 60), JSON.stringify(captures));
check("Série : le pied confirme le décalage du rendu", pieds.some((p) => p.includes("21 juin 2026") && p.includes("UTC+2)")) && pieds.some((p) => p.includes("21 décembre 2026") && p.includes("UTC+1)")), pieds.join(" | "));
const apresExport = await etatVue();
check("Série : la vue retrouve caméra et paramètres des Ombres", JSON.stringify(apresExport) === JSON.stringify(avant));
check("Série : le modèle n'est pas modifié (20 scènes)", (await scenes()).length === 20);

// 3. Diagramme solaire 3D (lot 2) : affichage autour du point de base, rayon par la poignée ou Mesures.
await commande("d");
check("Diagramme 3D : Maj+T, D choisit l'outil du rayon", (await outil()) === "pointage-diagramme-solaire", await outil());
const diag = racine.locator("[data-planche-diagramme-solaire]");
check("Diagramme 3D : case « Afficher » cochée", await diag.locator("[data-planche-diagramme-afficher]").isChecked());
check("Diagramme 3D : journée choisie = date des Ombres (15 août)", (await diag.locator("[data-planche-diagramme-journee] b").innerText()).trim() === "15 août");
const etiquettes = async (classe) => page.locator(`.planche-etiquette-diagramme-${classe}`).allTextContents();
check("Diagramme 3D : quatre courses tracées, la journée choisie comprise", (await etiquettes("course")).sort().join("|") === "15 août (choisie)|21 décembre|21 juin|21 mars", (await etiquettes("course")).join("|"));
check("Diagramme 3D : points cardinaux N, E, S, O", (await etiquettes("cardinal")).sort().join("") === "ENOS", (await etiquettes("cardinal")).join(""));
check("Diagramme 3D : soleil du moment (15 août 14:30)", (await etiquettes("soleil")).join("") === "soleil du moment · 15 août 14:30", (await etiquettes("soleil")).join(""));
check("Diagramme 3D : rayon 25 m par défaut", (await etiquettes("rayon")).join("") === "rayon 25 m", (await etiquettes("rayon")).join(""));
await saisir("40");
check("Diagramme 3D : rayon tapé dans Mesures (40 m)", (await etiquettes("rayon")).join("") === "rayon 40 m", (await etiquettes("rayon")).join(""));
// Vue de dessus éloignée pour voir toute la voûte ; poignée glissée : du bord est (40 m) vers 30 m.
await icone("scenes");
await racine.locator('[data-planche-vue-standard="iso"]').click();
await page.waitForTimeout(300);
await fermerPanneau();
{
  const b = await toile();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 12; i++) {
    if ((await page.evaluate(() => window.fadiPlanche.versEcran({ x: 40, y: 0, z: 0 }))) && i > 3) break;
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(300);
}
const depart = await ecran({ x: 40, y: 0, z: 0 });
const arrivee = await ecran({ x: 30, y: 0, z: 0 });
await page.mouse.move(depart.x, depart.y);
await page.mouse.down();
await page.mouse.move((depart.x + arrivee.x) / 2, (depart.y + arrivee.y) / 2, { steps: 4 });
await page.mouse.move(arrivee.x, arrivee.y, { steps: 4 });
await page.mouse.up();
await page.waitForTimeout(200);
const rayonGlisse = Number(((await etiquettes("rayon")).join("").match(/[\d,]+/) ?? ["0"])[0].replace(",", "."));
check("Diagramme 3D : poignée glissée, rayon ≈ 30 m", Math.abs(rayonGlisse - 30) < 0.5, String(rayonGlisse));
check("Diagramme 3D : affichage seul, le modèle n'est pas modifié", !Object.values((await modele()).definitions).some((d) => d.nom === "Diagramme solaire"));
await saisir("25");
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/4-diagramme-solaire-3d.png` });
await page.keyboard.press("Escape");

// 4. Poser dans le modèle : un groupe sous la balise « Étude solaire », en un pas.
await commande("Shift+D");
const m = await modele();
const balises = Object.values(m.annotations?.balises ?? {});
const groupe = Object.values(m.racine.occurrences).find((o) => m.definitions[o.definition]?.nom === "Diagramme solaire");
check("Poser : groupe « Diagramme solaire » posé dans le modèle", !!groupe);
check("Poser : sous la balise « Étude solaire »", !!groupe && balises.some((b) => b.nom === "Étude solaire" && b.id === groupe.balise));
await page.keyboard.press("Control+z");
await page.waitForTimeout(250);
const apres = await modele();
check("Poser : Annuler retire le groupe", !Object.values(apres.racine.occurrences).some((o) => apres.definitions[o.definition]?.nom === "Diagramme solaire"));
await icone("ombres");
await diag.screenshot({ path: `${OUT}/4b-diagramme-panneau.png` });
await diag.locator("[data-planche-diagramme-afficher]").uncheck();
await page.waitForTimeout(150);
check("Diagramme 3D : décoché, il disparaît de la vue", (await etiquettes("course")).length === 0);

// 3 bis. (F17, temps légal du serveur) Changements d'heure : une heure sautée ou répétée est signalée avec son motif au
// diagramme, jamais retirée en silence ; le soleil du moment n'est pas placé si l'heure des Ombres n'est pas unique.
const dateOmbres = async (date, heure) => {
  await ombres.locator('[data-planche-option="date"]').fill(date);
  await ombres.locator('[data-planche-option="heure"]').fill(heure);
  await ombres.locator('[data-planche-option="heure"]').dispatchEvent("input");
  await page.waitForTimeout(400);
};
await diag.locator("[data-planche-diagramme-afficher]").check();
await dateOmbres("2026-10-25", "2.5");
{
  const liste = racine.locator('[data-planche-f17-changements-heure="diagramme"]');
  const texte = (await liste.count()) ? await liste.innerText() : "";
  check("Changement d'heure (25 octobre, 2:30) : heure répétée signalée au diagramme avec son motif, moment non placé",
    texte.includes("25 octobre") && texte.includes("heure répétée") && (await liste.locator('[data-planche-f17-changement-heure="repetee"]').count()) === 1 &&
    (await racine.locator('[data-planche-f17-fuseau="repetee"]').count()) === 1 && (await etiquettes("soleil")).length === 0 &&
    (await etiquettes("course")).some((e) => e.startsWith("25 octobre")), texte);
}
await dateOmbres("2026-03-29", "2.5");
{
  const liste = racine.locator('[data-planche-f17-changements-heure="diagramme"]');
  const texte = (await liste.count()) ? await liste.innerText() : "";
  check("Changement d'heure (29 mars, 2:30) : heure absente signalée au diagramme, points exclus, moment non placé",
    texte.includes("29 mars") && texte.includes("heure absente") && (await liste.locator('[data-planche-f17-changement-heure="sautee"]').count()) === 1 &&
    (await racine.locator('[data-planche-f17-fuseau="sautee"]').count()) === 1 && (await etiquettes("soleil")).length === 0, texte);
}
await page.screenshot({ path: `${OUT}/4c-diagramme-changement-heure.png` });
await dateOmbres("2026-08-15", "14.5");
check("Date ordinaire (15 août) : aucun changement d'heure signalé, soleil du moment revenu",
  (await racine.locator('[data-planche-f17-changements-heure="diagramme"]').count()) === 0 && (await etiquettes("soleil")).join("") === "soleil du moment · 15 août 14:30", (await etiquettes("soleil")).join(""));
{
  // Heures d'ensoleillement : la période par défaut traverse le passage à l'heure d'été (29 mars, jour calculé) ; ses pas
  // de calcul sautés sont exclus et dits avec leur motif, dès qu'une face est à l'étude.
  const liste = racine.locator('[data-planche-f17-changements-heure="periode"]');
  check("Heures d'ensoleillement : sans face choisie, aucun avis de changement d'heure", (await liste.count()) === 0);
  await choisir([await faceA(3)]);
  await attendu(liste.waitFor({ timeout: 5_000 }), "avis de changement d'heure");
  const texte = (await liste.count()) ? await liste.innerText() : "";
  check("Heures d'ensoleillement : heure absente du 29 mars signalée avec son motif, pas de calcul exclus",
    texte.includes("29 mars") && texte.includes("pas de calcul exclus") && (await liste.locator('[data-planche-f17-changement-heure="sautee"]').count()) === 1, texte.replace(/\n/g, " / "));
}
await diag.locator("[data-planche-diagramme-afficher]").uncheck();
await page.waitForTimeout(150);

// 5. Course solaire depuis un point : la date des Ombres en quatrième course (pointillé), périodes masquées.
check("Course solaire : case « Ajouter la date des Ombres (15 août) » cochée", (await racine.locator("[data-planche-course-journee]").innerText()).includes("15 août") && (await racine.locator("[data-planche-course-journee] input").isChecked()));
await commande("s");
await fermerPanneau();
await cliquer({ x: 4, y: 1.5, z: 1.5 });
await page.waitForTimeout(400);
const course = racine.locator("[data-planche-course-solaire]");
check("Course solaire : quatre courses, le 15 août en pointillé", (await course.locator("polyline").count()) === 4 && (await course.locator('[data-planche-course-jour="8-15"]').getAttribute("stroke-dasharray")) === "6 4");
check("Course solaire : la journée choisie est nommée dans la liste", (await course.innerText()).includes("15 août (choisie)"));
check("Course solaire : Emplacement déclaré, pas de refus ; exactitude écrite sous le diagramme (F17, lot R)", (await racine.locator("[data-planche-course-refus]").count()) === 0 && (await course.locator("[data-planche-course-exactitude]").innerText()).includes("sans réfraction"));
await page.screenshot({ path: `${OUT}/5-course-journee-choisie.png` });
await icone("ombres");
const periodes = racine.locator("[data-planche-course-periodes]");
check("Course solaire : périodes masquées des quatre courses dans Ombres", (await periodes.locator("[data-planche-course-periode]").count()) === 4, String(await periodes.locator("[data-planche-course-periode]").count()));
await racine.locator("[data-planche-ombres]").screenshot({ path: `${OUT}/6-ombres-periodes.png` });
await racine.locator("[data-planche-course-journee] input").uncheck();
await page.waitForTimeout(250);
check("Course solaire : case décochée, retour aux trois dates", (await course.locator("polyline").count()) === 3);

// Année bissextile : les deux dates contiguës ont leurs propres libellés et scènes.
await ombres.locator('[data-planche-option="date"]').fill("2028-02-29");
for (const [date, libelle] of [["2028-02-29", "29 février"], ["2028-03-01", "1 mars"]]) {
  await etude.locator("[data-planche-etude-ajouter-date]").click();
  await etude.locator("[data-planche-etude-calendrier]").fill(date);
  check(`Étude bissextile : date ${libelle} distincte`, (await etude.locator(`[data-planche-etude-date="${Number(date.slice(5, 7))}-${Number(date.slice(8))}"]`).innerText()).trim() === libelle);
}
await commande("e");
const bissextiles = (await scenes()).filter((s) => s.soleil?.annee === 2028 && s.soleil?.heure === 13);
check("Étude bissextile : le 29 février et le 1 mars créent deux scènes", bissextiles.some((s) => s.nom === "29 février, 13:00" && s.soleil.jour === 60) && bissextiles.some((s) => s.nom === "1 mars, 13:00" && s.soleil.jour === 61));

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Étude solaire et diagramme 3D : tout est vert.");
process.exit(echecs ? 1 : 0);
