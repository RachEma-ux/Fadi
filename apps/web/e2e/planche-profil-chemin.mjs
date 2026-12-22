/**
 * Recette « Profil le long d'un chemin » de la Planche (famille F07, lot 7, point 110 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot7a-pose.png` et `f07-lot7b-rouvert.png`) :
 * - un composant « Poteau » (carré de 0,10 × 0,10 au sol) loin du tracé ; la section courante des profilés saisie
 *   (rectangle 45 × 95 mm) avec l'outil Profilé ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+U choisit l'outil Profil le long d'un chemin ; la famille Bâtiment le liste ;
 * - barre d'options : nom et raccourci, Chemin, Section (la section courante, lue), pose, hauteur vide et signalée ; un
 *   clic sans hauteur ne pose rien ;
 * - deux profils (« + un profil » à 0,30, puis 0,90), élément Poteau ajusté au pas maximal de 2,00 ; tracé en trois
 *   segments (6,20 ; 3,40 ; 2,80), double-clic : un pas, deux sections, 9 poteaux, rattaché au niveau ;
 * - double-clic sur le profil : son panneau s'ouvre (pas d'entrée dans le groupe) ; hauteur de la 2e section changée :
 *   régénéré en un pas, même identifiant ; Retirer le profil ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-profil-chemin node apps/web/e2e/planche-profil-chemin.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-profil-chemin";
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
await inscrireDansLaPage(page, `profil-chemin-${Date.now()}@example.com`, `Ab1-${randomBytes(12).toString("hex")}`, BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const profils = async () => Object.values((await modele()).annotations?.profilsChemin ?? {});
const vue = page.locator("[data-planche-vue]");
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
};
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (p) => {
  const e = await viser(p);
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(80);
};

// --- Composant « Poteau » (carré 0,10 × 0,10 au sol), loin du tracé -----------------------------------------------------------
await vue.focus();
await page.keyboard.press("l");
await viser({ x: 12.05, y: -3, z: 0 });
for (const p of ["[12;-3;0]", "[12,1;-3;0]", "[12,1;-2,9;0]", "[12;-2,9;0]", "[12;-3;0]"]) await saisir(p);
await page.keyboard.press("Escape");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.evaluate(() => {
  const r = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(r.faces), ...Object.keys(r.aretes)]);
});
await vue.focus();
await page.keyboard.press("g");
await page.locator("[data-planche-composant-nom]").fill("Poteau");
await page.locator("[data-planche-composant-creer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
const definitionPoteau = Object.values((await modele()).definitions).find((d) => d.genre === "composant" && d.nom === "Poteau")?.id;
check("composant Poteau créé", !!definitionPoteau, String(definitionPoteau));

// --- Section courante des profilés : rectangle 45 × 95 mm, saisi avec l'outil Profilé ------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-profiles]").waitFor();
await page.locator("[data-planche-profiles-mode]").selectOption("saisie");
await page.locator('[data-planche-profiles-champ="largeur"]').fill("45");
await page.locator('[data-planche-profiles-champ="hauteur"]').fill("95");
await page.waitForFunction(() => document.querySelector("[data-planche-profiles-section]")?.getAttribute("data-planche-profiles-section") === "ok");
const designation = ((await page.locator("[data-planche-profiles-section]").textContent()) ?? "").trim();

// --- Outil par le menu par familles --------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entree = page.locator("[data-planche-deux-temps-commande='outil:profil-chemin']");
await entree.waitFor();
check("famille Bâtiment : l'outil Profil le long d'un chemin est listé", ((await entree.textContent()) ?? "").includes("Profil le long d'un chemin"), (await entree.textContent()) ?? "");
await page.keyboard.press("Shift+U");
const barre = page.locator("[data-planche-profil-chemin-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Maj+U choisit l'outil", (await page.evaluate(() => window.fadiPlanche.outil())) === "profil-chemin");
const texteBarre = (await barre.textContent()) ?? "";
const sectionLue = (await barre.locator("[data-planche-profil-chemin-section]").getAttribute("data-planche-profil-chemin-section")) ?? "";
check(
  "barre : nom (raccourci en infobulle), Chemin (Tracé), section courante lue, pose Bas centre, hauteur vide et signalée",
  texteBarre.includes("Profil le long d'un chemin") &&
    !texteBarre.includes("Ctrl") &&
    (await barre.locator(".planche-mur-nom").getAttribute("title")) === "Ctrl+Maj+Espace, Maj+B, Maj+U" &&
    (await barre.locator("[data-planche-profil-chemin-suivre]").inputValue()) === "trace" &&
    sectionLue !== "" &&
    designation.includes(sectionLue) &&
    (await barre.locator("[data-planche-profil-chemin-pose]").inputValue()) === "bas" &&
    (await barre.locator("[data-planche-profil-chemin-hauteur]").getAttribute("aria-invalid")) === "true" &&
    (await barre.locator("[data-planche-profil-chemin-ajouter]").isDisabled()),
  `${texteBarre} | ${designation}`,
);
const pasSans = await pas();
await cliquer({ x: 0, y: 0, z: 0 });
check("sans hauteur : rien n'est posé, la consigne le dit", (await pas()) === pasSans && ((await page.locator("body").textContent()) ?? "").includes("au moins une section valable"));
await vue.focus();
await page.keyboard.press("Escape");

// --- Deux profils (0,30 puis 0,90), élément Poteau ajusté au pas maximal de 2,00 ---------------------------------------------------
await barre.locator("[data-planche-profil-chemin-hauteur]").fill("0,30");
await barre.locator("[data-planche-profil-chemin-ajouter]").click();
await barre.locator("[data-planche-profil-chemin-hauteur]").fill("0,90");
await barre.locator("[data-planche-profil-chemin-element]").selectOption(definitionPoteau);
await barre.locator("[data-planche-profil-chemin-repartition]").selectOption("ajuste");
await barre.locator("[data-planche-profil-chemin-valeur]").fill("2,00");
check("« + un profil » garde la première section à 0,30", (await barre.locator("[data-planche-profil-chemin-ajoutes]").getAttribute("data-planche-profil-chemin-ajoutes")) === "1");
await page.screenshot({ path: `${OUT}/1-barre.png` });

// --- Tracé en trois segments, double-clic ----------------------------------------------------------------------------------------------
const POINTS = [{ x: 0, y: 0, z: 0 }, { x: 6.2, y: 0, z: 0 }, { x: 6.2, y: 3.4, z: 0 }, { x: 9, y: 3.4, z: 0 }];
const pas0 = await pas();
for (const p of POINTS.slice(0, 3)) await cliquer(p);
const fin = await viser(POINTS[3]);
await page.mouse.click(fin.x, fin.y);
await page.mouse.dblclick(fin.x, fin.y);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.profilsChemin ?? {}).length === 1);
const [p1] = await profils();
const m1 = await modele();
const pts = p1.chemin.points;
const proche = pts.length === 4 && pts.every((q, i) => Math.hypot(q.x - POINTS[i].x, q.y - POINTS[i].y) < 0.05);
check("tracé : posé en un pas, quatre points, deux sections (0,30 et 0,90)", (await pas()) === pas0 + 1 && proche && p1.sections.length === 2 && p1.sections[0].hauteur === 0.3 && p1.sections[1].hauteur === 0.9, JSON.stringify(pts.map((q) => [q.x, q.y])));
const groupe = m1.definitions[m1.racine.occurrences[p1.occurrence].definition];
const poteaux = Object.values(groupe.contenu.occurrences).filter((o) => o.definition === definitionPoteau).length;
check("élément répété : 9 poteaux ajustés (4 + 2 + 2, plus le premier)", poteaux === 9 && p1.element?.repartition === "ajuste" && p1.element?.valeur === 2, String(poteaux));
check("profil sélectionné après la pose", JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())) === JSON.stringify([p1.occurrence]));
await page.screenshot({ path: `${OUT}/2-pose.png` });

// --- Double-clic sur le profil : son panneau ------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
// Dessus de la lisse haute (0,90 + 0,095), entre deux poteaux.
const lisse = await viser({ x: 2.3, y: 0, z: 0.995 });
await page.mouse.dblclick(lisse.x, lisse.y);
const panneau = page.locator(`[data-planche-profil-chemin-id='${p1.id}']`);
await panneau.waitFor();
const textePanneau = (await panneau.textContent()) ?? "";
check(
  "double-clic : panneau Profil P1 (pas d'entrée dans le groupe), chemin lu, deux sections, 9 posés, état suit",
  (await page.evaluate(() => window.fadiPlanche.dans())) == null &&
    textePanneau.includes("Profil P1") &&
    textePanneau.includes("Tracé · 4 points") &&
    (await panneau.locator("[data-planche-profil-chemin-ligne]").count()) === 2 &&
    textePanneau.includes("9 posés") &&
    (await panneau.getAttribute("data-planche-profil-chemin-etat")) === "intact",
  textePanneau,
);
const tete = await page.locator("[data-planche-panneau='profil-chemin']").evaluate((p) => {
  const boite = (e) => e.getBoundingClientRect();
  const t = p.querySelector(":scope > .canevas-panneau-tete"), croix = t.querySelector(".canevas-fermer");
  return { marge: parseFloat(getComputedStyle(t).paddingLeft), titre: boite(t.querySelector("h3")).left - boite(t).left, icone: boite(t).right - boite(croix.querySelector("svg")).right, cible: Math.min(boite(croix).width, boite(croix).height) };
});
check("en-tête commun : titre et croix sur la marge du contenu, cible de 44 px", Math.abs(tete.titre - tete.marge) <= 1 && Math.abs(tete.icone - tete.marge) <= 1 && tete.cible >= 44, JSON.stringify(tete));
await page.screenshot({ path: `${OUT}/3-rouvert.png` });

const pas2 = await pas();
const champ = panneau.locator("[data-planche-profil-chemin-champ='hauteur:1']");
await champ.fill("1,00");
await champ.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.profilsChemin[id].sections[1].hauteur === 1, p1.id);
const [p1b] = await profils();
check("hauteur de la 2e section changée : régénéré en un pas, même identifiant", (await pas()) === pas2 + 1 && p1b.id === p1.id && p1b.sections[0].hauteur === 0.3);

// --- Après rechargement : aucune section courante, le chemin et l'élément répété se modifient encore ------------------------------------
// L'envoi au serveur doit être terminé aussi : recharger pendant l'envoi ouvre le choix entre deux versions.
await page.waitForTimeout(400);
await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" });
await page.reload();
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction((id) => window.fadiPlanche?.modele().annotations?.profilsChemin?.[id]?.sections[1].hauteur === 1, p1.id);
const rouvrir = async (p) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  const e = await viser(p);
  await page.mouse.dblclick(e.x, e.y);
  await panneau.waitFor();
};
await rouvrir({ x: 2.3, y: 0, z: 1.095 });
const pasChemin = await pas();
await panneau.locator("[data-planche-profil-chemin-action='chemin']").click();
await page.waitForFunction(() => window.fadiPlanche.outil() === "profil-chemin");
for (const p of [{ x: 0, y: -1, z: 0 }, { x: 5, y: -1, z: 0 }]) await cliquer(p);
await page.keyboard.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.profilsChemin[id].chemin.points.length === 2, p1.id);
const [p1c] = await profils();
check("rechargé, « Modifier le chemin » : un pas, sections et élément du profil gardés", (await pas()) === pasChemin + 1 && p1c.sections.length === 2 && p1c.element?.valeur === 2);

await rouvrir({ x: 2.3, y: -1, z: 1.095 });
const choixElement = panneau.locator("[data-planche-profil-chemin-element-panneau]");
const valeurElement = panneau.locator("[data-planche-profil-chemin-champ='valeur']");
const element = async () => (await profils())[0].element;
await choixElement.selectOption("");
await page.waitForFunction((id) => !window.fadiPlanche.modele().annotations.profilsChemin[id].element, p1.id);
const pasElement = await pas();
await choixElement.selectOption(definitionPoteau);
await panneau.locator("[data-planche-profil-chemin-attente]").waitFor();
check("composant choisi sans valeur : champ vide affiché, rien n'est posé", (await valeurElement.inputValue()) === "" && (await pas()) === pasElement && !(await element()));
await valeurElement.fill("1,25");
await valeurElement.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.profilsChemin[id].element?.valeur === 1.25, p1.id);
await panneau.locator("[data-planche-profil-chemin-repartition-panneau]").selectOption("nombre");
await panneau.locator("[data-planche-profil-chemin-attente]").waitFor();
check("pas vers nombre : le pas n'est pas repris comme un nombre", (await valeurElement.inputValue()) === "" && (await element()).repartition === "ajuste");
await valeurElement.fill("3");
await valeurElement.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.profilsChemin[id].element?.repartition === "nombre", p1.id);
check("nombre tapé : 3 par segment, un pas par valeur", (await element()).valeur === 3 && (await pas()) === pasElement + 2);

const pas3 = await pas();
await panneau.locator("[data-planche-profil-chemin-action='retirer']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.profilsChemin ?? {}).length === 0);
check("Retirer le profil : un pas, groupe et annotation retirés", (await pas()) === pas3 + 1 && !(await modele()).racine.occurrences[p1b.occurrence]);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette profil le long d'un chemin : tout est vert.");
