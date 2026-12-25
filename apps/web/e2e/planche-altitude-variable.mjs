/**
 * Recette « Altitude variable » de la Planche (cas 4 du catalogue, lot C1, étape 1c, deuxième partie : D4-F23-046 ;
 * maquette `c1-etape-1c-etages-repetes.png`, bloc du bas) :
 * - Ctrl+Maj+Espace, Maj+B, A ouvre « Altitude variable » sur le niveau choisi ; sans relevé, altitude et reprise sont
 *   « non évaluées » ;
 * - une zone nommée, avec sa source et trois points mesurés (x ; y ; z), s'enregistre en un pas : altitude relevée
 *   2,88 à 2,97 m, colonne Brut « +2,88 à +2,97 m » et mention « arase relevée » ;
 * - le raccord au niveau neuf (3,00) donne la reprise calculée 0,03 à 0,12 m ; Annuler la remet « non évaluée » ;
 * - une ligne illisible et un nom déjà pris sont refusés sans rien écrire ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-altitude-variable node apps/web/e2e/planche-altitude-variable.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-altitude-variable";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `altitude-variable-${Date.now()}@example.com`, "planche-altitude-variable-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const panneau = page.locator("[data-planche-niveaux]");
const lignes = panneau.locator("[data-planche-niveau]");
const hote = page.locator("[data-planche-vue]");
const deuxTemps = async (lettre) => {
  await hote.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+B");
  await page.waitForTimeout(60);
  await page.keyboard.press(lettre);
};

// --- Un niveau existant -----------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await panneau.waitFor();
await panneau.locator("[data-planche-niveau-champ='nom']").fill("Existant");
await panneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await panneau.locator("[data-planche-niveau-champ='hauteur']").fill("2,90");
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await lignes.first().waitFor();
let m = await modele();
const niveau = Object.values(m.annotations.niveaux)[0];
const ligne = panneau.locator(`[data-planche-niveau='${niveau.id}']`);
await ligne.click();

// --- Altitude variable : Ctrl+Maj+Espace, Maj+B, A --------------------------------------------------------------------
const bouton = panneau.locator("[data-planche-commande='altitude-variable']");
check("« Altitude variable » dans la barre : icône et raccourci Maj+B, A", (await bouton.locator("svg").count()) === 1 && ((await bouton.getAttribute("title")) ?? "").includes("Maj+B, A"));
await deuxTemps("a");
const form = panneau.locator(`[data-planche-arase='${niveau.id}']`);
await form.waitFor();
check("formulaire ouvert : nouvelle zone, altitude et reprise non évaluées", (await form.locator("[data-planche-arase-zone]").inputValue()) === "" && (await form.locator("[data-planche-arase-altitude]").getAttribute("data-planche-arase-altitude")) === "non-evaluee" && (await form.locator("[data-planche-arase-reprise]").getAttribute("data-planche-arase-reprise")) === "non-evaluee");

// --- Une zone relevée -------------------------------------------------------------------------------------------------
const pas0 = await pas();
await form.locator("[data-planche-arase-champ='nom']").fill("Façade nord");
await form.locator("[data-planche-arase-champ='source']").fill("Nuage de points du 12.10");
await form.locator("[data-planche-arase-champ='points']").fill("0 ; 0 ; 2,88\n4 ; 0 ; 2,94\n8 ; 0 ; 2,97");
await form.locator("[data-planche-arase-champ='nom']").focus();
await page.waitForFunction((id) => (window.fadiPlanche.modele().annotations.niveaux[id].arase?.zones[0]?.points.length ?? 0) === 3, niveau.id);
m = await modele();
const zone = m.annotations.niveaux[niveau.id].arase.zones[0];
check("zone enregistrée : nom, source, 3 points", zone.nom === "Façade nord" && zone.source === "Nuage de points du 12.10" && zone.points.map((p) => p.z).join(" ") === "2.88 2.94 2.97", JSON.stringify(zone));
check("altitude relevée 2,88 à 2,97 m", (await form.locator("[data-planche-arase-altitude]").getAttribute("data-planche-arase-altitude")) === "2.88|2.97");
check("sans raccord, reprise « non évaluée »", (await form.locator("[data-planche-arase-reprise]").getAttribute("data-planche-arase-reprise")) === "non-evaluee");
const brut = (await ligne.locator("[data-planche-niveau-arase]").textContent()) ?? "";
check("colonne Brut : plage relevée et « arase relevée »", brut.includes("2,88") && brut.includes("2,97") && brut.includes("arase relevée"), brut);
const pasZone = await pas();
check("un pas par champ quitté, trois au plus (nom, source, points)", pasZone > pas0 && pasZone <= pas0 + 3, `${pas0} → ${pasZone}`);

// --- Raccord au niveau neuf ---------------------------------------------------------------------------------------------
await form.locator("[data-planche-arase-champ='raccord']").fill("3,00");
await form.locator("[data-planche-arase-champ='raccord']").press("Enter");
await page.waitForFunction(() => document.querySelector("[data-planche-arase-reprise]")?.getAttribute("data-planche-arase-reprise") !== "non-evaluee");
check("reprise calculée 0,03 à 0,12 m, en un pas", (await form.locator("[data-planche-arase-reprise]").getAttribute("data-planche-arase-reprise")) === "0.03|0.12" && (await pas()) === pasZone + 1);
check("reprise affichée « 0,03 à 0,12 m »", ((await form.locator("[data-planche-arase-reprise]").textContent()) ?? "").includes("0,03 à 0,12 m"));
await page.screenshot({ path: `${OUT}/1-altitude-variable.png` });
await hote.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].arase?.raccord === undefined, niveau.id);
check("Annuler : raccord retiré, zone gardée", (await modele()).annotations.niveaux[niveau.id].arase.zones.length === 1);
await form.locator("[data-planche-arase-champ='raccord']").waitFor();
await page.waitForFunction(() => document.querySelector("[data-planche-arase-champ='raccord']")?.value === "");
const pasAnnule = await pas();
await form.locator("[data-planche-arase-champ='raccord']").focus();
await form.locator("[data-planche-arase-champ='nom']").focus();
check("après Annuler, le champ raccord est vide ; le quitter ne réécrit rien", (await pas()) === pasAnnule && (await modele()).annotations.niveaux[niveau.id].arase.raccord === undefined);
// Précision gardée : un raccord au millimètre se relit tel quel à la réouverture.
await form.locator("[data-planche-arase-champ='raccord']").fill("3,005");
await form.locator("[data-planche-arase-champ='raccord']").press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].arase?.raccord === 3.005, niveau.id);
await deuxTemps("a");
await form.waitFor({ state: "detached" });
await ligne.click();
await deuxTemps("a");
await form.waitFor();
const pasPrecis = await pas();
check("raccord 3,005 relu tel quel à la réouverture", (await form.locator("[data-planche-arase-champ='raccord']").inputValue()) === "3,005");
await form.locator("[data-planche-arase-champ='raccord']").focus();
await form.locator("[data-planche-arase-champ='nom']").focus();
check("le quitter sans changement ne réécrit rien", (await pas()) === pasPrecis && (await modele()).annotations.niveaux[niveau.id].arase.raccord === 3.005);

// --- Refus ------------------------------------------------------------------------------------------------------------
if ((await form.count()) === 0) await deuxTemps("a");
await form.waitFor();
const pasR = await pas();
await form.locator("[data-planche-arase-champ='points']").fill("0 ; 0\n");
await form.locator("[data-planche-arase-champ='nom']").focus();
await form.locator("[data-planche-arase-erreur='points']").waitFor();
check("ligne illisible : refus « points », rien d'écrit", (await pas()) === pasR && (await modele()).annotations.niveaux[niveau.id].arase.zones[0].points.length === 3);
await form.locator("[data-planche-arase-zone]").selectOption("");
await form.locator("[data-planche-arase-champ='nom']").fill("façade NORD");
await form.locator("[data-planche-arase-champ='source']").focus();
await form.locator("[data-planche-arase-erreur='nom-pris']").waitFor();
check("nom déjà pris (casse ignorée) : refus, rien d'écrit", (await pas()) === pasR && (await modele()).annotations.niveaux[niveau.id].arase.zones.length === 1);

// --- Retirer une zone -------------------------------------------------------------------------------------------------
const retirer = form.locator("[data-planche-arase-retirer]");
check("nouvelle zone : rien à retirer", (await retirer.count()) === 0);
await form.locator("[data-planche-arase-champ='nom']").fill("Refend");
await form.locator("[data-planche-arase-champ='source']").focus();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].arase.zones.length === 2, niveau.id);
const zones = () => page.evaluate((id) => (window.fadiPlanche.modele().annotations.niveaux[id].arase?.zones ?? []).map((z) => z.nom).join("|"), niveau.id);
const pasS = await pas();
check("« Retirer la zone » : icône et nom de la zone", (await retirer.locator("svg").count()) === 1 && ((await retirer.getAttribute("title")) ?? "").includes("Refend"));
await page.screenshot({ path: `${OUT}/2-retirer-une-zone.png` });
await retirer.click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].arase.zones.length === 1, niveau.id);
check("zone retirée en un pas, l'autre zone et le raccord gardés", (await zones()) === "Façade nord" && (await pas()) === pasS + 1 && (await modele()).annotations.niveaux[niveau.id].arase.raccord === 3.005);
check("la zone restante est montrée, le focus va à la liste", (await form.locator("[data-planche-arase-champ='nom']").inputValue()) === "Façade nord" && (await form.locator("[data-planche-arase-zone]").evaluate((e) => e === document.activeElement)));
check("le retrait est dit", ((await page.locator("[data-planche-etat]").innerText()) ?? "").includes("Zone « Refend » retirée"));
await retirer.click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].arase.zones.length === 0, niveau.id);
check("dernière zone retirée : nouvelle zone vide, plus de bouton", (await form.locator("[data-planche-arase-zone]").inputValue()) === "" && (await form.locator("[data-planche-arase-champ='nom']").inputValue()) === "" && (await retirer.count()) === 0);
await hote.focus();
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+z");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].arase.zones.length === 2, niveau.id);
check("Annuler remet les deux zones", (await zones()) === "Façade nord|Refend");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette de l'altitude variable : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette de l'altitude variable : tous les contrôles passent.");
