/**
 * Recette « Courbes libres » de la Planche (famille F03 Surfaces libres, lots 0 et 1 ; maquettes
 * `analyses/familles/F03-Surfaces-libres/maquettes/f03-lot*.png`, point 33 validé le 29 novembre 2026) :
 * - Ctrl+Maj+Espace, Maj+Q ouvre la famille Modification, qui liste Courbe de Bézier (B) et Courbe par points (T) ;
 * - Bézier : clics d'angle et un appui-glisser (point lisse), Entrée termine : une seule courbe libre de 48 segments, un pas ;
 * - Info entité : genre, points, segments modifiables (12, en un pas), longueur, plan, fermée, balise ;
 * - Par points : un clic sur le premier point ferme, la courbe plane reçoit sa face ; une courbe qui se croise est refusée ;
 * - Modifier la courbe (Maj+Q, K ; lot 2, point 81) : tirer un point en un pas, double-clic angle ↔ lisse ;
 * - au téléphone (écran étroit) : boutons « Point », « Fermer », « Terminer » et ceux de Modifier la courbe ; aucun sur
 *   grand écran ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-courbes-libres node apps/web/e2e/planche-courbes-libres.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-courbes-libres";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `courbes-${Date.now()}@example.com`, "planche-courbes-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const libres = async () => Object.values((await modele()).racine.courbes).filter((k) => k.genre === "libre");
const vue = page.locator("[data-planche-vue]");
const ecran = (p) => pointVisiblePlanche(page, { z: 0, ...p });
const cliquer = async (p) => {
  const e = await ecran(p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
/** Appui en `p`, glisser jusqu'à `q` (poignée), relâcher : un point lisse. */
const tirer = async (p, q) => {
  const a = await ecran(p);
  const b = await ecran(q);
  await page.mouse.move(a.x, a.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
};
const famille = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+Q");
  await page.locator("[data-planche-deux-temps-commande='outil:courbe-bezier']").waitFor();
};

// Recette de diagnostic F03.R, indépendante de la suite verte tant que la perte de face est reproduite.
if (process.env.FADI_RECETTE_F03_R === "1") {
  try {
    await famille();
    await page.keyboard.press("b");
    await page.waitForFunction(() => window.fadiPlanche.outil() === "courbe-bezier");
    for (const p of [{x:0,y:0},{x:4,y:0},{x:4,y:3},{x:0,y:3},{x:0,y:0}]) await cliquer(p);
    await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.courbes).some(
      (c) => c.controle?.type === "bezier" && c.controle.fermee));
    const entree = await modele();
    const faces = Object.keys(entree.racine.faces);
    check("F03.R : contour Bézier fermé et une face initiale", faces.length === 1);
    if (faces.length !== 1) throw new Error("Le témoin n'a pas produit la face initiale.");
    await page.evaluate((ids) => window.fadiPlanche.choisir(ids), faces);
    await famille();
    await page.keyboard.press("w");
    const panneau = page.locator("[data-planche-conge='2d']");
    await panneau.waitFor();
    await panneau.locator("[data-planche-conge-choix='genre-conge']").click();
    await panneau.locator("[data-planche-conge-saisie='rayon']").fill("0,02");
    const avant = await pas();
    await page.screenshot({ path: `${OUT}/f03r-avant.png` });
    await panneau.locator("[data-planche-conge-appliquer]").click();
    await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, avant);
    const resultat = (await modele()).racine;
    const arcs = Object.values(resultat.courbes).filter((c) => c.genre === "arc");
    check("F03.R : la validation conserve une face et arrondit au moins un angle",
      Object.keys(resultat.faces).length === 1 && arcs.length > 0,
      JSON.stringify({faces:Object.keys(resultat.faces).length, arcs:arcs.length}));
    await page.screenshot({ path: `${OUT}/f03r-apres.png` });
    check("F03.R : aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  } finally {
    await browser.close();
  }
  process.exit(echecs ? 1 : 0);
}

// --- Porte Modification (Maj+Q) ---------------------------------------------------------------------------------------------
await famille();
const bez = (await page.locator("[data-planche-deux-temps-commande='outil:courbe-bezier']").textContent()) ?? "";
const pts = (await page.locator("[data-planche-deux-temps-commande='outil:courbe-points']").textContent()) ?? "";
check("famille Modification (Maj+Q) : Courbe de Bézier (B) et Courbe par points (T)", bez.includes("Courbe de Bézier") && bez.includes("B") && pts.includes("Courbe par points") && pts.includes("T"), `${bez} | ${pts}`);
await page.screenshot({ path: `${OUT}/0-famille-modification.png` });
await page.keyboard.press("b");
await page.waitForFunction(() => window.fadiPlanche.outil() === "courbe-bezier");
check("Ctrl+Maj+Espace, Maj+Q, B choisit l'outil Courbe de Bézier", true);
check("grand écran : pas de boutons du tracé", (await page.locator("[data-planche-option='trace']").count()) === 0);

