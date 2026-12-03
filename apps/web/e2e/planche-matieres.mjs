/**
 * Recette « Panneau Matériaux » de la Planche (famille F12, lot 1 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot1a-*.png` à `f12-lot1c-*.png`, point 31 validé par Roch le 29.11.2026) :
 * - Ctrl+Maj+Espace, Maj+M : la porte montre M, E, S ; M ouvre le panneau ;
 * - trois matières créées, une face peinte ; compteur d'emploi, recherche sans accents, tri par nom ;
 * - Modifier (nom, opacité) en un pas ; S sélectionne les faces de la matière choisie ;
 * - E ouvre « Remplacer » sur la matière choisie : bilan, aperçu (faces sélectionnées), remplacement en un pas, la matière
 *   remplacée reste listée ; Supprimer avec report en un pas, Annuler la rétablit ;
 * - choix au clavier (flèches, Entrée) ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-matieres node apps/web/e2e/planche-matieres.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-matieres";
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
await inscrireDansLaPage(page, `matieres-${Date.now()}@example.com`, "planche-matieres-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const P = (f) => page.evaluate(f);
const modele = () => P(() => window.fadiPlanche.modele());
const pas = () => P(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const boite = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => { const b = await boite(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(60); };
const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(80); };
const rect = async (coin, dims) => { await vue.focus(); await page.keyboard.press("r"); await cliquer(coin); await saisir(dims); };
const panneau = page.locator("[data-planche-panneau='materiaux']");
const fermerPanneau = async () => { if (await panneau.count()) await panneau.locator(".canevas-fermer").evaluate((b) => b.click()); await page.waitForTimeout(60); };
const porte = async (touche, garderSelection = false) => {
  await vue.focus();
  if (!garderSelection) await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
  if (touche) await page.keyboard.press(touche);
  await page.waitForTimeout(100);
};
const matieres = async () => (await modele()).annotations?.materiaux ?? {};
const idDe = async (nom) => Object.values(await matieres()).find((m) => m.nom === nom)?.id;
const faces = async () => Object.values((await modele()).racine.faces);
const creer = async (nom) => {
  await panneau.locator("[data-planche-materiau-nom]").fill(nom);
  await panneau.locator("[data-planche-materiau-creer]").click();
  await page.waitForTimeout(60);
};
const action = async (id, quoi) => {
  await panneau.locator(`[data-planche-materiau-menu='${id}']`).click();
  await panneau.locator(`[data-planche-materiau-action='${quoi}']`).click();
  await page.waitForTimeout(60);
};

// --- Deux faces au sol ---------------------------------------------------------------------------------------------------
await rect({ x: 0, y: 0, z: 0 }, "4;3");
await rect({ x: 5, y: 0, z: 0 }, "2;3");
check("deux faces dessinées", (await faces()).length === 2);

// --- Porte Maj+M et panneau ---------------------------------------------------------------------------------------------
await porte(null);
const lettres = await page.locator("[data-planche-deux-temps-commande]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-commande") + ":" + x.querySelector("kbd")?.textContent));
check("la porte Maj+M montre Matériaux (M), Remplacer (E), Sélectionner (S)", ["materiaux:M", "remplacer-materiau:E", "selectionner-materiau:S"].every((x) => lettres.includes(x)), lettres.join(", "));
await page.keyboard.press("m");
await panneau.waitFor();
check("M ouvre le panneau Matériaux", (await P(() => window.fadiPlanche.panneau())) === "materiaux");

await creer("Brique");
const brique = await idDe("Brique");
await creer("Enduit");
await creer("Zinc");
const enduit = await idDe("Enduit");
const zinc = await idDe("Zinc");
check("trois matières créées", !!brique && !!enduit && !!zinc);
// Peindre la première face en Brique.
await panneau.locator(`[data-planche-materiau='${brique}']`).click();
check("clic sur une ligne : matière choisie et Pot de peinture", (await P(() => window.fadiPlanche.materiau())) === brique && (await P(() => window.fadiPlanche.outil())) === "peinture");
await fermerPanneau();
await cliquer({ x: 2, y: 1.5, z: 0 });
const faceA = (await faces()).find((f) => f.materiauRecto === brique)?.id;
check("une face peinte en Brique", !!faceA);

await porte("m");
check("emploi : « 1 face » pour Brique, « 0 face » pour Zinc", (await panneau.locator(`[data-planche-materiau-emploi='${brique}']`).textContent()) === "1 face" && (await panneau.locator(`[data-planche-materiau-emploi='${zinc}']`).textContent()) === "0 face");
const ordre = async () => panneau.locator("li[role=option]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-materiau")));
check("tri par emploi par défaut : Brique en tête, matière par défaut en dernier", (await ordre())[0] === brique && (await ordre()).at(-1) === "");
await panneau.locator("[data-planche-matieres-tri]").selectOption("nom");
check("tri par nom : Brique, Enduit, Zinc", JSON.stringify((await ordre()).slice(0, 3)) === JSON.stringify([brique, enduit, zinc]));
await panneau.locator("[data-planche-matieres-recherche]").fill("ENDÛ");
check("recherche sans accents ni casse : Enduit seule", JSON.stringify(await ordre()) === JSON.stringify([enduit]));
await panneau.locator("[data-planche-matieres-recherche]").fill("");
await page.screenshot({ path: `${OUT}/f12-1a-panneau.png` });

// --- Modifier ------------------------------------------------------------------------------------------------------------
let p0 = await pas();
await action(brique, "modifier");
await panneau.locator("[data-planche-matieres-modifier-nom]").fill("Enduit");
await panneau.locator("[data-planche-matieres-enregistrer]").click();
check("Modifier : un nom déjà pris est refusé avec son motif", (await panneau.locator("[data-planche-matieres-modifier] [role=alert]").textContent())?.includes("déjà") && (await pas()) === p0);
await panneau.locator("[data-planche-matieres-modifier-nom]").fill("Brique rouge");
await panneau.locator("[data-planche-matieres-modifier-opacite]").fill("50");
await page.screenshot({ path: `${OUT}/f12-1b-modifier.png` });
await panneau.locator("[data-planche-matieres-enregistrer]").click();
await page.waitForTimeout(60);
let m = (await matieres())[brique];
check("Modifier : nom et opacité changés en un pas", m?.nom === "Brique rouge" && m?.opacite === 0.5 && (await pas()) === p0 + 1, JSON.stringify(m));

// --- Sélectionner (S) ----------------------------------------------------------------------------------------------------
await porte("s");
const sel = await P(() => window.fadiPlanche.selection());
check("S sélectionne les faces de la matière choisie", sel.length === 1 && sel[0] === faceA, JSON.stringify(sel));

// --- Remplacer (E) -------------------------------------------------------------------------------------------------------
await porte("e", true);
const encart = panneau.locator(`[data-planche-matieres-remplacer='${brique}']`);
await encart.waitFor();
const bilan = await encart.locator("[data-planche-matieres-bilan] td").allTextContents();
check("E ouvre « Remplacer » sur la matière choisie, bilan 1 recto, 0 verso, 0 objet", JSON.stringify(bilan) === JSON.stringify(["1", "0", "0"]), JSON.stringify(bilan));
const apercu = await P(() => window.fadiPlanche.selection());
check("aperçu : la face concernée est montrée sélectionnée", apercu.length === 1 && apercu[0] === faceA);
await encart.locator("[data-planche-matieres-portee]").selectOption("selection");
check("la portée sélection conserve le bilan et la face détectée par S", (await encart.locator("[data-planche-matieres-bilan] td").first().textContent()) === "1" && (await P(() => window.fadiPlanche.selection()))[0] === faceA);
await encart.locator("[data-planche-matieres-vers]").selectOption(enduit);
await page.screenshot({ path: `${OUT}/f12-1c-remplacer.png` });
p0 = await pas();
await encart.locator("[data-planche-matieres-confirmer-remplacement]").click();
await page.waitForTimeout(80);
check("Remplacer : la face passe en Enduit en un pas, Brique rouge reste listée", (await faces()).find((f) => f.id === faceA)?.materiauRecto === enduit && (await pas()) === p0 + 1 && !!(await matieres())[brique]);

// --- Supprimer avec report, puis Annuler ----------------------------------------------------------------------------------
await action(enduit, "supprimer");
await panneau.locator("[data-planche-matieres-report]").selectOption(zinc);
p0 = await pas();
await panneau.locator("[data-planche-matieres-confirmer-suppression]").click();
await page.waitForTimeout(80);
check("Supprimer : Enduit retirée, sa face reportée sur Zinc, en un pas", !(await matieres())[enduit] && (await faces()).find((f) => f.id === faceA)?.materiauRecto === zinc && (await pas()) === p0 + 1);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(120);
check("Annuler rétablit Enduit et sa face", !!(await matieres())[enduit] && (await faces()).find((f) => f.id === faceA)?.materiauRecto === enduit);

// --- Clavier ---------------------------------------------------------------------------------------------------------------
if (!(await panneau.count())) await porte("m");
await panneau.locator("li[role=option]").first().focus();
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
await page.waitForTimeout(60);
const choisie = await P(() => window.fadiPlanche.materiau());
check("flèche bas puis Entrée : la deuxième ligne est choisie", choisie === (await ordre())[1], String(choisie));

// --- Téléphone -------------------------------------------------------------------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
if (!(await panneau.count())) await porte("m");
await page.screenshot({ path: `${OUT}/f12-1d-telephone.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette matières : tout est vert.");
process.exit(echecs ? 1 : 0);
