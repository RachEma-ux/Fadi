/**
 * Recette « Contrôle de la maquette bâtiment » de la Planche (cas 4 du catalogue des extensions, suite du lot C1,
 * point 1 : D4-F5-039 ; maquettes `cas-4/maquettes/c1-suite-1a-controle-batiment.png` et `c1-suite-1b-parcours.png`) :
 * - Planche vide : Contrôle et nettoyage (Maj+F8) sans section « Maquette bâtiment » ;
 * - deux niveaux, une dalle posée hors niveau, deux murs (le second s'arrête à 1 m du premier), un escalier RDC → R+1 ;
 * - section affichée : six rubriques comptées (dont « Cotes à réparer »), dalle sans niveau ; tolérance des murs 0,10 puis 1,50 m (point relevé) ;
 * - R+1 relevé de 0,30 m : l'escalier n'arrive plus au niveau fini (escalier hors niveau) ;
 * - marques numérotées sur le dessin (rouge : maquette, orange : niveau) ; Sélectionner par rubrique ; parcours un à
 *   un (Suivant, Précédent), « Corriger » grisé ; rien n'est modifié par le relevé ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-controle-batiment node apps/web/e2e/planche-controle-batiment.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-controle-batiment";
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
await inscrireDansLaPage(page, `controle-batiment-${Date.now()}@example.com`, "planche-controle-batiment-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const niveauxPanneau = page.locator("[data-planche-niveaux]");
const controle = page.locator("[data-planche-controle]");
const section = controle.locator("[data-planche-controle-batiment]");
const compte = async (r) => Number(await section.locator(`[data-planche-controle-batiment-compte='${r}']`).textContent());
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
const commande = async (lettre, id) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(lettre);
};
const ouvrirControle = async () => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+F8");
  await controle.waitFor();
};
const fermerPanneau = async () => {
  await page.locator(".planche-panneau .canevas-fermer").first().evaluate((b) => b.click());
  await page.waitForFunction(() => !document.querySelector("[data-planche-controle]"));
};

// --- Extension « Contrôle et nettoyage » ---------------------------------------------------------------------------------
const racine = page.locator("[data-sandbox-planche]");
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// --- Planche vide : aucune section bâtiment ------------------------------------------------------------------------------
await ouvrirControle();
check("Planche vide : Maj+F8 ouvre le contrôle, sans section « Maquette bâtiment »", (await section.count()) === 0);
await fermerPanneau();

// --- Deux niveaux, sol fini 0,08 -------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await niveauxPanneau.waitFor();
await niveauxPanneau.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await niveauxPanneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await niveauxPanneau.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await niveauxPanneau.locator("[data-planche-commande='ajouter-niveau']").click();
await niveauxPanneau.locator("[data-planche-niveau]").first().waitFor();
await niveauxPanneau.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
const niveaux = Object.values((await modele()).annotations?.niveaux ?? {});
const rdc = niveaux.find((n) => n.nom === "RDC");
const r1 = niveaux.find((n) => n.nom === "R+1");
for (const n of [rdc, r1]) {
  const champ = niveauxPanneau.locator(`[data-planche-niveau-sol-fini='${n.id}']`);
  await champ.fill("0,08");
  await champ.press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].solFini === 0.08, n.id);
}
check("deux niveaux RDC et R+1, sol fini 0,08", !!rdc && !!r1);

// --- Dalle posée sans niveau de travail : rattachée à aucun niveau ----------------------------------------------------------
await commande("f", "dalle");
await page.locator("[data-planche-dalle-barre]").waitFor();
for (const p of [{ x: 7, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 3 }, { x: 7, y: 3 }]) await cliquer({ ...p, z: 0 });
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);

// --- Niveau de travail RDC : deux murs, un escalier --------------------------------------------------------------------------
await niveauxPanneau.locator(`[data-planche-niveau='${rdc.id}']`).click();
await niveauxPanneau.locator("[data-planche-commande='travailler-niveau']").click();
const tracerMur = async (depart, orienter) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  if ((await page.evaluate(() => window.fadiPlanche.outil())) !== "mur") await page.keyboard.press("Control+Shift+M");
  await page.locator("[data-planche-mur-barre]").waitFor();
  const e = await pointVisiblePlanche(page, depart);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await orienter(e);
  await page.keyboard.type(depart.longueur);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
};
const nbMurs = (n) => page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n, n);
await tracerMur({ x: 0, y: 0, z: 0.08, longueur: "4" }, async (p) => {
  await page.mouse.move(p.x + 120, p.y, { steps: 6 });
  await page.keyboard.press("ArrowRight");
});
await nbMurs(1);
await page.keyboard.press("ArrowRight");
const [mur1] = Object.values((await modele()).annotations.murs);
const z = mur1.axe[0].z;
// Second mur : part à 1 m sous le premier, vers le bas (sans raccord).
await tracerMur({ x: mur1.axe[0].x + 2, y: mur1.axe[0].y - 1, z, longueur: "2" }, async (p) => {
  await page.mouse.move(p.x, p.y + 120, { steps: 6 });
  await page.keyboard.press("ArrowLeft");
});
await nbMurs(2);
await page.keyboard.press("ArrowLeft");
await vue.focus();
await page.keyboard.press("Escape");
await commande("i", "escalier");
await page.locator("[data-planche-escalier-barre]").waitFor();
await cliquer({ x: 12, y: 1, z: 0.08 });
await cliquer({ x: 16, y: 1, z: 0.08 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 1);
await vue.focus();
await page.keyboard.press("Escape");

// --- Section « Maquette bâtiment » -------------------------------------------------------------------------------------------
await ouvrirControle();
await section.waitFor();
const rubriques = await section.locator("[data-planche-controle-batiment-rubrique]").evaluateAll((l) => l.map((e) => e.getAttribute("data-planche-controle-batiment-rubrique")));
// Sixième rubrique « Cotes à réparer » : ajoutée par scinder et joindre des murs (cas 4, suite C1, point 3, 17c).
check("section affichée : six rubriques dans l'ordre de la maquette", rubriques.join(",") === "mursNonRaccordes,baiesSansHote,dallesSansNiveau,objetsHorsNiveau,escaliersHorsNiveau,cotesAReparer", rubriques.join(","));
check("dalle posée hors niveau : 1 dalle sans niveau ; murs, escalier, objets : 0", (await compte("dallesSansNiveau")) === 1 && (await compte("mursNonRaccordes")) === 0 && (await compte("escaliersHorsNiveau")) === 0 && (await compte("objetsHorsNiveau")) === 0 && (await compte("baiesSansHote")) === 0);
const seuil = section.locator("[data-planche-controle-batiment-seuil='raccord']");
check("tolérances 0,10 (murs) et 0,02 (escaliers) affichées dans leur rubrique", (await seuil.inputValue()) === "0,10" && (await section.locator("[data-planche-controle-batiment-seuil='escalier']").inputValue()) === "0,02");

// Tolérance 1,50 m : l'extrémité du second mur, à 1 m du premier, est relevée ; un pas d'historique.
const pas0 = await pas();
await seuil.fill("1,50");
await seuil.press("Enter");
await page.waitForFunction(() => document.querySelector("[data-planche-controle-batiment-compte='mursNonRaccordes']")?.textContent === "1");
check("tolérance des murs 1,50 : un mur non raccordé, réglage gardé avec la Planche en un pas", (await pas()) === pas0 + 1 && (await modele()).annotations.reglages.controle.raccord === 1.5);

// R+1 relevé de 0,30 m : l'escalier (rattaché au RDC) n'arrive plus au niveau fini.
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await niveauxPanneau.waitFor();
await niveauxPanneau.locator(`[data-planche-niveau='${r1.id}']`).click();
// Attendre que le niveau choisi soit R+1 et que sa saisie soit chargée (sinon la saisie tapée est remplacée par celle du
// niveau qui s'affiche, sous charge en CI).
await page.waitForFunction((id) => {
  const ligne = document.querySelector(`[data-planche-niveau='${id}']`);
  const champ = document.querySelector("[data-planche-niveaux] [data-planche-niveau-champ='altitude']");
  const a = window.fadiPlanche.modele().annotations.niveaux[id].altitude;
  return ligne?.getAttribute("aria-selected") === "true" && champ && Math.abs(Number(champ.value.replace(",", ".")) - a) < 1e-9;
}, r1.id);
const alt = niveauxPanneau.locator("[data-planche-niveau-champ='altitude']");
await alt.fill("3,15");
await alt.press("Enter");
await page.waitForFunction((id) => Math.abs(window.fadiPlanche.modele().annotations.niveaux[id].altitude - 3.15) < 1e-9, r1.id);
await ouvrirControle();
await section.waitFor();
await page.waitForFunction(() => document.querySelector("[data-planche-controle-batiment-compte='escaliersHorsNiveau']")?.textContent === "1");
check("R+1 relevé de 0,30 m : un escalier hors niveau", (await compte("escaliersHorsNiveau")) === 1);
const total = Number(await section.getAttribute("data-planche-controle-batiment"));
check("trois points du bâtiment, annoncés dans la barre", total === 3 && ((await section.locator("[data-planche-controle-batiment-position]").textContent()) ?? "").includes("3 points du bâtiment"));

// Marques numérotées sur le dessin.
await page.waitForFunction(() => document.querySelectorAll("[data-planche-marque-controle]").length === 3);
const marques = await page.locator("[data-planche-marque-controle]").evaluateAll((l) => l.map((e) => `${e.dataset.numero}:${e.dataset.plancheMarqueControle}`));
check("marques numérotées 1 à 3 : rouge pour le mur, orange pour la dalle et l'escalier", marques.join(",") === "1:maquette,2:niveau,3:niveau", marques.join(","));
await page.screenshot({ path: `${OUT}/1-controle-batiment.png` });

// Sélectionner une rubrique : les objets en cause sont sélectionnés, rien n'est modifié.
const avant = JSON.stringify(await modele());
const pas1 = await pas();
await section.locator("[data-planche-controle-batiment-selectionner='mursNonRaccordes']").click();
const murs = Object.values((await modele()).annotations.murs).map((w) => w.occurrence);
const sel = await page.evaluate(() => window.fadiPlanche.selection());
check("Sélectionner (murs non raccordés) : les deux murs sélectionnés", sel.length === 2 && murs.every((o) => sel.includes(o)), JSON.stringify(sel));
const rubriqueVide = section.locator("[data-planche-controle-batiment-selectionner='baiesSansHote']");
check("rubrique à 0 : Sélectionner grisé", await rubriqueVide.isDisabled());

// Parcours un à un.
await section.locator("[data-planche-controle-batiment-suivant]").click();
await section.locator("[data-planche-controle-batiment-point]").waitFor();
check("Suivant : point 1 / 3, mur non raccordé, écart 1,00 m décrit", ((await section.locator("[data-planche-controle-batiment-position]").textContent()) ?? "").startsWith("1 / 3") && ((await section.locator("[data-planche-controle-batiment-point]").textContent()) ?? "").includes("1,00 m"));
await section.locator("[data-planche-controle-batiment-suivant]").click();
await section.locator("[data-planche-controle-batiment-suivant]").click();
const point3 = (await section.locator("[data-planche-controle-batiment-point]").textContent()) ?? "";
const esc = Object.values((await modele()).annotations.escaliers)[0];
check("point 3 / 3 : escalier hors niveau, arrivée à 0,30 m, sélectionné", point3.includes("3 / 3") && point3.includes("0,30 m") && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())) === JSON.stringify([esc.occurrence]), point3);
check("« Corriger » grisé pour un point du bâtiment", await section.locator("[data-planche-commande='corriger-defaut']").isDisabled());
check("marque du point courant soulignée", (await page.locator(".planche-marque-controle-courant").getAttribute("data-numero")) === "3");
await page.screenshot({ path: `${OUT}/2-parcours.png` });
await section.locator("[data-planche-controle-batiment-precedent]").click();
check("Précédent : point 2 / 3, dalle sans niveau", ((await section.locator("[data-planche-controle-batiment-point]").getAttribute("data-planche-controle-batiment-point")) ?? "") === "dallesSansNiveau");
check("le relevé, la sélection et le parcours ne modifient rien (aucun pas)", (await pas()) === pas1 && JSON.stringify(await modele()) === avant);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "\nRecette Contrôle de la maquette bâtiment : tout est conforme." : `\nRecette Contrôle de la maquette bâtiment : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
