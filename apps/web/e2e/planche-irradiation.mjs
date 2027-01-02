/**
 * Recette « Irradiation » de la Planche (famille F17 « Analyses », lot 6 ; maquettes
 * `analyses/familles/F17-Analyses/maquettes/f17-lot6/f17-lot6a-fichier-meteo.png`, `f17-lot6b-carte-irradiation.png` et
 * `f17-lot6c-non-evaluee.png`, validées le 5 décembre 2026, n° 104) :
 * - sans fichier météo : « non évaluée », Calculer refusé avec son motif ;
 * - lecture (Ctrl+Maj+Espace, Maj+T, Maj+L, sélecteur de fichier) : refus motivés d'un fichier illisible, de 8 759 heures,
 *   d'une valeur 9999 ; lieu, fuseau et heures lus ; sans source, sans Emplacement : refusé ; lieu trop éloigné : refusé
 *   avec la distance ; albédo sans source : refusé ;
 * - calcul (Maj+T, Maj+I) : le fichier est d'abord rangé tel quel en base avec sa source (relu par l'API) ; cas calculable
 *   à la main : diffus horizontal de 100 Wh/m² à chaque heure, aucun direct → toit 876 kWh/m² par an, façade sud 438 ;
 *   albédo 0,2 saisi avec sa source → réfléchi de la façade 87,6 ; légende commune, hypothèses, « Conformité : non
 *   évaluée » ; CSV (Maj+T, Maj+J) ; le modèle n'est pas modifié ; aucune erreur JavaScript.
 * Tous les fichiers météo sont **synthétiques**, fabriqués ici (lieu et valeurs fictifs) : jamais un vrai fichier météo.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-irradiation node apps/web/e2e/planche-irradiation.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-irradiation";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Fichier EPW synthétique : en-tête LOCATION fictif, 8 760 heures ; diffus et global horizontaux de 100 Wh/m², aucun direct. */
const JOURS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
function epw({ lat = 46.2, lon = 6.15, heures = 8760, manquante = false, diffus = 100 } = {}) {
  const l = [
    `LOCATION,Lieu fictif,XX,Pays fictif,Jeu synthétique de la recette,000000,${lat},${lon},1,400`,
    "DESIGN CONDITIONS,0",
    "TYPICAL/EXTREME PERIODS,0",
    "GROUND TEMPERATURES,0",
    "HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0",
    "COMMENTS 1,Fichier fabriqué par la recette : valeurs inventées",
    "COMMENTS 2,",
    "DATA PERIODS,1,1,Data,Sunday, 1/ 1,12/31",
  ];
  for (let m = 1; m <= 12; m++)
    for (let j = 1; j <= JOURS[m - 1]; j++)
      for (let h = 1; h <= 24; h++) l.push([2001, m, j, h, 60, "?9", 10, 5, 70, 96000, 0, 0, 300, manquante && m === 2 && j === 21 && h === 9 ? 9999 : diffus, 0, diffus, 0, 0, 0, 0, 180, 2, 5, 5, 20, 77777, 9, "999999999", 0, 0.1, 0, 88, 0.2, 0, 0].join(","));
  return Buffer.from([...l.slice(0, 8 + heures)].join("\r\n"), "utf8");
}

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich", acceptDownloads: true }));
// Travailleurs d'irradiation démarrés et arrêtés ; lecture d'un fichier retenue à la demande (lecture lente d'un vrai disque).
await context.addInitScript(() => {
  const Natif = window.Worker;
  window.fadiIrradiations = { lancees: 0, arretees: 0 };
  window.Worker = class extends Natif {
    constructor(url, options) {
      super(url, options);
      this.irradiation = options?.name === "fadi-planche-irradiation";
      if (this.irradiation) window.fadiIrradiations.lancees++;
    }
    terminate() {
      if (this.irradiation) window.fadiIrradiations.arretees++;
      super.terminate();
    }
  };
  const lire = File.prototype.arrayBuffer;
  window.fadiLectureRetenue = null;
  File.prototype.arrayBuffer = async function () {
    const octets = await lire.call(this);
    await window.fadiLectureRetenue;
    return octets;
  };
});
const page = await context.newPage();
// Sélecteur de fichier intercepté dès la création de la page (consigne E-16 #606 : jamais posé juste avant le clic).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text().slice(0, 300));
});
await inscrireDansLaPage(page, `irradiation-${Date.now()}@example.com`, "planche-irradiation-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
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
  await page.waitForTimeout(120);
};
const icone = async (id) => {
  await racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
  await page.waitForTimeout(200);
};
const commande = async (...touches) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press("Shift+T");
  await page.waitForTimeout(80);
  for (const t of touches) await page.keyboard.press(t);
  await page.waitForTimeout(300);
};
const faceOu = async (pred) => {
  const c = (await modele()).racine;
  return Object.values(c.faces).find((f) => f.exterieur.every((s) => pred(c.sommets[s].position)))?.id ?? null;
};
const section = racine.locator("[data-planche-irradiation]");
const texte = async (sel) => ((await section.locator(sel).count()) ? (await section.locator(sel).first().innerText()).replace(/\s+/g, " ").trim() : "");
const nombre = (v) => Number(v.replace(/\s/g, "").replace(",", "."));
/** Lit un fichier par le sélecteur de fichier ouvert par la commande Maj+T, Maj+L. */
const lireFichier = async (nom, contenu) => {
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), commande("Shift+L")]);
  await choix.setFiles({ name: nom, mimeType: "text/plain", buffer: contenu });
  await page.waitForTimeout(400);
};

