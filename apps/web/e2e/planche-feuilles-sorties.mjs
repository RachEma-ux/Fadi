/**
 * Recette « Sorties de la feuille », lot D2b (C2, volet D : D7-F11-206, -213, -162, -184 ; maquettes
 * `analyses/familles/C2-Presentation/maquettes/d2/c2-d2a-sorties.png` et `c2-d2c-styles-calques.png`), dans le panneau
 * Feuilles existant :
 * - deux rectangles balisés « Projeté » et « Existant » (gabarit d'agence d'essai, sans table de plumes) ;
 * - sortie d'origine (écran, noir et blanc) ; « Couleur » : traits à la couleur de leur balise ;
 * - « Existant » en demi-teinte dans la fenêtre (gris 40 %, 0,25 mm) ;
 * - « Niveaux de gris » : luminance sans table ; table de plumes de l'agence : ligne ajoutée depuis le gris actuel,
 *   plume et gris réglés, un pas par réglage ; « Noir et blanc » garde la plume de la table ;
 * - styles « Plan de permis » (coupé et textes réglables, textes de la feuille suspendus) et « Croquis » (traits tremblés,
 *   PDF compris) ; Annuler ;
 * - (D2c) noms des calques au préréglage ISO 13567 ; Maj+M, X (SVG) et Maj+M, H (fichier hors ligne, ouvert sans réseau :
 *   calques à cocher, recherche) ; Maj+M, T (lisibilité : défaut signalé et montré, rien n'est corrigé) ; avant le PDF, la
 *   liste s'ouvre et « Émettre quand même » émet ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-feuilles-sorties node apps/web/e2e/planche-feuilles-sorties.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-feuilles-sorties";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `feuilles-sorties-${Date.now()}@example.com`, "planche-feuilles-sorties-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};
const ouvrirPanneau = async (id) => {
  if ((await racine.locator(`[data-planche-panneau='${id}']`).count()) === 0) await racine.locator(`[data-planche-panneau-icone='${id}']`).click();
  return racine.locator(`[data-planche-panneau='${id}']`);
};

// --- Gabarit d'agence d'essai : deux balises, aucune table de plumes -----------------------------------------------------------
const gabarit = {
  format: "fadi-gabarit/1",
  nom: "Agence · Sorties",
  source: "Gabarit d'essai de la recette (aucune donnée réelle)",
  unite: "m",
  pas: 0.001,
  balises: [
    { nom: "Projeté", couleur: "#1d2a25" },
    { nom: "Existant", couleur: "#b3261e", phase: "existant" },
  ],
};
await vue.focus();
await page.keyboard.press("Control+Shift+9");
const pGabarit = racine.locator("[data-planche-panneau='gabarit']");
await pGabarit.waitFor();
await page.locator("[data-planche-gabarit-fichier]").setInputFiles({ name: "agence-sorties.fadi-gabarit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(gabarit), "utf8") });
await pGabarit.locator("[data-planche-gabarit-note]").waitFor();
await pGabarit.locator("[data-planche-commande='creer-planche-gabarit']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.balises ?? {}).length === 2, null, { timeout: 30000 });
const balises = Object.values((await modele()).annotations.balises);
const projete = balises.find((b) => b.nom === "Projeté");
const existant = balises.find((b) => b.nom === "Existant");

// Rectangle « Projeté » de 4 × 3 m, puis rectangle « Existant » de 3 × 3 m accolé à droite.
const pBalises = await ouvrirPanneau("balises");
await pBalises.locator("[data-planche-balise-courante]").selectOption(projete.id);
await vue.focus();
await page.keyboard.press("r");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
await page.mouse.move(boite.x + boite.width * 0.3, boite.y + boite.height * 0.55, { steps: 4 });
await page.mouse.click(boite.x + boite.width * 0.3, boite.y + boite.height * 0.55);
await page.mouse.move(boite.x + boite.width * 0.3 + 60, boite.y + boite.height * 0.55 + 30, { steps: 4 });
await saisir("4;3");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
const sommets = Object.values((await modele()).racine.sommets).map((v) => v.position);
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
await pBalises.locator("[data-planche-balise-courante]").selectOption(existant.id);
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("r");
const depart = await ecran({ x: xMax + 1, y: yMin, z: 0 });
await page.mouse.move(depart.x, depart.y, { steps: 4 });
await page.mouse.click(depart.x, depart.y);
await page.mouse.move(depart.x + 50, depart.y - 30, { steps: 4 });
await saisir("3;3");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 2);
await page.keyboard.press("Escape");
const aretes = Object.values((await modele()).racine.aretes);
check("deux rectangles balisés « Projeté » et « Existant »", aretes.filter((a) => a.balise === projete.id).length === 4 && aretes.filter((a) => a.balise === existant.id).length === 4, JSON.stringify(aretes.map((a) => a.balise)));

// --- Feuille et fenêtre à 1:50, vue de dessus sans coupe ---------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
const commande = (id) => page.locator(`[data-planche-panneau='feuilles'] [data-planche-commande='${id}']`);
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const feuille = async () => Object.values((await modele()).annotations.feuilles)[0];
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations.feuilles ?? {}).length === 1);
await commande("ajouter-fenetre").click();
await page.waitForSelector("[data-planche-fenetre-taille]");
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("50");
await panneau.locator("[data-planche-fenetre-champ='coupe']").selectOption("aucune");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].coupe === "aucune");
const sorties = panneau.locator("[data-planche-sorties]");
const sortie = (v) => sorties.locator(`[data-planche-sortie='${v}']`);
const attendreSortie = (etat) => page.waitForFunction((e) => document.querySelector("[data-planche-sorties]")?.getAttribute("data-planche-sorties") === e, etat);
const ROUGE = 'stroke="rgb(179,38,30)"';
let svg = await apercu();
check("sortie d'origine : écran, noir et blanc ; aucun trait coloré", (await sorties.getAttribute("data-planche-sorties")) === "ecran:noir-blanc" && !svg.includes(ROUGE) && (await sortie("couleurs:noir-blanc").isChecked()));
check("sans table de plumes : le panneau le dit", ((await sorties.locator("[data-planche-sortie-aide-couleurs]").textContent()) ?? "").includes("Sans table de plumes"));

// --- Couleur, puis demi-teinte de « Existant » ---------------------------------------------------------------------------------
let pas0 = await pas();
await sortie("couleurs:couleur").check({ force: true });
await attendreSortie("ecran:couleur");
svg = await apercu();
check("« Couleur » en un pas : traits « Existant » en rouge (#b3261e)", (await pas()) === pas0 + 1 && svg.includes(ROUGE));
const src = {};
src.couleur = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
const demi = panneau.locator(`[data-planche-fenetre-demi-balise='Existant']`);
await demi.check();
await page.waitForFunction((id) => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].demiTeinte?.[0] === id, existant.id);
svg = await apercu();
check("« Existant » en demi-teinte : gris 40 %, trait de 0,25 mm ; « Projeté » inchangé", !svg.includes(ROUGE) && svg.includes('stroke="rgb(153,153,153)" stroke-width="0.25"') && svg.includes('stroke="rgb(29,42,37)"'));
check("la scène n'est pas modifiée (réglage de la fenêtre)", Object.values((await modele()).racine.aretes).every((a) => a.balise === projete.id || a.balise === existant.id));
src.demi = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
await panneau.screenshot({ path: `${OUT}/1-couleur-demi-teinte.png` });
await demi.uncheck();
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].demiTeinte);

// --- D1d : remplacements de la fenêtre (balise cachée, plume, poché) ; la scène reste inchangée -------------------------------
const fenetreRemplacee = () => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].remplacements;
const remplacements = panneau.locator("[data-planche-remplacements]");
if (!(await remplacements.evaluate((d) => d.open))) await remplacements.locator("summary").click();
const pasR = await pas();
await remplacements.locator("[data-planche-remplacement-cacher='Projeté']").check();
await page.waitForFunction(fenetreRemplacee);
svg = await apercu();
check("remplacement : « Projeté » caché dans cette fenêtre seule, en un pas ; le signe le dit", !svg.includes('stroke="rgb(29,42,37)"') && svg.includes(ROUGE) && (await pas()) === pasR + 1 && (await panneau.locator("[data-planche-fenetre-remplacee]").count()) === 1);
check("la scène source reste inchangée", Object.values((await modele()).racine.aretes).filter((a) => a.balise === projete.id).length === 4 && (await modele()).annotations.balises[projete.id].visible !== false);
await remplacements.locator("[data-planche-remplacement-cacher='Projeté']").uncheck();
const plumeExistant = remplacements.locator("[data-planche-remplacement-plume='Existant']");
await plumeExistant.fill("0,7");
await plumeExistant.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].remplacements?.plumes?.[0]?.plume === 0.7);
await remplacements.locator("[data-planche-remplacement-poche]").selectOption("gris");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].remplacements?.poche === "gris");
svg = await apercu();
check("plume 0,7 mm imposée à « Existant » dans la fenêtre ; poché gris", svg.includes(`${ROUGE} stroke-width="0.7"`));
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/9-remplacements.png` });
await remplacements.locator("[data-planche-remplacements-revenir]").click();
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].remplacements);
check("« Revenir à la scène » efface les remplacements", !(await apercu()).includes(`${ROUGE} stroke-width="0.7"`) && (await panneau.locator("[data-planche-fenetre-remplacee]").count()) === 0);

// --- Niveaux de gris et table de plumes de l'agence ----------------------------------------------------------------------------
await sortie("couleurs:gris").check({ force: true });
await attendreSortie("ecran:gris");
const lum = Math.round((0.2126 * 179 + 0.7152 * 38 + 0.0722 * 30));
svg = await apercu();
check(`« Niveaux de gris » sans table : rouge rendu par sa luminance (${lum})`, svg.includes(`stroke="rgb(${lum},${lum},${lum})"`));
const table = panneau.locator("[data-planche-table-plumes]");
await table.locator("summary").click();
check("table de plumes vide annoncée", (await table.locator("[data-planche-plumes-vide]").count()) === 1);
await table.locator("[data-planche-plumes-choix]").selectOption("#b3261e");
pas0 = await pas();
await table.locator("[data-planche-plumes-ajouter]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages?.plumesAgence?.length === 1);
const ligne0 = (await modele()).annotations.reglages.plumesAgence[0];
check("ligne ajoutée en un pas, gris repris de la sortie actuelle, sans plume", (await pas()) === pas0 + 1 && ligne0.couleur === "#b3261e" && ligne0.plume === undefined && Math.abs(ligne0.gris - (1 - lum / 255) * 100) < 0.3 && (await apercu()) === svg, JSON.stringify(ligne0));
const champ = async (k, v) => {
  const c = table.locator(`[data-planche-table-plume='#b3261e'] [data-planche-plume-champ='${k}']`);
  await c.fill(v);
  await c.press("Enter");
};
await champ("plume", "0,7");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.plumesAgence[0].plume === 0.7);
await champ("gris", "50");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.plumesAgence[0].gris === 50);
svg = await apercu();
check("plume 0,7 mm et gris 50 % de la table appliqués à « Existant »", svg.includes('stroke="rgb(128,128,128)" stroke-width="0.7"'));
check("le panneau dit que la table s'applique", ((await sorties.locator("[data-planche-sortie-aide-couleurs]").textContent()) ?? "").includes("Par la table de plumes"));
await champ("gris", "140");
check("gris hors bornes refusé, le motif est dit", ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "").includes("0 à 100") && (await modele()).annotations.reglages.plumesAgence[0].gris === 50);
await champ("gris", "50");
await sortie("couleurs:noir-blanc").check({ force: true });
await attendreSortie("ecran:noir-blanc");
svg = await apercu();
check("« Noir et blanc » : tout en noir, plume de la table gardée", !svg.includes("rgb(128,128,128)") && svg.includes('stroke="rgb(0,0,0)" stroke-width="0.7"'));
await table.screenshot({ path: `${OUT}/2-table-plumes.png` });

// --- Plan de permis --------------------------------------------------------------------------------------------------------------
await sortie("style:permis").check({ force: true });
await attendreSortie("permis:noir-blanc");
svg = await apercu();
check("« Plan de permis » : titres à 5 mm, textes de la feuille suspendus et annoncés", /font-size="5"[^>]*>1 — Vue de dessus</.test(svg) && (await panneau.locator("[data-planche-feuille-texte='titres']").isDisabled()) && (await panneau.locator("[data-planche-feuille-textes-permis]").count()) === 1);
const titresPermis = panneau.locator("[data-planche-permis-champ='titres']");
await titresPermis.selectOption("7");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].sortie?.permis?.titres === 7);
check("réglage du style modifiable : titres à 7 mm", /font-size="7"[^>]*>1 — Vue de dessus</.test(await apercu()));
const coupe = panneau.locator("[data-planche-permis-champ='coupe']");
await coupe.fill("3");
await coupe.press("Enter");
check("plume de coupé hors bornes refusée", ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "").length > 0 && (await feuille()).sortie.permis.coupe === 0.7);
await coupe.fill("0,7");
await coupe.press("Enter");
check("l'échelle de la fenêtre ne change pas", (await feuille()).fenetres[0].echelle === 50 && (await apercu()).includes(">ÉCHELLE 1:50<"));
src.permis = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
await panneau.locator(".planche-feuilles-props").screenshot({ path: `${OUT}/3-plan-de-permis.png` });

// --- Croquis, PDF, Annuler ---------------------------------------------------------------------------------------------------------
await sortie("style:croquis").check({ force: true });
await attendreSortie("croquis:noir-blanc");
svg = await apercu();
check("« Croquis » : traits du dessin tremblés (polylignes), cotes et cadre droits", svg.includes("<polyline") && svg.includes("<rect"));
check("textes de la feuille rétablis hors « Plan de permis »", !(await panneau.locator("[data-planche-feuille-texte='titres']").isDisabled()));
src.croquis = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
const [dl] = await Promise.all([page.waitForEvent("download"), commande("exporter-feuille-pdf").click()]);
const pdf = readFileSync(await dl.path(), "latin1");
await dl.saveAs(`${OUT}/feuille-croquis.pdf`);
check("PDF du croquis : chemins tremblés (plusieurs segments par trait)", /m( [0-9.-]+ [0-9.-]+ l){3,} S/.test(pdf));
pas0 = await pas();
await page.locator("[data-planche-annuler]").click();
await attendreSortie("permis:noir-blanc");
check("Annuler rend « Plan de permis » en un pas", (await pas()) === pas0 - 1);

// --- D2c : noms des calques (ISO 13567), SVG et fichier hors ligne par la porte Maj+M, lisibilité ----------------------------
const calques = panneau.locator("[data-planche-table-calques]");
await calques.locator("summary").click();
await calques.locator("[data-planche-calques-preregle]").selectOption("iso-13567");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages?.calquesAgence?.preregle === "iso-13567");
const iso = (k) => calques.locator(`[data-planche-table-calque='Existant'] [data-planche-calque-iso='${k}']`);
await iso("agent").fill("A");
await iso("element").fill("WALL");
await iso("statut").fill("E");
await iso("statut").press("Enter");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.calquesAgence.lignes[0]?.calque === "A-WALL----E");
check("ISO 13567 : champs saisis, nom « A-WALL----E » composé, Projeté garde son nom", ((await calques.locator("[data-planche-table-calque='Existant'] [data-planche-calque-sortie]").textContent()) ?? "") === "A-WALL----E" && ((await calques.locator("[data-planche-table-calque='Projeté'] [data-planche-calque-sortie]").textContent()) ?? "") === "Projeté");
await iso("element").fill("MUR*");
await iso("element").press("Enter");
check("champ ISO invalide refusé, le motif est dit", ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "").includes("ISO 13567") && (await modele()).annotations.reglages.calquesAgence.lignes[0].calque === "A-WALL----E");
await iso("element").fill("WALL");
await iso("element").press("Enter");
await calques.screenshot({ path: `${OUT}/5-noms-calques.png` });
const porte = async (id, touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(touche);
};
const [dlSvg] = await Promise.all([page.waitForEvent("download"), porte("exporter-feuille-svg", "x")]);
const svgFichier = readFileSync(await dlSvg.path(), "utf8");
await dlSvg.saveAs(`${OUT}/feuille.svg`);
check("Maj+M, X : SVG en millimètres papier, calque nommé par la table", dlSvg.suggestedFilename().endsWith(".svg") && svgFichier.includes('width="420mm"') && svgFichier.includes('inkscape:label="A-WALL----E"') && svgFichier.includes('inkscape:label="Projeté"'), dlSvg.suggestedFilename());
const [dlHtml] = await Promise.all([page.waitForEvent("download"), porte("exporter-feuille-html", "h")]);
const cheminHtml = `${OUT}/feuille-hors-ligne.html`;
await dlHtml.saveAs(cheminHtml);
const html = readFileSync(cheminHtml, "utf8");
check("Maj+M, H : un seul .html sans ressource externe", dlHtml.suggestedFilename().endsWith(".html") && !/<script[^>]+src=|<link[^>]+href=/.test(html));
const horsLigne = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
horsLigne.on("filechooser", () => {});
await horsLigne.route("**/*", (r) => (r.request().url().startsWith("file:") ? r.continue() : r.abort()));
await horsLigne.goto(`file://${resolve(cheminHtml)}`);
const groupes = () => horsLigne.evaluate(() => [...document.querySelectorAll('g[data-calque="balise:' + document.querySelector('input[data-calque^="balise:"]').dataset.calque.slice(7) + '"]')].map((g) => g.style.display));
await horsLigne.locator('input[data-calque^="balise:"]').first().uncheck();
check("fichier hors ligne : un calque se masque d'une case", (await groupes()).every((d) => d === "none"));
await horsLigne.locator("#recherche").fill("dessus");
check("fichier hors ligne : recherche de texte sans accents", ((await horsLigne.locator("#compte").textContent()) ?? "").startsWith("1 "));
await horsLigne.screenshot({ path: `${OUT}/6-fichier-hors-ligne.png` });
// D5 : deux points d'une fenêtre au 1:50, fichier autonome sans appel réseau.
const mesureVue = (await feuille()).fenetres[0];
const svgHorsLigne = horsLigne.locator("#feuille svg");
const toucher = async (x, y) => {
  const pt = await svgHorsLigne.evaluate((svg, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [x, y]);
  await horsLigne.mouse.click(pt.x, pt.y);
};
await horsLigne.locator("#mesurer").click();
await toucher(mesureVue.x + 10, mesureVue.y + 12);
await toucher(mesureVue.x + 30, mesureVue.y + 12);
// Le clic tombe sur un pixel entier : l'écart toléré est celui d'un pixel par point (20 mm papier ≈ 1 m au 1:50).
const texteMesure = (await horsLigne.locator("#mesure-resultat").textContent()) ?? "";
const valeurMesure = Number((texteMesure.match(/Distance projetée : ([\d,]+) m/)?.[1] ?? "").replace(",", "."));
const pixelPapier = await svgHorsLigne.evaluate((svg) => 1 / svg.getScreenCTM().a);
check("D5 : la mesure annonce 1 m pour 20 mm papier au 1:50", Number.isFinite(valeurMesure) && Math.abs(valeurMesure - 1) <= (2 * pixelPapier * 50) / 1000, texteMesure);
await toucher(mesureVue.x + 10, mesureVue.y + 12);
await toucher(3, 3);
check("D5 : mesurer hors du cadre de la vue est refusé", (await horsLigne.locator("#mesure-resultat").textContent()).includes("sans ambiguïté"));
await horsLigne.close();
// Lisibilité : une plume de 0,05 mm dans la table donne des traits trop fins.
await champ("plume", "0,05");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.plumesAgence[0].plume === 0.05);
await porte("controler-lisibilite", "t");
const liste = panneau.locator("[data-planche-lisibilite]");
await liste.waitFor();
check("Maj+M, T : traits sous 0,13 mm signalés, rien n'est corrigé", (await liste.locator("[data-planche-defaut='trait-fin']").count()) === 1 && (await modele()).annotations.reglages.plumesAgence[0].plume === 0.05 && (await liste.locator("[data-planche-lisibilite-emettre]").count()) === 0);
await liste.locator("[data-planche-defaut-aller='0']").click();
await page.waitForFunction(() => decodeURIComponent(document.querySelector("[data-planche-feuille-apercu]")?.getAttribute("src") ?? "").includes("data-zone-defaut"));
check("« Aller au défaut » encadre la zone sur l'aperçu", true);
await panneau.locator(".planche-feuilles-apercu, [data-planche-feuille-apercu]").first().screenshot({ path: `${OUT}/7-lisibilite-apercu.png` }).catch(() => {});
await liste.screenshot({ path: `${OUT}/8-lisibilite-liste.png` });
await liste.locator("[data-planche-lisibilite-revenir]").click();
check("« Revenir corriger » ferme la liste", (await panneau.locator("[data-planche-lisibilite]").count()) === 0);
let telecharges = 0;
page.on("download", () => telecharges++);
await commande("exporter-feuille-pdf").click();
await liste.waitFor();
check("avant l'émission du PDF : la liste s'ouvre, rien n'est émis", telecharges === 0 && (await liste.locator("[data-planche-lisibilite-emettre]").count()) === 1);
const [dlForce] = await Promise.all([page.waitForEvent("download"), liste.locator("[data-planche-lisibilite-emettre]").click()]);
check("« Émettre quand même » émet le PDF", dlForce.suggestedFilename().endsWith(".pdf") && (await panneau.locator("[data-planche-lisibilite]").count()) === 0);

// Quatre sorties de la même feuille côte à côte (aperçus SVG en millimètres).
const planche = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
planche.on("filechooser", () => {});
await planche.setViewportSize({ width: 1700, height: 1240 });
const case_ = (titre, s) => `<figure style="margin:0"><figcaption style="font:600 18px sans-serif;margin:0 0 6px">${titre}</figcaption><img style="width:820px;border:1px solid #ccc" src="${s}"></figure>`;
await planche.setContent(`<body style="margin:16px;background:#fff;display:grid;grid-template-columns:820px 820px;gap:16px">${case_("Écran (couleur)", src.couleur)}${case_("Plan de permis, noir et blanc", src.permis)}${case_("Croquis, même échelle", src.croquis)}${case_("Existant en demi-teinte", src.demi)}</body>`);
await planche.waitForTimeout(300);
await planche.screenshot({ path: `${OUT}/4-quatre-sorties.png` });
await planche.close();

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Sorties de la feuille » (D2b, D2c, D1d remplacements) : tous les contrôles passent.");
