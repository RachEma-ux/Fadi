/**
 * Recette « Échelle et planche à l'échelle », lot D1a (C2, volet D : D7-F11-063, -204, -033, -062, -149 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/d1/c2-d1a-feuille-echelle.png`), dans le panneau Feuilles existant :
 * - série d'échelles de 10:1 à 1:5000 ; titre « ÉCHELLE 1:100 » et champ « Échelles » du cartouche générés ;
 * - échelle hors série : saisie, refus d'une saisie illisible, confirmation explicite ;
 * - textes en mm papier dans la série ISO 3098 ;
 * - échelle graphique et nord vrai à taille papier : sans Emplacement, le nord n'est pas posé et le panneau le dit ;
 *   Emplacement saisi (nord 90°) : la flèche est posée ;
 * - table des échelles du gabarit d'agence : ligne ajoutée depuis les réglages actuels, plume réglée, un pas par réglage,
 *   Annuler ;
 * - (D1c) échelle vraie (Maj+M, W : étalonnage par carte ID-1 gardé dans l'appareil, réglet en cm papier et m réels) ;
 * - (D1b) impression à l'échelle (Maj+M, K : dialogue, contrôles, page au format de la feuille) ; mire de 100 mm retirable ; PDF 1.6 avec fenêtres déclarées (Viewport, Measure en mètres) et impression sans
 *   ajustement, rappel du réglet dans la note ;
 * - (D2a) police libre incorporée en sous-ensemble, calques optionnels nommés ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-feuilles-echelle node apps/web/e2e/planche-feuilles-echelle.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-feuilles-echelle";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1500 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `feuilles-echelle-${Date.now()}@example.com`, "planche-feuilles-echelle-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const cliquer = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};
const vue = page.locator("[data-planche-vue]");
// Sol de 4 × 3 m, boîte de 2 m, plan de coupe à 1 m (traits coupés).
await vue.focus();
await page.keyboard.press("r");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
await page.mouse.move(boite.x + boite.width * 0.35, boite.y + boite.height * 0.55, { steps: 4 });
await page.mouse.click(boite.x + boite.width * 0.35, boite.y + boite.height * 0.55);
await page.mouse.move(boite.x + boite.width * 0.35 + 60, boite.y + boite.height * 0.55 + 30, { steps: 4 });
await saisir("4;3");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
const sommets = Object.values((await modele()).racine.sommets).map((v) => v.position);
const centre = { x: (Math.min(...sommets.map((p) => p.x)) + Math.max(...sommets.map((p) => p.x))) / 2, y: (Math.min(...sommets.map((p) => p.y)) + Math.max(...sommets.map((p) => p.y))) / 2 };
await page.keyboard.press("p");
await cliquer({ ...centre, z: 0 });
await saisir("2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
await page.keyboard.press("Shift+K");
await cliquer({ ...centre, z: 2 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.plansDeCoupe ?? {}).length === 1);
await page.keyboard.press("Escape");
await page.keyboard.press("p");
await cliquer({ ...centre, z: 2 });
await saisir("1");
await page.keyboard.press("Space");
check("boîte 4 × 3 × 3 m coupée par un plan à 2 m", Math.abs(Math.max(...Object.values((await modele()).racine.sommets).map((v) => v.position.z)) - 3) < 1e-9);

// --- Feuille, fenêtre, série et titres générés ---------------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
const commande = (id) => page.locator(`[data-planche-panneau='feuilles'] [data-planche-commande='${id}']`);
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const fenetre = async () => Object.values((await modele()).annotations.feuilles)[0].fenetres[0];
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations.feuilles ?? {}).length === 1);
await commande("ajouter-fenetre").click();
await page.waitForSelector("[data-planche-fenetre-taille]");
const echelle = panneau.locator("[data-planche-fenetre-champ='echelle']");
const options = await echelle.locator("option").allTextContents();
check("série de 10:1 à 1:5000, puis « Autre échelle… »", options.join(" ") === "10:1 5:1 2:1 1:1 1:2 1:5 1:10 1:20 1:50 1:100 1:200 1:500 1:1000 1:2000 1:5000 Autre échelle…", options.join(" "));
await echelle.selectOption("100");
await page.waitForFunction(() => document.querySelector("[data-planche-fenetre-taille]")?.getAttribute("data-planche-fenetre-taille") === "40x30");
let svg = await apercu();
check("titre « ÉCHELLE 1:100 » et champ « Échelles » du cartouche générés", svg.includes(">ÉCHELLE 1:100<") && svg.includes(">1:100<"));

// --- Échelle hors série : saisie, refus, confirmation -------------------------------------------------------------------------
await echelle.selectOption("autre");
const autre = panneau.locator("[data-planche-fenetre-autre]");
await autre.waitFor();
await autre.locator("[data-planche-fenetre-autre-saisie]").fill("abc");
await autre.locator("[data-planche-fenetre-autre-confirmer]").click();
check("saisie illisible refusée, rien n'est changé", (await autre.locator("[role='alert']").count()) === 1 && (await fenetre()).echelle === 100);
let pas0 = await pas();
await autre.locator("[data-planche-fenetre-autre-saisie]").fill("1:75");
check("1:75 annoncée hors série avant la confirmation", ((await autre.locator("[role='status']").textContent()) ?? "").includes("1:75 n'est pas dans la série normalisée"));
await autre.locator("[data-planche-fenetre-autre-confirmer]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 75);
check("1:75 confirmée en un pas, signalée « hors série » dans la liste", (await pas()) === pas0 + 1 && ((await echelle.locator("option:checked").textContent()) ?? "") === "1:75 (hors série)" && (await apercu()).includes(">ÉCHELLE 1:75<"));
await echelle.selectOption("100");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 100);

// --- Textes ISO 3098 ----------------------------------------------------------------------------------------------------------------
const titres = panneau.locator("[data-planche-feuille-texte='titres']");
check("hauteurs proposées : série ISO 3098", (await titres.locator("option").allTextContents()).join(" ") === "1,8 2,5 3,5 5 7");
await titres.selectOption("5");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].textes?.titres === 5);
svg = await apercu();
check("titre de la vue à 5 mm, « ÉCHELLE 1:100 » dessous à 3,5 mm", /font-size="5"[^>]*>1 — Vue de dessus</.test(svg) && /font-size="3.5"[^>]*>ÉCHELLE 1:100</.test(svg));

// --- Échelle graphique et nord vrai -----------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-fenetre-champ='symboles']").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].symboles === true);
await page.waitForSelector("[data-planche-fenetre-nord]");
svg = await apercu();
check("échelle graphique 0 à 5 m à 1:100", svg.includes(">5 m<") && svg.includes(">0<"));
check("sans Emplacement : nord non posé, le panneau le dit", (await panneau.locator("[data-planche-fenetre-nord]").getAttribute("data-planche-fenetre-nord")) === "absent" && !svg.includes(">N<"));

// --- Table des échelles du gabarit d'agence --------------------------------------------------------------------------------------
const table = panneau.locator("[data-planche-table-echelles]");
check("table vide : traits d'origine annoncés", (await table.locator("[data-planche-table-vide]").count()) === 1 && (await panneau.locator("[data-planche-fenetre-table]").getAttribute("data-planche-fenetre-table")) === "");
await table.locator("summary").click();
pas0 = await pas();
await table.locator("[data-planche-table-ajouter='1:100']").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages?.echellesAgence?.length === 1);
const ligne0 = (await modele()).annotations.reglages.echellesAgence[0];
check("ligne 1:100 ajoutée en un pas, depuis les réglages actuels (0,5 · 0,18 · 0,13)", (await pas()) === pas0 + 1 && ligne0.plumes.coupe === 0.5 && ligne0.plumes.vu === 0.18 && ligne0.plumes.cache === 0.13, JSON.stringify(ligne0));
const coupe = table.locator("[data-planche-table-echelle='1:100'] [data-planche-table-champ='coupe']");
await coupe.fill("0,35");
await coupe.press("Enter");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.echellesAgence[0].plumes.coupe === 0.35);
check("plume « coupé » 0,35 mm appliquée à la fenêtre 1:100", (await apercu()).includes('stroke-width="0.35"') && (await panneau.locator("[data-planche-fenetre-table]").getAttribute("data-planche-fenetre-table")) === "1:100");
await table.locator("[data-planche-table-echelle='1:100'] [data-planche-table-champ='format']").selectOption("centimetres");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.echellesAgence[0].format === "centimetres");
check("décimales sans objet en centimètres", await table.locator("[data-planche-table-echelle='1:100'] [data-planche-table-champ='precision']").isDisabled());
await coupe.fill("9");
await coupe.press("Enter");
check("plume hors bornes refusée, le motif est dit", ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "").includes("0,05 à 2 mm") && (await modele()).annotations.reglages.echellesAgence[0].plumes.coupe === 0.35);
await coupe.fill("0,35");
await coupe.press("Enter");
await panneau.screenshot({ path: `${OUT}/1-echelle-table.png` });
pas0 = await pas();
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.echellesAgence[0].format === "metres");
check("Annuler rend l'unité précédente, la plume reste", (await modele()).annotations.reglages.echellesAgence[0].plumes.coupe === 0.35);

// --- Emplacement saisi : nord vrai posé -----------------------------------------------------------------------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
const lieu = racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Parcelle exemple"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "90"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages?.emplacement?.nord === 90);
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
if ((await panneau.locator("[data-planche-fenetre]").count()) === 0) {
  const f = Object.values((await modele()).annotations.feuilles)[0];
  if ((await panneau.locator("[data-planche-feuille-apercu]").count()) === 0) await panneau.locator(`[data-planche-feuille='${f.id}'] button`).click();
  const img = panneau.locator("[data-planche-feuille-apercu]");
  const b = await img.boundingBox();
  await page.mouse.click(b.x + ((30 + 20) / 420) * b.width, b.y + ((20 + 15) / 297) * b.height);
}
await page.waitForSelector("[data-planche-fenetre-nord='pose']");
check("Emplacement saisi (nord 90°) : flèche du nord posée sur la feuille", (await apercu()).includes(">N<"));
// Capture lisible : la vue à 1:20 (200 × 150 mm sur l'A3).
await echelle.selectOption("20");
await page.waitForFunction(() => document.querySelector("[data-planche-fenetre-taille]")?.getAttribute("data-planche-fenetre-taille") === "200x150");
check("à 1:20 : échelle graphique 0 à 1 m", (await apercu()).includes(">1 m<"));
await panneau.screenshot({ path: `${OUT}/2-echelle-nord.png` });
// --- D1b : mire de 100 mm et PDF mesurable ----------------------------------------------------------------------------------
svg = await apercu();
check("mire de 100 mm posée au-dessus du cartouche", svg.includes(">100 mm<"));
await panneau.locator("[data-planche-feuille-mire]").uncheck();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].mire === false);
check("mire retirée d'un clic", !(await apercu()).includes(">100 mm<"));
await panneau.locator("[data-planche-feuille-mire]").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].mire === true);
const [dl] = await Promise.all([page.waitForEvent("download"), commande("exporter-feuille-pdf").click()]);
const cheminPdf = await dl.path();
const pdf = readFileSync(cheminPdf, "latin1");
mkdirSync(OUT, { recursive: true });
await dl.saveAs(`${OUT}/feuille-mesurable.pdf`);
check("PDF 1.6 : fenêtre déclarée (Viewport, Measure 1:20 en m), impression sans ajustement", pdf.startsWith("%PDF-1.6") && pdf.includes("/Type /Viewport") && pdf.includes("/Subtype /RL /R (1:20)") && pdf.includes("/PrintScaling /None"));
const notePdf = (await panneau.locator("[data-planche-feuilles-note]").textContent()) ?? "";
check("la note d'émission dit les échelles déclarées et rappelle la vérification au réglet", notePdf.includes("(1:20)") && notePdf.includes("vérifiez la mire au réglet"), notePdf);
// --- D2a : police libre incorporée et calques par balise ------------------------------------------------------------------
check("PDF : police Liberation Sans incorporée en sous-ensemble (Identity-H, ToUnicode)", pdf.includes("/FADIAA+LiberationSans") && pdf.includes("/FontFile2") && pdf.includes("/ToUnicode") && !pdf.includes("/BaseFont /Helvetica"));
check("PDF : calques optionnels nommés (habillage au moins)", pdf.includes("/OCProperties") && pdf.includes("/Type /OCG") && pdf.includes("/OC /oc1 BDC"));
check("la note dit la police incorporée et les calques", notePdf.includes("Police Liberation Sans incorporée"), notePdf);
// --- D1b : imprimer à l'échelle (Maj+M, K) -------------------------------------------------------------------------------
// La page d'impression s'ouvre dans une fenêtre dédiée (aucune iframe, ARC-10) : la recette la remplace par une fenêtre
// témoin qui garde la page écrite et compte les impressions.
await page.evaluate(() => {
  window.open = () => {
    const doc = { open() { window.__pageImpression = ""; }, write(h) { window.__pageImpression += h; }, close() {} };
    return { document: doc, focus() {}, print() { window.__impressions = (window.__impressions ?? 0) + 1; }, close() { window.__fenetreFermee = true; } };
  };
});
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='imprimer-feuille']").waitFor();
await page.keyboard.press("k");
const dialogue = panneau.locator("[data-planche-impression]");
await dialogue.waitFor();
const controlesOk = await dialogue.locator("[data-planche-impression-controle]").evaluateAll((l) => l.map((x) => `${x.getAttribute("data-planche-impression-controle")}:${x.getAttribute("data-ok")}`));
check("Maj+M, K : dialogue ouvert, papier fixé au format de la feuille, ajustement aucun", ((await dialogue.locator("[data-planche-impression-feuille]").textContent()) ?? "").includes("420 × 297 mm") && ((await dialogue.locator("[data-planche-impression-ajustement]").textContent()) ?? "").includes("100 %") && (await dialogue.locator("[data-planche-impression-papier]").isDisabled()));
check("contrôles avant l'envoi : échelles, mire, cadre", controlesOk.join(" ") === "echelles:oui mire:oui cadre:oui", controlesOk.join(" "));
check("le contrôle des échelles cite l'échelle déclarée", ((await dialogue.locator("[data-planche-impression-controle='echelles']").textContent()) ?? "").includes("1:20"));
await dialogue.screenshot({ path: `${OUT}/5-imprimer-dialogue.png` });
await page.screenshot({ path: `${OUT}/6-imprimer-planche.png` });
await dialogue.locator("[data-planche-impression-imprimer]").click();
await attendu(page.waitForFunction(() => window.__impressions === 1, null, { timeout: 15000 }), "impression demandée au navigateur");
check("« Imprimer » envoie la page d'impression au dialogue du navigateur", (await page.evaluate(() => window.__impressions)) === 1 && (await panneau.locator("[data-planche-impression]").count()) === 0);
const noteImpression = (await panneau.locator("[data-planche-feuilles-note]").textContent()) ?? "";
check("le rapport rappelle la mire à vérifier au réglet", noteImpression.includes("au format A3, à 100 %") && noteImpression.includes("mire à vérifier au réglet"), noteImpression);
check("fenêtre d'impression refermée après l'envoi, aucune iframe dans la page", (await page.evaluate(() => window.__fenetreFermee)) === true && (await page.locator("iframe").count()) === 0);
const pageImpression = await page.evaluate(() => window.__pageImpression);
const imprimee = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
imprimee.on("filechooser", () => {});
await imprimee.setContent(pageImpression ?? "");
const pdfImprime = Buffer.from(await imprimee.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
await imprimee.close();
const boitePage = /\/MediaBox \[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdfImprime);
check("page imprimée au format de la feuille (A3 paysage, 1190,55 × 841,89 pt), sans ajustement", !!boitePage && Math.abs(Number(boitePage[1]) - 1190.55) < 1 && Math.abs(Number(boitePage[2]) - 841.89) < 1 && (pdfImprime.match(/\/Type \/Page\b/g) ?? []).length === 1, boitePage ? `${boitePage[1]} × ${boitePage[2]}` : "MediaBox absente");
await commande("imprimer-feuille").click();
await dialogue.locator("[data-planche-impression-annuler]").click();
check("« Annuler » ferme le dialogue sans rien envoyer", (await panneau.locator("[data-planche-impression]").count()) === 0 && (await page.evaluate(() => window.__impressions)) === 1);
// --- D1c : échelle vraie (Maj+M, W), étalonnage de l'appareil hors de la Planche -----------------------------------------
await page.evaluate(() => { try { localStorage.removeItem("fadi.sandbox.planche.etalonnage-ecran"); } catch {} });
const pasAvantEchelle = await pas();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='echelle-vraie']").waitFor();
await page.keyboard.press("w");
const vraie = panneau.locator("[data-planche-echelle-vraie]");
await vraie.waitFor();
const pxCss = 96 / 25.4;
const largeurImg = async () => (await vraie.locator("[data-planche-echelle-vraie-feuille] img").boundingBox()).width;
check("Maj+M, W : feuille à sa taille papier, référence CSS avant étalonnage", (await vraie.locator("[data-planche-etalonnage]").getAttribute("data-planche-etalonnage")) === "aucun" && Math.abs((await largeurImg()) - 420 * pxCss) < 1.5 && (await vraie.locator("[data-planche-etalon-poignee]").count()) === 1);
const cadre0 = Number(await vraie.locator("[data-planche-etalon-cadre]").getAttribute("data-planche-etalon-cadre"));
check("cadre de la carte ID-1 à 85,60 mm de la référence CSS", Math.abs(cadre0 - 85.6 * pxCss) < 0.2, String(cadre0));
const poignee = await vraie.locator("[data-planche-etalon-poignee]").boundingBox();
await page.mouse.move(poignee.x + poignee.width / 2, poignee.y + poignee.height / 2);
await page.mouse.down();
await page.mouse.move(poignee.x + poignee.width / 2 + 20, poignee.y + poignee.height / 2, { steps: 5 });
await page.mouse.up();
await vraie.locator("[data-planche-etalon-poignee]").press("ArrowRight");
const cadre1 = Number(await vraie.locator("[data-planche-etalon-cadre]").getAttribute("data-planche-etalon-cadre"));
check("le cadre s'ajuste à la carte en glissant la poignée, puis aux flèches", Math.abs(cadre1 - cadre0 - 20.5) < 0.3, `${cadre0} → ${cadre1}`);
await vraie.locator("[data-planche-etalon-enregistrer]").click();
const pxMm = Number(await vraie.locator("[data-planche-etalonnage]").getAttribute("data-planche-etalonnage"));
const garde = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem("fadi.sandbox.planche.etalonnage-ecran") ?? "null"); } catch { return null; } });
check("étalonnage enregistré dans l'appareil (px/mm, date), la feuille suit", Math.abs(pxMm - cadre1 / 85.6) < 0.002 && garde?.pxParMm === pxMm && /^\d{4}-\d{2}-\d{2}$/.test(garde?.date ?? "") && Math.abs((await largeurImg()) - 420 * pxMm) < 1.5, `${pxMm} px/mm`);
check("l'étalonnage n'entre pas dans la Planche (aucun pas d'annulation)", (await pas()) === pasAvantEchelle && !JSON.stringify(await modele()).includes("pxParMm"));
const zoneFeuille = vraie.locator("[data-planche-echelle-vraie-feuille]");
const fen = Object.values((await modele()).annotations.feuilles)[0].fenetres[0];
await zoneFeuille.hover({ position: { x: (fen.x + 3) * pxMm, y: (fen.y + 3) * pxMm } });
const reglet = vraie.locator("[data-planche-reglet]");
await reglet.waitFor();
const texteReglet = (await reglet.textContent()) ?? "";
check("réglet sous la fenêtre : cm papier et m réels à son échelle (1:20)", (await reglet.getAttribute("data-planche-reglet")) === "20" && texteReglet.includes("2 cm") && texteReglet.includes("0,40 m") && texteReglet.includes("2 m"), texteReglet);
await vraie.screenshot({ path: `${OUT}/7-echelle-vraie.png` });
await zoneFeuille.hover({ position: { x: 4 * pxMm, y: 4 * pxMm } });
check("hors de toute fenêtre : lecture papier seule", (await reglet.getAttribute("data-planche-reglet")) === "papier" && !((await reglet.textContent()) ?? "").includes(" m"));
const noteVraie = (await panneau.locator("[data-planche-feuilles-note]").textContent()) ?? "";
check("la note dit l'échelle vraie et le réglet", noteVraie.includes("Échelle vraie") && noteVraie.includes("Le réglet suit la souris"), noteVraie);
await vraie.locator("[data-planche-echelle-vraie-revenir]").click();
check("« Revenir à la feuille » rend le panneau", (await panneau.locator("[data-planche-echelle-vraie]").count()) === 0 && (await panneau.locator("[data-planche-feuille-apercu]").count()) === 1);
await commande("echelle-vraie").click();
check("étalonnage relu à la réouverture", (await vraie.locator("[data-planche-etalonnage]").getAttribute("data-planche-etalonnage")) === String(pxMm) && (await vraie.locator("[data-planche-etalon-refaire]").count()) === 1);
await vraie.locator("[data-planche-echelle-vraie-revenir]").click();
// --- D1d : proposer échelle et format (Maj+M, Maj+E), lier les fenêtres (Maj+M, Maj+A) -------------------------------
const porteMaj = async (id, touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(touche);
};
if ((await panneau.locator("[data-planche-fenetre]").count()) === 0) {
  const img = panneau.locator("[data-planche-feuille-apercu]");
  const b = await img.boundingBox();
  await page.mouse.click(b.x + ((30 + 20) / 420) * b.width, b.y + ((20 + 15) / 297) * b.height);
  await panneau.locator("[data-planche-fenetre]").waitFor();
}
const feuilleD1d = async () => Object.values((await modele()).annotations.feuilles)[0];
const pasAvantProposer = await pas();
await porteMaj("proposer-echelle-format", "Shift+E");
const props = panneau.locator("[data-planche-propositions]");
await props.waitFor();
const couples = await props.locator("[data-planche-proposition]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-proposition")));
check("Maj+M, Maj+E : jusqu'à trois couples échelle et format avec leur remplissage ; rien n'est appliqué", couples.length >= 1 && couples.length <= 3 && couples.includes("1:20:A3") && (await pas()) === pasAvantProposer && ((await props.textContent()) ?? "").includes("%"), couples.join(" "));
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/8-propositions.png` });
const autreCouple = couples.find((x) => x !== "1:20:A3");
if (autreCouple) {
  await props.locator(`[data-planche-proposition='${autreCouple}']`).click();
  const [e, fmt] = autreCouple.split(":A");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pasAvantProposer + 1);
  const fp = await feuilleD1d();
  check("un couple choisi s'applique en un pas (échelle de la fenêtre et format de la feuille)", fp.format === Number(fmt) && `1:${fp.fenetres[0].echelle}` === e, autreCouple);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pasAvantProposer);
  const fa = await feuilleD1d();
  check("Annuler rend l'échelle et le format d'avant", fa.format === 3 && fa.fenetres[0].echelle === 20);
}
// Seconde fenêtre (coupe) de même échelle, posée plus bas : lier, déplacer, rompre.
check("Maj+M, Maj+A indisponible sans autre fenêtre de même échelle", await commande("lier-fenetres").isDisabled());
await commande("ajouter-fenetre").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 2);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("20");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].echelle === 20);
const position2 = panneau.locator("[data-planche-fenetre-champ='position']");
await position2.fill("70 ; 190");
await position2.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].y === 190);
await porteMaj("lier-fenetres", "Shift+A");
await page.waitForFunction(() => !!Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].lien);
let [w1, w2] = (await feuilleD1d()).fenetres;
check("lier : lien réciproque, la fenêtre choisie s'aligne sur l'axe de l'autre", w1.lien === w2.id && w2.lien === w1.id && Math.abs(w2.x - w1.x) < 0.01 && w2.y === 190, `${w1.x} / ${w2.x}`);
check("le panneau dit la fenêtre liée", ((await panneau.locator("[data-planche-fenetre-lien]").textContent()) ?? "").includes("Liée à la fenêtre 1"));
await position2.fill(`${w2.x + 15} ; 195`);
await position2.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].y === 195);
const [m1, m2] = (await feuilleD1d()).fenetres;
check("déplacer l'une déplace l'autre du même écart", Math.abs(m1.x - (w1.x + 15)) < 0.01 && Math.abs(m1.y - (w1.y + 5)) < 0.01 && Math.abs(m2.x - m1.x) < 0.01);
// Retour en arrière par la seconde : la première revient à sa place.
await position2.fill(`${w2.x} ; 190`);
await position2.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].y === 20);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("50");
check("changer l'échelle d'une seule fenêtre liée est refusé, avec le motif", ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "").includes("même échelle exigée") && (await feuilleD1d()).fenetres[1].echelle === 20);
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/9-fenetres-liees.png` });
await panneau.locator("[data-planche-fenetre-delier]").click();
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[1].lien);
check("« Rompre le lien » d'un clic : les fenêtres restent en place", (await feuilleD1d()).fenetres.every((w) => !w.lien) && Math.abs((await feuilleD1d()).fenetres[1].x - w2.x) < 0.01 && (await feuilleD1d()).fenetres[0].x === 30);
await commande("supprimer-fenetre").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
// --- D1d (3/3) : formats allongés, rouleau, zones et repères ---------------------------------------------------------
const champFormat = panneau.locator("[data-planche-feuille-champ='format']");
await champFormat.selectOption("A3x3");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].allonge === 3);
check("format allongé A3×3 (ISO 5457) : 891 × 420 mm en paysage, dans le résumé", ((await panneau.textContent()) ?? "").includes("A3×3") && ((await panneau.textContent()) ?? "").includes("420 × 891"));
await champFormat.selectOption("R594");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].rouleau === 594);
const longueur = Number(await panneau.locator("[data-planche-feuille-rouleau]").getAttribute("data-planche-feuille-rouleau"));
check("rouleau 594 mm : longueur calculée d'après les fenêtres, dite dans le panneau, bornée à 5 000 mm", longueur >= 594 && longueur <= 5000 && !("allonge" in (await feuilleD1d())), String(longueur));
await champFormat.selectOption("A3");
await page.waitForFunction(() => { const f = Object.values(window.fadiPlanche.modele().annotations.feuilles)[0]; return f.format === 3 && !("rouleau" in f) && !("allonge" in f); });
check("retour au format A3 : allonge et rouleau retirés", true);
await panneau.locator("[data-planche-feuille-reperes]").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].reperes === true);
const srcZones = decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
check("repères : zones de dessin et de texte montrées à l'aperçu", ["dessin", "texte"].every((z) => srcZones.includes(`data-zone-feuille="${z}"`)), srcZones.match(/data-zone-feuille="[^"]+"/g)?.join(" "));
const zoomR = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
zoomR.on("filechooser", () => {});
await zoomR.setViewportSize({ width: 1680, height: 1188 });
await zoomR.setContent(`<body style="margin:0;background:#fff"><img style="width:1680px" src="${await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")}"></body>`);
await zoomR.waitForTimeout(200);
await zoomR.screenshot({ path: `${OUT}/11-zones-reperes.png` });
await zoomR.close();
await panneau.locator("[data-planche-feuille-reperes]").uncheck();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].reperes !== true);
// Feuille seule, agrandie (aperçu SVG en millimètres rendu à 4 px/mm) : titres, échelle graphique, nord.
const zoom = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
zoom.on("filechooser", () => {});
await zoom.setViewportSize({ width: 1680, height: 1188 });
await zoom.setContent(`<body style="margin:0;background:#fff"><img style="width:1680px" src="${await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")}"></body>`);
await zoom.waitForTimeout(200);
await zoom.screenshot({ path: `${OUT}/4-feuille-a3.png` });
await zoom.close();
await page.screenshot({ path: `${OUT}/3-planche.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Échelle et planche à l'échelle » (D1a à D1d) : tous les contrôles passent.");