// Boîte 4 × 3 × 3 en géométrie libre : toit et façade sud.
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 2, y: 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 0 });
await saisir("3");
await page.keyboard.press("Escape");
const toit = await faceOu((p) => Math.abs(p.z - 3) < 1e-6);
const sud = await faceOu((p) => Math.abs(p.y) < 1e-6);
check("boîte 4 × 3 × 3 : toit et façade sud trouvés", !!toit && !!sud);
await choisir([toit, sud]);
await icone("ombres");
await section.waitFor();

// 1. Sans fichier : « non évaluée », Calculer refusé avec son motif (maquette 6c).
check("Lot 6 : sans fichier, fichier météo « aucun »", (await texte("[data-planche-irradiation-fichier] b")) === "aucun");
check("Lot 6 : sans fichier, irradiation non évaluée", (await texte("[data-planche-irradiation-statut] b")) === "non évaluée");
check("Lot 6 : sans fichier, « Calculer » refusé", await section.locator('[data-planche-commande="irradiation"]').isDisabled());
check("Lot 6 : motif écrit sous le bouton", (await texte("[data-planche-irradiation-motif]")).includes("Lisez un fichier météo EPW"), await texte("[data-planche-irradiation-motif]"));
check("Lot 6 : boutons avec leurs raccourcis (Maj+L, Maj+I)", (await section.locator('[data-planche-commande="lire-fichier-meteo"]').innerText()).includes("Maj+T, Maj+L") && (await section.locator('[data-planche-commande="irradiation"]').innerText()).includes("Maj+T, Maj+I"));
await section.screenshot({ path: `${OUT}/1-non-evaluee.png` });

// 2. Refus motivés à la lecture.
await lireFichier("pas-un-epw.csv", Buffer.from("a;b;c\n1;2;3\n"));
check("Lecture : fichier illisible refusé", (await texte("[data-planche-irradiation-refus]")).includes("ce n'est pas un fichier EPW"), await texte("[data-planche-irradiation-refus]"));
await lireFichier("incomplet-fictif.epw", epw({ heures: 8759 }));
check("Lecture : 8 759 heures refusées", (await texte("[data-planche-irradiation-refus]")) === "Heures : 8 759 heures trouvées, 8 760 attendues.", await texte("[data-planche-irradiation-refus]"));
await lireFichier("manquant-fictif.epw", epw({ manquante: true }));
check("Lecture : une valeur 9999 refuse le fichier", (await texte("[data-planche-irradiation-refus]")).startsWith("Valeurs manquantes : ligne 1 241 (21 février, 9 h)"), await texte("[data-planche-irradiation-refus]"));
check("Lecture : aucun fichier gardé après un refus", (await texte("[data-planche-irradiation-fichier] b")) === "aucun");

