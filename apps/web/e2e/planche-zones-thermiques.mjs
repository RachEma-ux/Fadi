/**
 * Recette « Zones thermiques » de la Planche (famille F17, lot 7 ; maquettes `analyses/familles/F17-Analyses/maquettes/
 * f17-lot7/` a à d, validation 107) :
 * - deux locaux côte à côte (sol de 6 × 3 m coupé en deux, hauteur déclarée 2,50 m) ;
 * - deux locaux choisis au tableau (Maj), « Former une zone » par Ctrl+Maj+Espace, Maj+B, Maj+Z : une zone, un pas ;
 *   refus motivé quand les locaux sont déjà zonés (rien n'est écrit) ;
 * - parois du local 1 proposées d'après la géométrie (mur commun : intérieure), tracées en tirets dans la vue avec leur
 *   lettre ; toucher une lettre choisit la paroi ; un genre retenu au tableau : un pas ; « Confirmer les propositions » :
 *   un pas, trait plein ;
 * - export (Ctrl+Maj+Espace, Maj+I, E) refusé avec ses motifs tant qu'une paroi est à confirmer ; toucher le motif choisit
 *   le local ; parois confirmées : fichier gbXML téléchargé puis relu (espaces, zone, surfaces par type, coordonnées) ;
 * - Annuler revient d'un pas ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-zones-thermiques node apps/web/e2e/planche-zones-thermiques.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-zones-thermiques";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `zones-${Date.now()}@example.com`, "planche-zones-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const survoler = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
};
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-locaux]");
const ouvrirPanneau = async () => {
  if ((await page.evaluate(() => window.fadiPlanche.panneau())) !== "locaux") await page.locator("[data-planche-panneau-icone='locaux']").click();
  await panneau.waitFor();
};
const commande = async (porte, lettre, attendu) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press(porte);
  await page.locator(`[data-planche-deux-temps-commande='${attendu}']`).waitFor();
  await page.keyboard.press(lettre);
};

// --- Deux locaux côte à côte ------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("l");
await survoler({ x: 1, y: 1, z: 0 });
for (const p of ["[0;0;0]", "[6;0;0]", "[6;3;0]", "[0;3;0]", "[0;0;0]"]) await saisir(p);
await page.keyboard.press("Escape");
await page.keyboard.press("l");
await survoler({ x: 3, y: 1, z: 0 });
for (const p of ["[3;0;0]", "[3;3;0]"]) await saisir(p);
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 2);
const faces = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).map((id) => ({ id })));
check("sol de 6 × 3 m coupé en deux faces", faces.length === 2);
for (const f of faces) {
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), f.id);
  const p0 = await pas();
  await vue.focus();
  await page.keyboard.press("Control+Shift+D");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, p0);
}
await page.evaluate(() => window.fadiPlanche.choisir([]));
let m = await modele();
const locaux = Object.values(m.annotations?.locaux ?? {}).sort((a, b) => a.numero.localeCompare(b.numero));
check("deux locaux créés (1 et 2)", locaux.length === 2, locaux.map((l) => l.numero).join(", "));
await ouvrirPanneau();
const ligne = (id) => panneau.locator(`[data-planche-local='${id}']`);
for (const l of locaux) {
  await ligne(l.id).click();
  // Attendre l'état observable : la ligne choisie, puis le formulaire réaligné sur ce local (son effet de remise à jour
  // efface une saisie faite avant lui). Une seule saisie ; au premier délai dépassé, diagnostic et échec.
  await panneau.locator(`[data-planche-local='${l.id}'][aria-selected='true']`).waitFor();
  const formulaire = panneau.locator(`[data-planche-locaux-formulaire='${l.id}']`);
  await formulaire.waitFor();
  const champ = formulaire.locator("[data-planche-local-champ='hauteur']");
  await champ.fill("2,50");
  await champ.press("Enter");
  try {
    await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.locaux[id].hauteur === 2.5, l.id, { timeout: 10000 });
  } catch (e) {
    const etat = await page.evaluate((id) => ({ hauteur: window.fadiPlanche.modele().annotations.locaux[id]?.hauteur ?? null,
      formulaire: document.querySelector(".planche-locaux-formulaire")?.getAttribute("data-planche-locaux-formulaire") ?? null,
      champ: document.querySelector("[data-planche-local-champ='hauteur']")?.value ?? null,
      erreur: document.querySelector("[data-planche-locaux-erreur]")?.getAttribute("data-planche-locaux-erreur") ?? null }), l.id);
    throw new Error(`hauteur 2,50 non enregistrée pour le local ${l.numero} : ${JSON.stringify(etat)} (${e.message.split("\n")[0]})`);
  }
}
check("hauteur 2,50 m déclarée pour les deux locaux", true);

// --- Zone thermique ---------------------------------------------------------------------------------------------------
check("colonne Zone : « — » hors zone", (await ligne(locaux[0].id).locator("[data-planche-local-zone]").getAttribute("data-planche-local-zone")) === "");
await ligne(locaux[0].id).click();
await ligne(locaux[1].id).click({ modifiers: ["Shift"] });
check("deux locaux choisis au tableau (Maj)", (await panneau.locator("[data-planche-zones-choisis]").getAttribute("data-planche-zones-choisis")) === "2");
const former = panneau.locator("[data-planche-commande='zones-thermiques']");
check("« Former une zone » : icône et raccourci Ctrl+Maj+Espace, Maj+B, Maj+Z", ((await former.getAttribute("title")) ?? "").includes("Maj+B, Maj+Z") && (await former.locator("svg").count()) === 1 && !(await former.isDisabled()));
let p0 = await pas();
await commande("Shift+B", "Shift+Z", "zones-thermiques");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, p0);
m = await modele();
const zones = Object.values(m.annotations?.zonesThermiques?.zones ?? {});
check("une zone de deux locaux, en un pas, gardée dans les annotations", zones.length === 1 && zones[0].locaux.length === 2, JSON.stringify(zones));
check("tableau des zones : surface 18,00 m², volume 45,00 m³, SHAB non évaluée", Math.abs(Number(await panneau.locator("[data-planche-zone-surface]").getAttribute("data-planche-zone-surface")) - 18) < 1e-9 && Math.abs(Number(await panneau.locator("[data-planche-zone-volume]").getAttribute("data-planche-zone-volume")) - 45) < 1e-9 && (await panneau.locator("[data-planche-zone-shab]").getAttribute("data-planche-zone-shab")) === "non-evaluee");
check("colonne Zone renseignée", (await ligne(locaux[0].id).locator("[data-planche-local-zone]").getAttribute("data-planche-local-zone")) === zones[0].nom);
await page.screenshot({ path: `${OUT}/1-zone.png` });
// Refus motivé : les mêmes locaux sont déjà dans une zone.
await ligne(locaux[0].id).click();
p0 = await pas();
await former.click();
await page.waitForTimeout(200);
check("refus motivé : local déjà zoné, rien n'est écrit", (await panneau.locator("[data-planche-zones-erreur]").getAttribute("data-planche-zones-erreur")) === "local-pris" && (await pas()) === p0);

// --- Parois du local 1 ------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-parois-local]").selectOption(locaux[0].id);
await page.waitForTimeout(200);
check("parois du local 1 : 4 murs, sol, plafond", (await panneau.locator("[data-planche-parois]").getAttribute("data-planche-parois")) === "6");
const genres = await panneau.locator("[data-planche-paroi-ligne]").evaluateAll((rs) => rs.map((r) => `${r.getAttribute("data-genre")}:${r.getAttribute("data-etat")}`));
check("proposition : mur commun intérieure, 3 extérieures, plancher bas, toiture ; toutes proposées", genres.filter((g) => g === "interieure:proposee").length === 1 && genres.filter((g) => g === "exterieure:proposee").length === 3 && genres.includes("plancher-bas:proposee") && genres.includes("toiture:proposee"), genres.join(" "));
const marques = page.locator("[data-planche-paroi]");
check("vue : 4 parois verticales en tirets, lettre et couleur", (await marques.count()) === 4 && (await marques.evaluateAll((e) => e.every((x) => x.getAttribute("data-etat") === "proposee"))) && (await marques.evaluateAll((e) => e.map((x) => x.textContent).sort().join(""))) === "EEEI");
await page.screenshot({ path: `${OUT}/2-parois-proposees.png` });
const cleI = await page.locator("[data-planche-paroi][data-genre='interieure']").getAttribute("data-planche-paroi");
await page.locator("[data-planche-paroi][data-genre='interieure']").dispatchEvent("pointerdown");
await page.waitForTimeout(150);
check("toucher la lettre choisit la paroi au tableau", ((await panneau.locator(`[data-planche-paroi-ligne='${cleI}']`).getAttribute("class")) ?? "").includes("est-choisi"));
p0 = await pas();
await panneau.locator(`[data-planche-paroi-genre='${cleI}']`).selectOption("interieure");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, p0);
check("genre retenu au tableau : un pas, trait plein", (await page.locator(`[data-planche-paroi='${cleI}']`).getAttribute("data-etat")) === "confirmee");

// --- Export refusé avec ses motifs ----------------------------------------------------------------------------------------
await commande("Shift+I", "e", "exporter-energie");
const boite = page.locator("[data-planche-export-energie]");
await boite.waitFor();
const refus = (await boite.locator("[data-planche-export-refus]").getAttribute("data-planche-export-refus")) ?? "";
check("export refusé : parois à confirmer ; « Exporter » grisé", refus.includes("non-confirmees") && (await boite.locator("[data-planche-export-exporter]").isDisabled()), refus);
check("aperçu : 2 espaces, 11 surfaces", (await boite.locator("[data-planche-export-espaces]").getAttribute("data-planche-export-espaces")) === "2" && (await boite.locator("[data-planche-export-surfaces]").getAttribute("data-planche-export-surfaces")) === "11");
check("constats sans blocage : point de base et Emplacement absents", ((await boite.locator("[data-planche-export-constats]").getAttribute("data-planche-export-constats")) ?? "").includes("point-de-base-absent"));
await page.screenshot({ path: `${OUT}/3-export-refuse.png` });
const motif = boite.locator(`[data-planche-export-motif='${locaux[1].id}']`);
await motif.click();
await boite.waitFor({ state: "detached" });
check("toucher le motif choisit le local 2", (await panneau.locator("[data-planche-parois-local]").inputValue()) === locaux[1].id);

// --- Confirmer les propositions (un pas par local) ---------------------------------------------------------------------
for (const l of locaux) {
  await panneau.locator("[data-planche-parois-local]").selectOption(l.id);
  await page.waitForTimeout(150);
  p0 = await pas();
  await panneau.locator("[data-planche-parois-confirmer]").click();
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, p0);
}
check("parois confirmées : trait plein dans la vue", await marques.evaluateAll((e) => e.length === 4 && e.every((x) => x.getAttribute("data-etat") === "confirmee")));
m = await modele();
check("12 confirmations gardées (6 parois × 2 locaux)", Object.keys(m.annotations?.zonesThermiques?.confirmations ?? {}).length === 12);
await page.screenshot({ path: `${OUT}/4-parois-confirmees.png` });

// --- Export téléchargé et relu -------------------------------------------------------------------------------------------
await commande("Shift+I", "e", "exporter-energie");
await boite.waitFor();
check("plus aucun refus", (await boite.locator("[data-planche-export-refus]").count()) === 0 && !(await boite.locator("[data-planche-export-exporter]").isDisabled()));
const [telechargement] = await Promise.all([page.waitForEvent("download"), boite.locator("[data-planche-export-exporter]").click()]);
const chemin = `${OUT}/${telechargement.suggestedFilename()}`;
await telechargement.saveAs(chemin);
const xml = readFileSync(chemin, "utf8");
const compte = (re) => (xml.match(re) ?? []).length;
check("fichier .xml téléchargé", chemin.endsWith(".xml") && xml.startsWith("<?xml"), chemin);
check("gbXML 7.03, espace de noms gbxml.org, mètres", xml.includes('<gbXML xmlns="http://www.gbxml.org/schema" version="7.03"') && xml.includes('lengthUnit="Meters"'));
check("structure : Campus > Building > 2 Space ; 1 Zone ; Campus avant Zone", compte(/<Campus /g) === 1 && compte(/<Building /g) === 1 && compte(/<Space /g) === 2 && compte(/<Zone /g) === 1 && xml.indexOf("<Campus ") < xml.indexOf("<Zone "));
check("surfaces : 6 ExteriorWall, 1 InteriorWall, 2 SlabOnGrade, 2 Roof", compte(/surfaceType="ExteriorWall"/g) === 6 && compte(/surfaceType="InteriorWall"/g) === 1 && compte(/surfaceType="SlabOnGrade"/g) === 2 && compte(/surfaceType="Roof"/g) === 2);
check("mur intérieur écrit une fois, avec ses deux espaces", /surfaceType="InteriorWall"[\s\S]*?<AdjacentSpaceId[^>]*\/>[\s\S]*?<AdjacentSpaceId[^>]*\/>[\s\S]*?<\/Surface>/.test(xml));
check("chaque surface a un contour de 4 points ou plus", [...xml.matchAll(/<PolyLoop>([\s\S]*?)<\/PolyLoop>/g)].every((p) => (p[1].match(/<CartesianPoint>/g) ?? []).length >= 4));
check("aucune valeur thermique inventée (pas de U ni de conductivité sans saisie)", !xml.includes("<U-value") && !xml.includes("<Conductivity"));
check("message : gbXML exporté", ((await panneau.locator("[data-planche-locaux-note]").textContent()) ?? "").includes("gbXML exporté"));

// --- Annuler -------------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-annuler]").click();
await page.waitForTimeout(200);
m = await modele();
check("Annuler retire la dernière confirmation (6 restent)", Object.keys(m.annotations?.zonesThermiques?.confirmations ?? {}).length === 6);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des zones thermiques : tous les contrôles passent.");