// --- Bézier : deux points d'angle, un point lisse, Entrée -------------------------------------------------------------------
const pas0 = await pas();
await cliquer({ x: 0, y: 0 });
await tirer({ x: 3, y: 2 }, { x: 4, y: 2.5 });
await cliquer({ x: 6, y: 0 });
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.courbes).some((k) => k.genre === "libre"));
let [k] = await libres();
const lisses = k.controle?.type === "bezier" ? k.controle.ancres.filter((a) => a.sortie).length : -1;
check("Entrée : une seule courbe libre de 48 segments, un point lisse, sans face, en un pas", (await pas()) === pas0 + 1 && k.aretes.length === 48 && k.controle?.ancres.length === 3 && lisses === 1 && Object.keys((await modele()).racine.faces).length === 0, JSON.stringify({ n: k.aretes.length, lisses }));
await page.screenshot({ path: `${OUT}/1-bezier.png` });

// --- Info entité ------------------------------------------------------------------------------------------------------------
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), k.aretes);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite'] [data-planche-info='courbe-libre']");
await info.waitFor();
const texteInfo = (await info.textContent()) ?? "";
check(
  "Info entité : Courbe de Bézier, 3 points (2 d'angle, 1 lisses), 48 segments (3 à 999), plan horizontal, ouverte",
  texteInfo.includes("Courbe de Bézier") && texteInfo.includes("3 (2 d'angle, 1 lisses)") && texteInfo.includes("(3 à 999)") && (await info.locator("[data-planche-info-courbe-segments]").inputValue()) === "48" && texteInfo.includes("horizontal, altitude 0,00 m") && (await info.locator("[data-planche-info-courbe-fermee]").getAttribute("data-planche-info-courbe-fermee")) === "false",
  texteInfo,
);
await info.screenshot({ path: `${OUT}/2-info-entite.png` });
const pas1 = await pas();
const seg = info.locator("[data-planche-info-courbe-segments]");
await seg.fill("12");
await seg.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.courbes).some((k) => k.genre === "libre" && k.aretes.length === 12));
check("segments changés à 12 en un pas, la courbe garde sa définition", (await pas()) === pas1 + 1 && (await libres()).length === 1 && (await libres())[0].controle?.type === "bezier");

// --- Modifier la courbe (F03 lot 2, point 81) : Maj+Q, K ; tirer un point, double-clic angle ↔ lisse ----------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
await page.locator("[data-planche-panneau='info-entite']").waitFor({ state: "detached" });
await famille();
const modK = (await page.locator("[data-planche-deux-temps-commande='outil:modifier-courbe']").textContent()) ?? "";
check("famille Modification : Modifier la courbe (K)", modK.includes("Modifier la courbe") && modK.includes("K"), modK);
await page.keyboard.press("k");
await page.waitForFunction(() => window.fadiPlanche.outil() === "modifier-courbe");
/** Sélectionne la courbe de Bézier : l'outil la prend d'emblée (décision 5). */
const choisirBez = async () => {
  const kb0 = (await libres()).find((x) => x.controle?.type === "bezier");
  await page.evaluate((ids) => window.fadiPlanche.choisir(ids), kb0.aretes);
};
await choisirBez();
const pasK = await pas();
await tirer({ x: 3, y: 2 }, { x: 3, y: 3 });
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasK);
let kb = (await libres()).find((x) => x.controle?.type === "bezier");
check("tirer un point : la courbe suit en un pas, elle garde ses 12 segments", kb.controle.ancres[1].point.y > 2.5 && kb.aretes.length === 12, JSON.stringify(kb.controle.ancres[1].point));
check("grand écran : pas de boutons « Angle / lisse »", (await page.locator("[data-planche-option='edition']").count()) === 0);
await page.screenshot({ path: `${OUT}/2b-modifier-courbe.png` });
const e6 = await ecran({ x: 6, y: 0 });
await page.mouse.move(e6.x, e6.y, { steps: 3 });
await page.mouse.dblclick(e6.x, e6.y);
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 2, pasK);
kb = (await libres()).find((x) => x.controle?.type === "bezier");
check("double-clic sur un point d'angle : il devient lisse, en un pas", !!kb.controle.ancres[2].entree);
await vue.focus();
await page.keyboard.press("Escape");