// 3. Fichier lu : lieu, fuseau, heures ; sans source puis sans Emplacement, refusé.
await lireFichier("exemple-fictif.epw", epw());
check("Lecture : nom du fichier", (await texte("[data-planche-irradiation-fichier] b")) === "exemple-fictif.epw");
check("Lecture : lieu de l'en-tête", (await texte("[data-planche-irradiation-lieu] b")) === "Lieu fictif, XX, Pays fictif");
check("Lecture : 8 760 heures lues", (await texte("[data-planche-irradiation-heures] b")) === "8 760 sur 8 760");
check("Sans source : refusé, avec son motif", (await section.locator('[data-planche-commande="irradiation"]').isDisabled()) && (await texte("[data-planche-irradiation-motif]")).includes("Source du fichier non renseignée"));
await section.locator("[data-planche-irradiation-source]").fill("Jeu synthétique de la recette (fictif)");
check("Sans Emplacement : refusé, avec son motif", (await section.locator('[data-planche-commande="irradiation"]').isDisabled()) && (await texte("[data-planche-irradiation-motif]")).includes("Pas d'Emplacement"), await texte("[data-planche-irradiation-motif]"));
check("Sans Emplacement : écart non évaluable", (await texte("[data-planche-irradiation-ecart] b")) === "Emplacement non déclaré");

// Emplacement (exemple de recette).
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
await choisir([toit, sud]);
await page.waitForTimeout(300);
check("Écart à l'Emplacement : 0,0 km", (await texte("[data-planche-irradiation-ecart] b")) === "0,0 km", await texte("[data-planche-irradiation-ecart] b"));
check("Avec fichier, source, Emplacement et faces : « Calculer » permis", !(await section.locator('[data-planche-commande="irradiation"]').isDisabled()));
await section.screenshot({ path: `${OUT}/2-fichier-meteo.png` });

