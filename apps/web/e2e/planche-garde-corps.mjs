/**
 * Recette « Garde-corps » de la Planche (famille F07, lots 0 et 1, point 45 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot01a-trace.png` et `f07-lot01b-rouvert.png`) :
 * - deux niveaux (RDC, R+1) avec sol fini, une dalle sur R+1, un escalier droit, sa trémie percée par « Percer » ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+A choisit l'outil Garde-corps ; la famille Bâtiment le liste ;
 * - barre d'options : nom et raccourci, Suivre (Chemin tracé, Rive de dalle, Rive d'escalier), valeurs vides au départ et
 *   signalées (Fadi ne fournit aucune valeur) ;
 * - rive d'escalier : un clic sur le bord libre de la volée pose un garde-corps qui suit sa pente, en un pas ;
 * - rive de dalle : trois rives de la trémie suivies d'un coin à l'autre, Entrée pose le garde-corps en un pas, rattaché à
 *   R+1, à l'altitude du dessus de la dalle ;
 * - double-clic : le panneau du garde-corps s'ouvre (pas d'entrée dans le groupe) ; hauteur modifiée en un pas ;
 *   Régénérer ; Modifier le chemin reprend l'outil ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-garde-corps node apps/web/e2e/planche-garde-corps.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-garde-corps";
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
await inscrireDansLaPage(page, `garde-corps-${Date.now()}@example.com`, "planche-garde-corps-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const gardeCorps = async () => Object.values((await modele()).annotations?.gardeCorps ?? {}).sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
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
const outilBatiment = async (touche, id) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(touche);
};
const travailler = async (id) => {
  await niveauxPanneau.locator(`[data-planche-niveau='${id}']`).click();
  await niveauxPanneau.locator("[data-planche-commande='travailler-niveau']").click();
};

// --- Deux niveaux avec sol fini ------------------------------------------------------------------------------------------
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
  await champ.fill("0");
  await champ.press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].solFini === 0, n.id);
}

// --- Dalle de R+1 (6 × 4), puis escalier droit de (1 ; 2) à (5 ; 2) du RDC à R+1, trémie percée par « Percer » -----------
await travailler(r1.id);
await outilBatiment("f", "dalle");
await page.locator("[data-planche-dalle-barre]").waitFor();
for (const p of [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }]) await cliquer({ ...p, z: 2.85 });
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
await travailler(rdc.id);
await outilBatiment("i", "escalier");
await page.locator("[data-planche-escalier-barre]").waitFor();
await cliquer({ x: 1, y: 2, z: 0 });
await cliquer({ x: 5, y: 2, z: 0 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 1);
const [escalier] = Object.values((await modele()).annotations.escaliers);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "escalier");
await info.locator("[data-planche-info-escalier-percer]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].tremies.length === 1);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const [dalle] = Object.values((await modele()).annotations.dalles);
const tremie = dalle.tremies[0];
check("préparation : deux niveaux, un escalier, une dalle percée d'une trémie", !!escalier && tremie.length >= 4, JSON.stringify(tremie.map((q) => [q.x, q.y])));
// Trois rives consécutives de la trémie : milieux des côtés 0-1, 1-2, 2-3, visés à 3 cm du bord, côté dalle.
const ct = { x: tremie.reduce((s, q) => s + q.x, 0) / tremie.length, y: tremie.reduce((s, q) => s + q.y, 0) / tremie.length };
const viseeRive = (i) => {
  const [q, r] = [tremie[i], tremie[(i + 1) % nT]];
  const m = { x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 };
  const d = Math.hypot(m.x - ct.x, m.y - ct.y);
  return { x: m.x + ((m.x - ct.x) / d) * 0.03, y: m.y + ((m.y - ct.y) / d) * 0.03, z: 2.85 };
};
// Rives suivies : les trois côtés de la trémie sauf celui de l'arrivée de la volée (le plus proche du point b de l'escalier).
const nT = tremie.length;
const arrivee = [...Array(nT).keys()].sort((i, j) => Math.hypot((tremie[i].x + tremie[(i + 1) % nT].x) / 2 - escalier.b.x, (tremie[i].y + tremie[(i + 1) % nT].y) / 2 - escalier.b.y) - Math.hypot((tremie[j].x + tremie[(j + 1) % nT].x) / 2 - escalier.b.x, (tremie[j].y + tremie[(j + 1) % nT].y) / 2 - escalier.b.y))[0];
const RIVES = [1, 2, 3].map((k) => (arrivee + k) % nT);
const cotes = RIVES.map((i) => Math.hypot(tremie[(i + 1) % nT].x - tremie[i].x, tremie[(i + 1) % nT].y - tremie[i].y));
const longueurAttendue = cotes.reduce((s, l) => s + l, 0);
const poteauxAttendus = cotes.reduce((s, l) => s + Math.ceil(l / 1.5 - 1e-9), 0) + 1;
const metres = (v) => v.toFixed(2).replace(".", ",");
// Bord libre de la volée côté y = 1,5 (vu depuis la caméra par-dessous la dalle), au milieu de la course.
const bordVolee = { x: 3, y: escalier.a.y - escalier.largeur / 2 + 0.02, z: 1.5 };

// --- Outil Escalier, garde-corps à la pose : sans valeurs, refusé dès le premier clic (FAA-220) ------------------------------------
await outilBatiment("i", "escalier");
const barreEscalier = page.locator("[data-planche-escalier-barre]");
const choixEscalier = barreEscalier.locator("[data-planche-rampe-garde-corps]");
await barreEscalier.waitFor();
check("barre Escalier : garde-corps « aucun » au départ, quatre choix", (await choixEscalier.inputValue()) === "aucun" && (await choixEscalier.locator("option").count()) === 4);
await choixEscalier.selectOption("deux");
const pasRefus = await pas();
await cliquer({ x: 1, y: 6, z: 0 });
await page.waitForFunction(() => document.body.textContent.includes("Garde-corps choisi : tapez d'abord ses valeurs"));
check("escalier avec garde-corps sans valeurs : rien n'est posé, la consigne le dit", (await pas()) === pasRefus);
await page.screenshot({ path: `${OUT}/0-escalier-refus.png` });

// --- Outil Garde-corps par le menu par familles ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
const entree = page.locator("[data-planche-deux-temps-commande='outil:garde-corps']");
await entree.waitFor();
check("famille Bâtiment : l'outil Garde-corps est listé", ((await entree.textContent()) ?? "").includes("Garde-corps"), (await entree.textContent()) ?? "");
await page.keyboard.press("Shift+A");
const barre = page.locator("[data-planche-garde-corps-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, Maj+A choisit l'outil Garde-corps", (await page.evaluate(() => window.fadiPlanche.outil())) === "garde-corps");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre : nom et raccourci, Suivre (trois façons), Rive de dalle choisie, valeurs vides et signalées",
  (await barre.locator('.planche-options-tete[title="Garde-corps (Ctrl+Maj+Espace, Maj+B, Maj+A)"]').count()) === 1 &&
    ["Chemin tracé", "Rive de dalle", "Rive d'escalier"].every((x) => texteBarre.includes(x)) &&
    (await barre.locator("[data-planche-option-valeur='suivre:rive']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-garde-corps-champ='hauteur']").inputValue()) === "" &&
    (await barre.locator("[data-planche-garde-corps-champ][aria-invalid='true']").count()) === 5,
  texteBarre,
);
const pasSans = await pas();
await cliquer(viseeRive(RIVES[0]));
check("sans valeurs : rien n'est posé, la consigne le dit", (await pas()) === pasSans && ((await page.locator("body").textContent()) ?? "").includes("valables dans la barre d'options"));
for (const [c, v] of [["hauteur", "1,00"], ["pas", "1,50"], ["barreau", "0,02"], ["vide", "0,11"], ["mainCourante", "0,04"]]) await barre.locator(`[data-planche-garde-corps-champ='${c}']`).fill(v);
check("valeurs saisies : plus rien de signalé", (await barre.locator("[data-planche-garde-corps-champ][aria-invalid='true']").count()) === 0);
await vue.focus();
await page.keyboard.press("Escape");

// --- Rive de dalle : trois rives de la trémie (côté arrivée laissé libre), Entrée ----------------------------------------------------------------------
await barre.locator("[data-planche-option-valeur='suivre:rive']").click();
const pas1 = await pas();
await cliquer(viseeRive(RIVES[0]));
await cliquer(viseeRive(RIVES[1]));
await viser(viseeRive(RIVES[2]));
await page.screenshot({ path: `${OUT}/1-rives-suivies.png` });
await cliquer(viseeRive(RIVES[2]));
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.gardeCorps ?? {}).length === 1);
const [gc2] = await gardeCorps();
const m2 = await modele();
check(
  "rive de dalle : trois rives, posé en un pas, rattaché à R+1",
  (await pas()) === pas1 + 1 && gc2.chemin.genre === "rive" && gc2.chemin.points.length === 4 && m2.racine.occurrences[gc2.occurrence].niveau === r1.id,
  JSON.stringify(gc2.chemin.points.map((p) => [p.x, p.y, p.z])),
);
const longueur = gc2.chemin.points.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - gc2.chemin.points[i].x, p.y - gc2.chemin.points[i].y), 0);
check("longueur du chemin : somme des trois rives ; altitude du dessus de la dalle", Math.abs(longueur - longueurAttendue) < 1e-6 && gc2.chemin.points.every((p) => Math.abs(p.z - 2.85) < 1e-6), String(longueur));

// --- Rive d'escalier : un clic sur le bord libre de la volée ---------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await barre.locator("[data-planche-option-valeur='suivre:escalier']").click();
const pas0 = await pas();
await cliquer(bordVolee);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.gardeCorps ?? {}).length === 2);
const [, gc1] = await gardeCorps();
const occ1 = (await modele()).racine.occurrences[gc1.occurrence];
check(
  "rive d'escalier : garde-corps posé en un pas, sur l'escalier, rattaché au RDC, sélectionné",
  (await pas()) === pas0 + 1 && gc1.chemin.genre === "escalier" && gc1.chemin.escalier === escalier.id && occ1.niveau === rdc.id && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())) === JSON.stringify([gc1.occurrence]),
  JSON.stringify(gc1.chemin),
);

await page.screenshot({ path: `${OUT}/2-poses.png` });

// --- Double-clic : panneau du garde-corps ----------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
const railMilieu = [tremie[RIVES[1]], tremie[(RIVES[1] + 1) % nT]];
const rail = await viser({ x: (railMilieu[0].x + railMilieu[1].x) / 2, y: (railMilieu[0].y + railMilieu[1].y) / 2, z: 2.85 + 1 - 0.02 });
await page.mouse.dblclick(rail.x, rail.y);
const panneau = page.locator("[data-planche-panneau='garde-corps']");
await panneau.waitFor();
check("double-clic : panneau du garde-corps ouvert, pas d'entrée dans le groupe", (await page.evaluate(() => window.fadiPlanche.dans())) === undefined && (await panneau.locator("[data-planche-garde-corps]").getAttribute("data-planche-garde-corps")) === gc2.id);
const textePanneau = (await panneau.textContent()) ?? "";
check(
  "panneau : GC1, chemin (3 tronçons), profil horizontal à +2,85, 1,00, poteaux et barreaux calculés, niveau R+1",
  ["GC1", "(rouvert par double-clic)", `3 tronçon(s), ${metres(longueurAttendue)} m`, "horizontal à +2,85", "R+1", `soit ${poteauxAttendus} poteau(x)`, "Modifier le chemin", "Régénérer"].every((x) => textePanneau.includes(x)) &&
    (await panneau.locator("[data-planche-garde-corps-valeur='hauteur']").inputValue()) === "1,00",
  textePanneau.slice(0, 400),
);
await page.screenshot({ path: `${OUT}/3-panneau.png` });

// --- Hauteur modifiée : régénéré en un pas, même identifiant -----------------------------------------------------------------
const pas2 = await pas();
const hauteur = panneau.locator("[data-planche-garde-corps-valeur='hauteur']");
await hauteur.fill("1,10");
await hauteur.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.gardeCorps[id].hauteur === 1.1, gc2.id);
check("hauteur 1,10 : régénéré en un pas, même identifiant", (await pas()) === pas2 + 1 && (await gardeCorps()).length === 2);
const pas3 = await pas();
await panneau.locator("[data-planche-garde-corps-action='regenerer']").click();
await page.waitForTimeout(300);
check("Régénérer : un pas, toujours deux garde-corps", (await pas()) === pas3 + 1 && (await gardeCorps()).length === 2);

// --- Modifier le chemin : l'outil revient, sur la même façon de suivre ---------------------------------------------------------
await panneau.locator("[data-planche-garde-corps-action='chemin']").click();
await barre.waitFor();
check(
  "Modifier le chemin : outil Garde-corps, Rive de dalle, valeurs reprises",
  (await page.evaluate(() => window.fadiPlanche.outil())) === "garde-corps" &&
    (await barre.locator("[data-planche-option-valeur='suivre:rive']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-garde-corps-champ='hauteur']").inputValue()) === "1,10",
);
await vue.focus();
await page.keyboard.press("Escape");

// --- Escalier posé avec ses deux garde-corps : un seul pas (FAA-220) ----------------------------------------------------------------
await outilBatiment("i", "escalier");
await barreEscalier.waitFor();
check("barre Escalier : le choix « deux rives » est gardé", (await choixEscalier.inputValue()) === "deux");
const pas4 = await pas();
await cliquer({ x: 1, y: 6, z: 0 });
await cliquer({ x: 5, y: 6, z: 0 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 2);
const second = Object.values((await modele()).annotations.escaliers).find((e) => e.id !== escalier.id);
const siens = (await gardeCorps()).filter((g) => g.chemin.genre === "escalier" && g.chemin.escalier === second.id);
check(
  "escalier et garde-corps des deux rives posés en un seul pas, aux valeurs de l'outil Garde-corps",
  (await pas()) === pas4 + 1 && siens.map((g) => g.chemin.cote).join() === "gauche,droite" && siens.every((g) => g.hauteur === 1.1),
  JSON.stringify(siens.map((g) => g.chemin)),
);
await page.screenshot({ path: `${OUT}/4-escalier-garde-corps.png` });
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 1);
check("Annuler : l'escalier et ses garde-corps partent ensemble", (await gardeCorps()).length === 2);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du garde-corps : tout est conforme.");
