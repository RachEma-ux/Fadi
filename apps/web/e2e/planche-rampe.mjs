/**
 * Recette « Rampe » de la Planche (famille F07, lot 3, point 94 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot3a-trace.png` et `f07-lot3b-rouverte.png`) :
 * - deux niveaux avec sol fini (Rez ±0,00, le niveau suivant à +0,60) ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+R choisit l'outil Rampe ; la famille Bâtiment le liste ;
 * - barre d'options : nom et raccourci, niveaux De / à, valeurs vides au départ et signalées (Fadi ne fournit aucune
 *   valeur), Garde-corps : aucun ;
 * - tracé en L : départ, fin de T1 (6,00), palier de 1,40 placé seul, T2 à l'élastique : le profil en long dit « reste à
 *   monter : 0,08 » et le contrôle « non évalué » ; le clic suivant atteint l'arrivée : la rampe se pose seule, en un pas,
 *   rattachée à Rez (T2 de 6,00, total 13,40) ;
 * - double-clic : le panneau de la rampe s'ouvre (pas d'entrée dans le groupe), tableau T1 / P1 / T2 et total ; pente
 *   6 % : régénérée en un pas, T2 raccourci ; Régénérer ;
 * - Garde-corps sur une rive… : l'outil Garde-corps en « Rive de rampe » ; un clic sur la rive droite pose un garde-corps
 *   qui suit la rampe ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-rampe node apps/web/e2e/planche-rampe.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-rampe";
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
await inscrireDansLaPage(page, `rampe-${Date.now()}@example.com`, "planche-rampe-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const rampes = async () => Object.values((await modele()).annotations?.rampes ?? {});
const vue = page.locator("[data-planche-vue]");
const niveauxPanneau = page.locator("[data-planche-niveaux]");
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (p) => {
  const e = await viser(p);
  await page.mouse.click(e.x, e.y);
};

// --- Deux niveaux avec sol fini : Rez ±0,00 (hauteur 0,60) et le niveau suivant, posé à +0,60 --------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await niveauxPanneau.waitFor();
await niveauxPanneau.locator("[data-planche-niveau-champ='nom']").fill("Rez");
await niveauxPanneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await niveauxPanneau.locator("[data-planche-niveau-champ='hauteur']").fill("0,6");
await niveauxPanneau.locator("[data-planche-commande='ajouter-niveau']").click();
await niveauxPanneau.locator("[data-planche-niveau]").first().waitFor();
await niveauxPanneau.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
const niveaux = Object.values((await modele()).annotations?.niveaux ?? {});
const rez = niveaux.find((n) => n.nom === "Rez");
const entree = niveaux.find((n) => n.id !== rez?.id);
for (const n of [rez, entree]) {
  const champ = niveauxPanneau.locator(`[data-planche-niveau-sol-fini='${n.id}']`);
  await champ.fill("0");
  await champ.press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].solFini === 0, n.id);
}
check("préparation : Rez ±0,00 et un niveau à +0,60, sols finis donnés", !!rez && !!entree && Math.abs(entree.altitude - 0.6) < 1e-9, JSON.stringify(niveaux.map((n) => [n.nom, n.altitude])));
await niveauxPanneau.locator(`[data-planche-niveau='${rez.id}']`).click();
await niveauxPanneau.locator("[data-planche-commande='travailler-niveau']").click();
await page.locator("[data-planche-panneau-icone='niveaux']").click();

// --- Outil Rampe par le menu par familles ------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entreeMenu = page.locator("[data-planche-deux-temps-commande='outil:rampe']");
await entreeMenu.waitFor();
check("famille Bâtiment : l'outil Rampe est listé", ((await entreeMenu.textContent()) ?? "").includes("Rampe"), (await entreeMenu.textContent()) ?? "");
await page.keyboard.press("Shift+R");
const barre = page.locator("[data-planche-rampe-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Maj+R choisit l'outil Rampe", (await page.evaluate(() => window.fadiPlanche.outil())) === "rampe");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre : nom et raccourci, De Rez au niveau suivant, valeurs vides et signalées, Garde-corps : aucun",
  (await barre.locator('.planche-options-tete[title="Rampe (Ctrl+Maj+Espace, Maj+B, Maj+R)"]').count()) === 1 &&
    (await barre.locator("[data-planche-rampe-niveau='depart']").inputValue()) === rez.id &&
    (await barre.locator("[data-planche-rampe-niveau='arrivee']").inputValue()) === entree.id &&
    (await barre.locator("[data-planche-rampe-champ][aria-invalid='true']").count()) === 4 &&
    (await barre.locator("[data-planche-rampe-garde-corps]").inputValue()) === "aucun",
  texteBarre,
);
const pasSans = await pas();
await cliquer({ x: 0, y: 0.6, z: 0 });
check("sans valeurs : rien n'est commencé, la consigne le dit", (await pas()) === pasSans && ((await page.locator("body").textContent()) ?? "").includes("valables dans la barre d'options"));
for (const [c, v] of [["largeur", "1,20"], ["pente", "5"], ["palier", "1,40"], ["epaisseur", "0,20"]]) await barre.locator(`[data-planche-rampe-champ='${c}']`).fill(v);
check("valeurs saisies : plus rien de signalé", (await barre.locator("[data-planche-rampe-champ][aria-invalid='true']").count()) === 0);
await vue.focus();
await page.keyboard.press("Escape");

// --- Tracé en L : départ, fin de T1, T2 à l'élastique ------------------------------------------------------------------------
const pas0 = await pas();
await cliquer({ x: 0, y: 0.6, z: 0 });
await cliquer({ x: 6, y: 0.6, z: 0 });
await viser({ x: 6.8, y: 5.6, z: 0 });
const profil = page.locator("[data-planche-rampe-profil]");
await profil.waitFor();
await page.waitForFunction(() => document.querySelector("[data-planche-rampe-reste]")?.getAttribute("data-planche-rampe-reste") === "0,08");
const texteProfil = (await profil.textContent()) ?? "";
check(
  "tracé : profil en long, reste à monter 0,08 (1,60 à 5 %), contrôle non évalué",
  texteProfil.includes("Profil en long de la rampe") && texteProfil.includes("reste à monter : 0,08 (1,60 à 5 %)") && texteProfil.includes("non évalué") && (await pas()) === pas0,
  texteProfil,
);
await page.screenshot({ path: `${OUT}/1-trace.png` });
await cliquer({ x: 6.8, y: 9, z: 0 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.rampes ?? {}).length === 1);
const [r1] = await rampes();
const m1 = await modele();
const pts = r1.points.map((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]);
check(
  "arrivée atteinte : rampe posée seule en un pas, rattachée à Rez, T2 arrêté à 6,00",
  (await pas()) === pas0 + 1 && m1.racine.occurrences[r1.occurrence].niveau === rez.id && JSON.stringify(pts) === JSON.stringify([[0, 0.6], [6, 0.6], [6.8, 7.2]]),
  JSON.stringify(pts),
);

// --- Double-clic : panneau de la rampe ------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
const dessus = await viser({ x: 3, y: 0.6, z: 0.15 });
await page.mouse.dblclick(dessus.x, dessus.y);
const panneau = page.locator("[data-planche-panneau='rampe']");
await panneau.waitFor();
check("double-clic : panneau de la rampe ouvert, pas d'entrée dans le groupe", (await page.evaluate(() => window.fadiPlanche.dans())) === undefined && (await panneau.locator("[data-planche-rampe]").getAttribute("data-planche-rampe")) === r1.id);
const textePanneau = (await panneau.textContent()) ?? "";
check(
  "panneau : R1, dénivelé 0,60 lu, tronçons T1 6,00, P1 1,40 plat, T2 6,00, total 13,40, non évalué, trois boutons",
  ["R1", "(rouverte par double-clic)", "dénivelé 0,60", "lu, jamais saisi", "plat", "non évalué", "Modifier le chemin", "Régénérer", "Garde-corps sur une rive…"].every((x) => textePanneau.includes(x)) &&
    (await panneau.locator("[data-planche-rampe-morceau]").count()) === 3 &&
    (await panneau.locator("[data-planche-rampe-total]").getAttribute("data-planche-rampe-total")) === "13,40",
  textePanneau.slice(0, 500),
);
await page.screenshot({ path: `${OUT}/2-rouverte.png` });

// --- Pente 6 % : régénérée en un pas, T2 raccourci -------------------------------------------------------------------------
const pas1 = await pas();
const pente = panneau.locator("[data-planche-rampe-valeur='pente']");
await pente.fill("6");
await pente.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.rampes[id].pente === 0.06, r1.id);
const [r1b] = await rampes();
check("pente 6 % : régénérée en un pas, même identifiant, T2 raccourci à 4,00", (await pas()) === pas1 + 1 && r1b.id === r1.id && Math.abs(r1b.points[2].y - 5.2) < 1e-3, JSON.stringify(r1b.points));
const pas2 = await pas();
await panneau.locator("[data-planche-rampe-action='regenerer']").click();
await page.waitForTimeout(300);
check("Régénérer : un pas, toujours une rampe", (await pas()) === pas2 + 1 && (await rampes()).length === 1);

// --- Garde-corps sur une rive… : outil Garde-corps en Rive de rampe -------------------------------------------------------
await panneau.locator("[data-planche-rampe-action='garde-corps']").click();
const barreGc = page.locator("[data-planche-garde-corps-barre]");
await barreGc.waitFor();
check(
  "Garde-corps sur une rive… : outil Garde-corps, Rive de rampe choisie",
  (await page.evaluate(() => window.fadiPlanche.outil())) === "garde-corps" && (await barreGc.locator("[data-planche-option-valeur='suivre:rampe']").getAttribute("aria-pressed")) === "true",
);
for (const [c, v] of [["hauteur", "1,00"], ["pas", "1,50"], ["barreau", "0,02"], ["vide", "0,11"], ["mainCourante", "0,04"]]) await barreGc.locator(`[data-planche-garde-corps-champ='${c}']`).fill(v);
const pas3 = await pas();
await cliquer({ x: 3, y: 0.03, z: 0.18 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.gardeCorps ?? {}).length === 1);
const [gc] = Object.values((await modele()).annotations.gardeCorps);
check(
  "rive de rampe : garde-corps posé en un pas sur la rive droite de R1, rattaché à Rez",
  (await pas()) === pas3 + 1 && gc.chemin.genre === "rampe" && gc.chemin.rampe === r1.id && gc.chemin.cote === "droite" && (await modele()).racine.occurrences[gc.occurrence].niveau === rez.id,
  JSON.stringify(gc.chemin),
);
await page.screenshot({ path: `${OUT}/3-garde-corps.png` });
await vue.focus();
await page.keyboard.press("Escape");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette de la rampe : tout est conforme.");