// 4. Lieu trop éloigné : refus avec la distance ; albédo sans source : refusé.
await lireFichier("loin-fictif.epw", epw({ lat: 50 }));
await section.locator('[data-planche-commande="irradiation"]').click();
check("Écart : lieu du fichier trop loin, refusé avec la distance", /^Lieu du fichier à 42\d,\d km de l'Emplacement \(admis : 50 km\)/.test(await texte("[data-planche-irradiation-refus]")), await texte("[data-planche-irradiation-refus]"));
await lireFichier("exemple-fictif.epw", epw());
await section.locator("[data-planche-irradiation-albedo]").fill("0,2");
await section.locator('[data-planche-commande="irradiation"]').click();
check("Albédo sans source : refusé", (await texte("[data-planche-irradiation-refus]")).startsWith("Albédo saisi sans source"), await texte("[data-planche-irradiation-refus]"));
await section.locator("[data-planche-irradiation-albedo]").fill("");
check("Aucun calcul lancé par un refus : aucune archive", (await page.evaluate(async () => (await (await fetch("/sandbox/preferences/fichiers?extension=planche-meteo", { credentials: "include" })).json()).archives.length)) === 0);

// 5. Calcul (Maj+T, Maj+I) : archive d'abord, puis le cas calculable à la main.
const avantModele = JSON.stringify(await modele());
await commande("Shift+I");
await section.locator("[data-planche-irradiation-tableau]").waitFor({ timeout: 120000 });
const archives = await page.evaluate(async () => (await (await fetch("/sandbox/preferences/fichiers?extension=planche-meteo", { credentials: "include" })).json()).archives);
check("Archive : fichier rangé tel quel en base, avec sa source", archives.length === 1 && archives[0].nom === "exemple-fictif.epw" && archives[0].source === "Jeu synthétique de la recette (fictif)" && archives[0].version === "fadi-meteo/1" && archives[0].taille === epw().length, JSON.stringify(archives));
const moyennes = (await section.locator("[data-planche-irradiation-moyenne]").allTextContents()).map(nombre).sort((a, b) => a - b);
// À la main : 100 Wh/m² × 8 760 h = 876 kWh/m² sur un plan horizontal ; × (1 + cos 90°) / 2 = 438 sur la façade.
check("Cas à la main : toit 876 kWh/m² par an, façade sud 438", moyennes.length === 2 && moyennes[0] === 438 && moyennes[1] === 876, moyennes.join(" ; "));
check("Réfléchi non évalué sans albédo", (await section.locator("[data-planche-irradiation-reflechi]").allTextContents()).every((v) => v === "non évalué"));
check("Hypothèses écrites (diffus isotrope, masques déduits, réfléchi non évalué)", /isotrope, masques déduits.*réfléchi non évalué/.test(await texte("[data-planche-irradiation-hypotheses]")));
check("Conformité non évaluée", (await texte("[data-planche-irradiation-conformite] b")) === "non évaluée");
const legende = page.locator("[data-superposition]");
check("Légende commune à cinq classes, en kWh/m² par an", (await legende.locator("[data-superposition-classe]").count()) === 5 && (await legende.locator("[data-superposition-plage]").innerText()) === "438 à 876 kWh/m² par an");
check("Légende : le réfléchi sans albédo et la conformité ne sont pas pris en compte", (await legende.locator("[data-superposition-hors-calcul]").innerText()) === "réfléchi (aucun albédo saisi), conformité");
check("Affichage seul, le modèle n'est pas modifié", JSON.stringify(await modele()) === avantModele);
await page.screenshot({ path: `${OUT}/3-carte-irradiation.png` });
await section.screenshot({ path: `${OUT}/4-statistiques.png` });

// A13 : le profil de rendu réutilise le résultat qualifié et sa légende, sans relancer le calcul.
const legendeAvantProfil = await legende.innerText();
const classesAvantProfil = await legende.locator("[data-superposition-classe]").allTextContents();
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
const activerProfils = page.locator('[data-planche-extension-interrupteur="profils-rendu"]');
await activerProfils.click();
await page.locator("[data-planche-extensions-fermer]").click();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.keyboard.press("Shift+J");
const selecteurProfils = page.locator("[data-planche-profils]");
await selecteurProfils.getByRole("radio", { name: "Analytique" }).check();
check("A13 : le profil Analytique conserve la légende, les valeurs calculées et le dessin",
  (await selecteurProfils.getAttribute("data-planche-profil")) === "analytique"
  && (await legende.innerText()).includes("Source : Jeu synthétique de la recette (fictif)")
  && (await legende.locator("[data-superposition-classe]").allTextContents()).join() === classesAvantProfil.join()
  && (await section.locator("[data-planche-irradiation-moyenne]").allTextContents()).map(nombre).sort((a, b) => a - b).join() === moyennes.join()
  && JSON.stringify(await modele()) === avantModele);
await selecteurProfils.getByRole("button", { name: "Revenir à Technique" }).click();
check("A13 : retour à Technique avec la carte et sa source présentes", (await legende.innerText()) === legendeAvantProfil);

// 6. CSV (Maj+T, Maj+J).
const [telechargement] = await Promise.all([page.waitForEvent("download"), commande("Shift+J")]);
const csv = readFileSync(await telechargement.path(), "utf8").replace(/^﻿/, "");
check("CSV : nom du fichier", telechargement.suggestedFilename().endsWith("-irradiation.csv"), telechargement.suggestedFilename());
check("CSV : source, conformité non évaluée, hypothèses", csv.includes("# Source saisie : Jeu synthétique de la recette (fictif)") && csv.includes("# Conformité : non évaluée") && csv.includes("# Hypothèse : "));
check("CSV : une ligne par face (en-tête + 2)", csv.split("\r\n").filter((l) => l && !l.startsWith("#")).length === 3);

// 7. Albédo 0,2 saisi avec sa source : réfléchi de la façade = 0,2 × 876 × 1/2 = 87,6 kWh/m².
await section.locator("[data-planche-irradiation-effacer]").click();
check("Carte effacée, légende retirée", (await legende.count()) === 0);
await section.locator("[data-planche-irradiation-albedo]").fill("0,2");
await section.locator("[data-planche-irradiation-albedo-source]").fill("Valeur d'exemple de la recette");
await section.locator('[data-planche-commande="irradiation"]').click();
await section.locator("[data-planche-irradiation-tableau]").waitFor({ timeout: 120000 });
const reflechis = (await section.locator("[data-planche-irradiation-reflechi]").allTextContents()).map(nombre).sort((a, b) => a - b);
check("Réfléchi avec albédo sourcé : toit 0, façade 88 (87,6)", reflechis[0] === 0 && reflechis[1] === 88, reflechis.join(" ; "));
check("Toujours une seule archive pour ce fichier", (await page.evaluate(async () => (await (await fetch("/sandbox/preferences/fichiers?extension=planche-meteo", { credentials: "include" })).json()).archives.length)) === 1);

// 8. Demande en cours : fichier, source et réglages du lancement gardés ; archivage, lecture et calcul dits séparément.
const calculer = section.locator('[data-planche-commande="irradiation"]');
const effacer = section.locator("[data-planche-irradiation-effacer]");
const tableau = section.locator("[data-planche-irradiation-tableau]");
const compteurs = () => page.evaluate(() => ({ ...window.fadiIrradiations }));
const rangees = () => page.evaluate(async () => (await (await fetch("/sandbox/preferences/fichiers?extension=planche-meteo", { credentials: "include" })).json()).archives);
const toitFacade = async () => (await section.locator("[data-planche-irradiation-moyenne]").allTextContents()).map(nombre).sort((a, b) => a - b).join(" ; ");
const retenirLecture = () => page.evaluate(() => { window.fadiLectureRetenue = new Promise((r) => (window.fadiRendreLecture = r)); });
const rendreLecture = async () => { await page.evaluate(() => { window.fadiRendreLecture(); window.fadiLectureRetenue = null; }); await page.waitForTimeout(300); };
/** Envois du fichier météo : chacun attend `suivre(reponse)`, avec une réponse posée ici ou celle du vrai serveur. */
const envois = [];
await page.route("**/sandbox/preferences/fichiers", async (route) => {
  const demande = route.request();
  if (demande.method() !== "POST") return route.continue();
  const corps = demande.postDataJSON();
  await new Promise((suivre) => envois.push({ corps, suivre: (reponse) => { void (reponse ? route.fulfill(reponse) : route.continue()).catch(() => {}); suivre(); } }));
});
const envoi = async (n) => { for (let i = 0; i < 100 && envois.length < n; i++) await page.waitForTimeout(50); if (envois.length < n) { check(`envoi ${n} parti`, false); envois.push({ corps: { contenu: "" }, suivre: () => {} }); } return envois[n - 1]; };
await effacer.click();
await section.locator("[data-planche-irradiation-albedo]").fill("");
await section.locator("[data-planche-irradiation-albedo-source]").fill("");

// 8a. Un fichier de même nom et de même taille arrive pendant l'archivage du premier.
const jumeau = epw({ diffus: 200 });
check("Homonymes : même taille, contenus différents", jumeau.length === epw().length && !jumeau.equals(epw()));
await lireFichier("jumeau-fictif.epw", epw());
await retenirLecture();
await lireFichier("jumeau-fictif.epw", jumeau);
await calculer.click();
await envoi(1);
check("Archivage : dit sous son propre statut", (await texte("[data-planche-irradiation-archivage]")).startsWith("Archivage du fichier météo"), await texte("[data-planche-irradiation-archivage]"));
await section.locator("[data-planche-irradiation-source]").fill("Autre source fictive");
check("Archivage : son statut reste pendant la saisie d'une source", (await section.innerText()).includes("Archivage du fichier météo"));
await rendreLecture();
envois[0].suivre();
await tableau.waitFor({ timeout: 120000 });
check("Homonymes : le premier calcul garde son fichier et sa source", (await toitFacade()) === "438 ; 876" && envois[0].corps.source === "Jeu synthétique de la recette (fictif)" && (await legende.count()) === 1, await toitFacade());
await effacer.click();
await section.locator("[data-planche-irradiation-source]").fill("Jeu synthétique de la recette (fictif)");
await calculer.click();
(await envoi(2)).suivre();
await tableau.waitFor({ timeout: 120000 });
// Les octets du premier sont déjà rangés sous son ancien nom : le serveur n'en garde qu'une copie.
const jumelles = await rangees();
check("Homonymes : le second est archivé à son tour, puis calculé", (await toitFacade()) === "876 ; 1752" && Buffer.from(envois[1].corps.contenu, "base64").equals(jumeau) && jumelles.length === 2 && jumelles[0].empreinte !== jumelles[1].empreinte, `${await toitFacade()} ; ${jumelles.length} archive(s)`);

// 8b. Remplacement invalide : dit, sans retirer le résultat ni couvrir le refus de l'archivage.
await lireFichier("invalide-fictif.epw", epw({ heures: 8759 }));
check("Remplacement invalide : dit à côté du résultat, qui reste", (await tableau.count()) === 1 && (await texte('[data-planche-irradiation-refus="lecture"]')) === "Heures : 8 759 heures trouvées, 8 760 attendues.", await texte("[data-planche-irradiation-refus]"));
await effacer.click();
await lireFichier("reprise-fictif.epw", epw({ diffus: 300 }));
await retenirLecture();
await lireFichier("invalide-fictif.epw", epw({ heures: 8759 }));
const avant413 = (await compteurs()).lancees;
await calculer.click();
await envoi(3);
await rendreLecture();
check("Refus de lecture tardif : l'archivage en cours reste dit", /Archivage du fichier météo.*8 759 heures trouvées/.test((await section.innerText()).replace(/\s+/g, " ")));
envois[2].suivre({ status: 413, contentType: "application/json", body: "{}" });
await attendu(section.locator('[data-planche-irradiation-refus="calcul"]').waitFor({ timeout: 10000 }), "refus du calcul affiché");
check("Archivage refusé : les deux refus sont dits, aucun travailleur", (await section.locator('[data-planche-irradiation-refus="lecture"]').count()) === 1 && (await section.locator('[data-planche-irradiation-refus="calcul"]').count()) === 1 && (await compteurs()).lancees === avant413, await section.locator("[data-planche-irradiation-refus]").allInnerTexts().then((x) => x.join(" | ")));
await section.screenshot({ path: `${OUT}/5-refus-lecture-et-archivage.png` });
await calculer.click();
(await envoi(4)).suivre();
await tableau.waitFor({ timeout: 120000 });
check("Reprise : mêmes octets renvoyés, calcul abouti", envois[3].corps.contenu === envois[2].corps.contenu && (await toitFacade()).split(" ; ").at(-1) === "2628", await toitFacade());
await effacer.click();

// 8c. Dessin modifié pendant l'archivage : aucun calcul sur l'ancien dessin.
await lireFichier("perime-fictif.epw", epw({ diffus: 400 }));
const avantPerime = (await compteurs()).lancees;
await calculer.click();
await envoi(5);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
envois[4].suivre();
await page.waitForTimeout(1500);
check("Dessin modifié pendant l'archivage : aucun travailleur, demande retirée", (await compteurs()).lancees === avantPerime && (await section.innerText()).includes("résultat retiré"), JSON.stringify(await compteurs()));
await vue.focus();
await page.keyboard.press("Control+y");
await page.waitForTimeout(300);
await choisir([toit, sud]);
await calculer.click();
await tableau.waitFor({ timeout: 120000 });
check("Dessin rétabli : le reçu sert, sans nouvel envoi", envois.length === 5 && (await toitFacade()).split(" ; ").at(-1) === "3504", `${envois.length} envois ; ${await toitFacade()}`);

// 9. Modèle modifié : résultat retiré.
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
check("Modèle modifié : résultat retiré, légende enlevée", (await section.locator("[data-planche-irradiation-tableau]").count()) === 0 && (await legende.count()) === 0 && (await section.innerText()).includes("résultat retiré"));

// 9. A11 : la vue dit pourquoi la carte n'est plus là et propose de recalculer.
const retiree = page.locator("[data-superposition-retiree]");
const recalculer = retiree.locator("[data-planche-superposition-recalculer]");
check("A11 : carte périmée, motif dans la vue", (await retiree.innerText()).includes("Modèle, emplacement ou nord modifié : résultat retiré"));
await section.locator("[data-planche-irradiation-albedo]").fill("0,2");
await section.locator("[data-planche-irradiation-albedo-source]").fill("Valeur d'exemple de la recette");
await vue.focus();
// Annuler, puis rétablir, jusqu'à l'état voulu (dessin et Emplacement sont dans la même histoire).
const jusquA = async (touche, atteint) => {
  for (let i = 0; i < 20 && !(await atteint()); i++) await page.keyboard.press(touche);
  return atteint();
};
check("A11 : dessin annulé, plus aucune face", await jusquA("Control+z", async () => Object.keys((await modele()).racine.faces).length === 0));
await recalculer.click();
await page.waitForFunction(() => document.querySelector("[data-superposition-retiree] [role=status]")?.textContent.includes("Choisissez"));
check("A11 : recalcul sans les faces, le refus se lit dans la vue", (await retiree.locator("[role=status]").innerText()).includes("face"));
await vue.focus();
check("A11 : dessin rétabli", await jusquA("Control+y", async () => JSON.stringify(await modele()) === avantModele));
await recalculer.click();
await legende.waitFor({ timeout: 60000 });
check("A11 : recalcul depuis la vue, la légende revient et l'albédo saisi compte", (await retiree.count()) === 0
  && (await legende.locator("[data-superposition-hors-calcul]").innerText()) === "conformité");

// 10. A11 : la légende reste au-dessus de la barre d'options, au bureau et au téléphone, et se plie.
await page.locator("[data-planche-panneau='ombres'] .canevas-fermer, .planche-panneau .canevas-fermer").first().click();
await vue.focus();
await page.keyboard.press("p");
const barre = page.locator(".planche-options-outil").first();
await barre.waitFor();
const auDessus = () => page.waitForFunction(() => {
  const l = document.querySelector("[data-superposition], [data-superposition-retiree]")?.getBoundingClientRect();
  const o = document.querySelector(".planche-options-outil")?.getBoundingClientRect();
  return !!l && !!o && l.height >= 44 && l.bottom <= o.top;
}, null, { timeout: 5000 }).then(() => true, () => false);
for (const largeur of [1280, 390]) {
  await page.setViewportSize({ width: largeur, height: 844 });
  check(`A11 : ${largeur} px, légende au-dessus de la barre d'options`, await auDessus());
  await page.screenshot({ path: `${OUT}/5-legende-options-${largeur}.png` });
}
await legende.locator("summary").focus();
await page.keyboard.press("Enter");
await legende.locator(".superposition-bande").waitFor();
check("A11 : pliée, la légende garde sa plage et sa bande de couleurs", (await legende.getAttribute("open")) === null
  && (await legende.locator("[data-superposition-plage]").isVisible()));
await page.screenshot({ path: `${OUT}/6-legende-pliee-390.png` });

// 11. Planche quittée pendant l'archivage : la réponse tardive ne lance rien.
await page.setViewportSize({ width: 1280, height: 844 });
await icone("ombres");
await section.waitFor();
await vue.focus();
await choisir([toit, sud]);
await lireFichier("sortie-fictif.epw", epw({ diffus: 500 }));
const avantSortie = await compteurs();
await calculer.click();
await envoi(6);
await page.locator('[data-sandbox-fil-console]').click();
await racine.waitFor({ state: "detached" });
envois[5].suivre();
await page.waitForTimeout(1500);
check("Planche quittée pendant l'archivage : aucun travailleur lancé", (await compteurs()).lancees === avantSortie.lancees, JSON.stringify([avantSortie, await compteurs()]));

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Irradiation : tout est vert.");
process.exit(echecs ? 1 : 0);