// --- Par points : fermée, elle reçoit sa face --------------------------------------------------------------------------------
await famille();
await page.keyboard.press("t");
await page.waitForFunction(() => window.fadiPlanche.outil() === "courbe-points");
const pas2 = await pas();
const faces0 = Object.keys((await modele()).racine.faces).length;
for (const p of [{ x: 0, y: 4 }, { x: 2, y: 3 }, { x: 4, y: 4 }, { x: 4, y: 7 }, { x: 1, y: 7 }, { x: 0, y: 4 }]) await cliquer(p);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.courbes).filter((k) => k.genre === "libre").length === 2);
const ferme = (await libres()).find((x) => x.controle?.type === "points");
check("Courbe par points : un clic sur le premier point ferme, la courbe reçoit sa face, en un pas", (await pas()) === pas2 + 1 && ferme?.controle?.fermee === true && Object.keys((await modele()).racine.faces).length === faces0 + 1);
await page.screenshot({ path: `${OUT}/3-par-points-fermee.png` });

// --- Une courbe qui se croise est refusée -------------------------------------------------------------------------------------
const pas3 = await pas();
for (const p of [{ x: 8, y: 0 }, { x: 11, y: 3 }, { x: 11, y: 0 }, { x: 8, y: 3 }]) await cliquer(p);
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => document.body.textContent.includes("La courbe se croise"));
check("courbe qui se croise : refusée avec son motif, rien n'est créé", (await pas()) === pas3);
await vue.focus();
await page.keyboard.press("Escape");

// --- Échanges (F03, lot 3) : un tracé SVG collé dont les Bézier se suivent devient une seule courbe libre ------------------
const nLibres = (await libres()).length;
await page.evaluate((txt) => {
  const dt = new DataTransfer();
  dt.setData("text/plain", txt);
  document.querySelector("[data-planche-vue]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 -20000 C 0 -18000 2000 -18000 2000 -20000 S 4000 -22000 4000 -20000"/></svg>');
await page.locator("[data-planche-panneau='coller-trace']").waitFor();
check("SVG collé : « Courbes libres 1 » annoncé", ((await page.locator("[data-planche-coller-libres]").textContent()) ?? "").trim() === "1");
await page.locator("[data-planche-coller-unite]").selectOption("mm");
await page.locator("[data-planche-coller-valider]").click();
await page.waitForFunction((n) => Object.values(window.fadiPlanche.modele().racine.courbes).filter((k) => k.genre === "libre").length === n + 1, nLibres);
const collee = (await libres()).find((k) => k.controle?.type === "bezier" && k.controle.ancres.length === 3 && Math.abs(k.controle.ancres[2].point.x - 4) < 1e-9);
check("posée en une courbe libre de Bézier exacte (3 points, 24 segments)", !!collee && collee.aretes.length === 24, JSON.stringify({ n: collee?.aretes.length, a: collee?.controle?.ancres?.map((a) => a.point) }));
await page.screenshot({ path: `${OUT}/5-svg-colle.png` });

// --- Téléphone : boutons du tracé ---------------------------------------------------------------------------------------------
// (Info entité a été fermée avant « Modifier la courbe ».)
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(600);
await famille();
await page.keyboard.press("t");
await page.waitForFunction(() => window.fadiPlanche.outil() === "courbe-points");
await cliquer({ x: 0, y: -3 });
const trace = page.locator("[data-planche-option='trace']");
await trace.waitFor();
const nomsBoutons = (await trace.locator("button").allTextContents()).map((s) => s.trim());
check("au téléphone : boutons « Point », « Fermer », « Terminer »", JSON.stringify(nomsBoutons) === JSON.stringify(["Point", "Fermer", "Terminer"]), JSON.stringify(nomsBoutons));
await cliquer({ x: 2, y: -2 });
const pas4 = await pas();
await page.locator("[data-planche-option-valeur='trace:terminer']").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas4);
check("« Terminer » crée la courbe ouverte en un pas", (await libres()).length === 4);
await page.screenshot({ path: `${OUT}/4-telephone.png` });
await famille();
await page.keyboard.press("k");
await page.waitForFunction(() => window.fadiPlanche.outil() === "modifier-courbe");
await choisirBez();
const edition = page.locator("[data-planche-option='edition']");
await edition.waitFor();
const nomsEdition = (await edition.locator("button").allTextContents()).map((s) => s.trim());
check("au téléphone, Modifier la courbe : « Angle / lisse », « Retirer le point », « Terminer »", JSON.stringify(nomsEdition) === JSON.stringify(["Angle / lisse", "Retirer le point", "Terminer"]), JSON.stringify(nomsEdition));
await page.screenshot({ path: `${OUT}/5-telephone-modifier.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "\nRecette Courbes libres : tout est conforme." : `\nRecette Courbes libres : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
