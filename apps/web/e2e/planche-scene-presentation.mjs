/**
 * Recette « Scène de présentation » de la Planche (cas 4 du catalogue des extensions, lot C2, volet P, étape 2 ; maquette
 * `C2-Presentation/maquettes/c2-p2-scene-presentation.png`, point 58 validé le 29.11.2026) :
 * - un sol de 6 × 4 m devenu local « Séjour » ; plan de vol calculé et accepté (Maj+M, F) : trois plans ;
 * - Ctrl+Maj+Espace, Maj+M, G ouvre le panneau et prépare la scène : 1 objet, 3 caméras, 1 étiquette, textures aucune,
 *   deux versions (triangles et taille) ; rien n'est écrit dans la Planche (aucun pas d'annulation) ;
 * - l'interrupteur « Compresser la géométrie » recalcule les tailles (le gain se mesure dans les tests unitaires) ;
 * - Télécharger (Maj+M, Maj+G) : un .glb (en-tête glTF 2), version complète non compressée (lisible par Blender),
 *   caméras du plan, étiquette du local avec sa surface, format `fadi-scene-presentation/1` ; relu par le chargeur
 *   glTF de Three.js ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-scene-presentation node apps/web/e2e/planche-scene-presentation.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { libererLumiere, retenirLumiere } from "./lib-lumiere.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-scene-presentation";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
await retenirLumiere(context);
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `scene-presentation-${Date.now()}@example.com`, "planche-scene-presentation-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const camera = () => page.evaluate(() => window.fadiPlanche.camera());
const vue = page.locator("[data-planche-vue]");
const canevas = page.locator("[data-planche-vue] canvas").first();

// --- Sol de 6 × 4 m, local « Séjour » --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const boite = await canevas.boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.55;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("6;4");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+D");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
const panneauLocaux = page.locator("[data-planche-locaux]");
await panneauLocaux.waitFor();
const local = Object.values((await modele()).annotations.locaux)[0];
await panneauLocaux.locator("[data-planche-local-champ='nom']").fill("Séjour");
await panneauLocaux.locator("[data-planche-local-champ='nom']").press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.locaux[id].nom === "Séjour", local.id);
check("sol de 6 × 4 m devenu local « Séjour »", true);

// --- Plan de vol accepté ---------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
await page.keyboard.press("f");
const panneauVol = page.locator("[data-planche-panneau='plan-de-vol']");
await panneauVol.waitFor();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
await panneauVol.locator("[data-planche-commande='accepter-plan-de-vol']").click();
await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
check("plan de vol accepté : trois plans", true);

// --- Maj+M, G : panneau et préparation -------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='scene-presentation']").waitFor();
const pas0 = await pas();
// Lumière des pièces (X-357) : le fil du calcul est retenu, pour voir la progression et annuler.
await page.keyboard.press("g");
const panneau = page.locator("[data-planche-panneau='scene-presentation']");
await panneau.waitFor();
await panneau.locator("[data-planche-lumiere-annuler]").click();
await page.locator("[data-planche-scene-presentation='prete']").waitFor();
await libererLumiere(page);
const lumiere = panneau.locator("[data-planche-lumiere]");
const issueLumiere = async () => ((await panneau.locator("[data-planche-lumiere-issue]").textContent()) ?? "").trim();
check("lumière des pièces annulée pendant le calcul : la scène est préparée sans elle, et c'est dit", (await issueLumiere()) === "Lumière des pièces annulée : la scène est préparée sans elle.", await issueLumiere());
check("lumière des pièces : case cochée d'office, jamais dite étude d'éclairage", (await lumiere.getAttribute("aria-checked")) === "true" && ((await lumiere.textContent()) ?? "").includes("pas une étude d'éclairage"));
check("sans emplacement saisi, la direction du soleil est dite indicative", await panneau.locator("[data-planche-lumiere-note='sans-lieu']").isVisible());
const valeur = async (k) => ((await panneau.locator(`[data-planche-scene-valeur='${k}']`).textContent()) ?? "").replace(/\s+/g, " ").trim();
const vMaquette = await valeur("maquette");
const vPlan = await valeur("plan");
const vEtiquettes = await valeur("etiquettes");
const vTextures = await valeur("textures");
check("contenu : maquette, plan de vol accepté, étiquettes, textures", vMaquette === "1 objet" && vPlan === "3 caméras" && vEtiquettes === "1" && vTextures === "aucune", [vMaquette, vPlan, vEtiquettes, vTextures].join(" | "));
const vComplete = await valeur("complete");
const vAllegee = await valeur("allegee");
check("deux versions : triangles et taille ; sous le budget, l'allégée est la complète", /^\d+ triangles · \d/.test(vComplete) && vComplete.split(" · ")[0] === vAllegee.split(" · ")[0], `${vComplete} / ${vAllegee}`);
check("en-tête : titre et raccourci du panneau", ((await panneau.textContent()) ?? "").includes("Scène de présentation"));
check("rien n'est écrit dans la Planche", (await pas()) === pas0, `${pas0} → ${await pas()}`);
const poidsComplete = async () => Number(await panneau.locator("[data-planche-scene-ligne='complete']").getAttribute("data-planche-scene-octets"));
const sansLumiere = await poidsComplete();
await lumiere.click();
await panneau.locator("[data-planche-lumiere='non']").waitFor();
await page.waitForFunction(() => document.querySelector("[data-planche-scene-presentation='prete']") && !document.querySelector("[data-planche-lumiere-issue]"));
check("décochée : rien n'est calculé, la scène reste la même", (await poidsComplete()) === sansLumiere);
await lumiere.click();
await panneau.locator("[data-planche-lumiere-issue]").waitFor({ timeout: 60000 });
check("recochée : calculée, la scène la porte", (await issueLumiere()) === "Lumière des pièces calculée." && (await poidsComplete()) > sansLumiere, `${await issueLumiere()} ${sansLumiere} → ${await poidsComplete()} octets`);
await page.screenshot({ path: `${OUT}/1-scene-presentation.png` });

// --- Interrupteur « Compresser la géométrie » ------------------------------------------------------------------------
const octets = async () => Number(await panneau.locator("[data-planche-scene-ligne='complete']").getAttribute("data-planche-scene-octets"));
const compressee = await octets();
await panneau.locator("[data-planche-scene-compresser]").click();
await page.locator("[data-planche-scene-compresser='non']").waitFor();
await page.waitForFunction((avant) => Number(document.querySelector("[data-planche-scene-ligne='complete']")?.getAttribute("data-planche-scene-octets")) !== avant, compressee);
const brute = await octets();
check("compresser la géométrie : tailles recalculées (géométrie compressée ou non)", compressee > 0 && brute > 0 && compressee !== brute, `${compressee} / ${brute} octets`);
await panneau.locator("[data-planche-scene-compresser]").click();
await page.locator("[data-planche-scene-compresser='oui']").waitFor();

// --- Télécharger (.glb) : Maj+M, Maj+G -------------------------------------------------------------------------------
await page.locator("[data-planche-scene-presentation='prete']").waitFor();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='scene-presentation']").waitFor();
const attente = page.waitForEvent("download");
await page.keyboard.press("Shift+G");
const telechargement = await attente;
const chemin = `${OUT}/${telechargement.suggestedFilename()}`;
await telechargement.saveAs(chemin);
const glb = readFileSync(chemin);
check("Télécharger : un fichier .glb (glTF 2)", telechargement.suggestedFilename().endsWith("-presentation.glb") && glb.toString("ascii", 0, 4) === "glTF" && glb.readUInt32LE(4) === 2, telechargement.suggestedFilename());
const longueurJson = glb.readUInt32LE(12);
const json = JSON.parse(glb.toString("utf8", 20, 20 + longueurJson));
const fadi = json.scenes?.[0]?.extras?.fadi;
check("version complète, non compressée (lisible par Blender)", fadi?.version === "complete" && !(json.extensionsUsed ?? []).includes("EXT_meshopt_compression"), JSON.stringify(json.extensionsUsed ?? []));
check("format et plans du plan de vol", fadi?.format === "fadi-scene-presentation/1" && (json.cameras ?? []).length === 3 && fadi.plans.length === 3, `${json.cameras?.length} caméras`);
const etiquette = json.nodes.map((n) => n.extras?.fadi?.etiquette).find(Boolean);
check("étiquette du local : nom et surface calculée", etiquette?.nom === "Séjour" && Math.abs(etiquette.surface - 24) < 1e-6, JSON.stringify(etiquette));
const relu = await new Promise((ok, ko) => new GLTFLoader().parse(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), "", ok, ko));
let maillages = 0;
relu.scene.traverse((o) => void (o.isMesh && maillages++));
check("relu par le chargeur glTF de Three.js", relu.cameras.length === 3 && maillages > 0, `${relu.cameras.length} caméras, ${maillages} maillage(s)`);
check("le message de la barre d'état dit le fichier", ((await page.textContent("body")) ?? "").includes("Scène téléchargée"));
await panneau.locator("[data-planche-commande='telecharger-scene']").scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/2-telechargee.png` });
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
