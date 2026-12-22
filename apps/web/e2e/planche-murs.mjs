/**
 * Recette « Murs » de la Planche (cas 4 du catalogue des extensions, étape 4 : D4-F5-003 ;
 * maquette `analyses/catalogue-extensions/cas-4/maquettes/etape-4-murs.png`) :
 * - Ctrl+Maj+M active l'outil Mur : barre d'options (épaisseur, hauteur, référence, Murs depuis les arêtes) ;
 * - une épaisseur invalide est signalée et bloque la pose ;
 * - un tracé en L (longueurs tapées) pose un mur en un pas : épaisseur, hauteur, longueur d'axe, une jonction en L ;
 * - Murs depuis les arêtes : arêtes choisies, grisé sans arête, un mur par chaîne en un pas ;
 * - copier un mur donne un mur, « x3 » corrige la copie, un réseau trop lourd s'annonce avant ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-murs node apps/web/e2e/planche-murs.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-murs";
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
await inscrireDansLaPage(page, `murs-${Date.now()}@example.com`, "planche-murs-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const vue = page.locator("[data-planche-vue]");
const barre = page.locator("[data-planche-mur-barre]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.4;
const cy = boite.y + boite.height * 0.6;

// --- Outil et barre d'options ----------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await barre.waitFor();
check("Ctrl+Maj+M active l'outil Mur", (await page.evaluate(() => window.fadiPlanche.outil())) === "mur");
check("barre d'options : nom et raccourci, épaisseur 0,20, hauteur 2,50", (await barre.locator('.planche-options-tete[title="Mur (Ctrl+Maj+M)"]').count()) === 1 && (await barre.locator("[data-planche-mur-champ='epaisseur']").inputValue()) === "0,20" && (await barre.locator("[data-planche-mur-champ='hauteur']").inputValue()) === "2,50", (await barre.textContent()) ?? "");
check("référence : Axe choisi, trois choix", (await barre.locator("[data-planche-option-valeur='reference:axe']").getAttribute("aria-pressed")) === "true" && (await barre.locator("[data-planche-option-valeur^='reference:']").count()) === 3);
check("sans arête choisie : « Murs depuis les arêtes » grisé avec son motif", (await barre.locator("[data-planche-commande='murs-depuis-aretes']").isDisabled()) && ((await barre.locator("[data-planche-commande='murs-depuis-aretes']").getAttribute("title")) ?? "").includes("arêtes horizontales"));

// Épaisseur invalide : signalée, aucune pose.
await barre.locator("[data-planche-mur-champ='epaisseur']").fill("0");
check("épaisseur nulle : signalée", (await barre.locator("[data-planche-mur-erreur]").count()) === 1);
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
check("épaisseur nulle : aucun point posé, motif à la consigne", ((await page.locator("body").textContent()) ?? "").includes("Tapez d'abord une épaisseur et une hauteur positives"));
await barre.locator("[data-planche-mur-champ='epaisseur']").fill("0,20");
await page.waitForFunction(() => !document.querySelector("[data-planche-mur-erreur]"));

// --- Tracé en L : 4 m puis 3 m, Entrée ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
const pas0 = await pas();
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 120, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("4");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.mouse.move(cx + 120, cy - 120, { steps: 6 });
await page.keyboard.press("ArrowLeft");
await page.keyboard.type("3");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
let [w] = await murs();
const longueur = w.axe.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - w.axe[i].x, p.y - w.axe[i].y), 0);
check("mur posé en un pas : 0,20 × 2,50, axe de 7,00 m, référence axe", (await pas()) === pas0 + 1 && w.epaisseur === 0.2 && w.hauteur === 2.5 && Math.abs(longueur - 7) < 1e-6 && w.reference === "axe", JSON.stringify({ pas: (await pas()) - pas0, axe: w.axe, longueur }));
check("le mur est sélectionné", JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(w.occurrence));

await page.screenshot({ path: `${OUT}/1-mur-en-l.png` });
// Info entité : épaisseur, longueur d'axe, une jonction en L.
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await info.locator("[data-planche-info-mur]").waitFor({ state: "attached" });
check("Info entité : épaisseur 0,20 m, longueur d'axe 7,00 m, jonctions 1 en L", (await info.locator("[data-planche-info-mur-epaisseur]").textContent()) === "0,20 m" && (await info.locator("[data-planche-info-mur-longueur]").textContent()) === "7,00 m" && (await info.locator("[data-planche-info-mur-jonctions]").getAttribute("data-planche-info-mur-jonctions")) === "1/0/0", (await info.textContent()) ?? "");
await info.screenshot({ path: `${OUT}/2-info-entite.png` });
await page.locator("[data-planche-panneau='info-entite'] .canevas-fermer").evaluate((b) => b.click());

// --- Murs depuis les arêtes : un segment tracé à la ligne, choisi, puis la commande ---------------------------------------
await vue.focus();
await page.keyboard.press("l");
const a0 = Object.keys((await modele()).racine.aretes).length;
await page.mouse.move(cx - 200, cy + 150, { steps: 4 });
await page.mouse.click(cx - 200, cy + 150);
await page.mouse.move(cx - 100, cy + 150, { steps: 4 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("2");
await page.keyboard.press("Enter");
await page.keyboard.press("Escape");
await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.aretes).length === n + 1, a0);
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+M");
await barre.waitFor();
const pas1 = await pas();
check("arêtes choisies : « Murs depuis les arêtes » disponible", !(await barre.locator("[data-planche-commande='murs-depuis-aretes']").isDisabled()));
await page.keyboard.press("Control+Shift+H");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 2);
const nouveau = (await murs()).find((x) => x.id !== w.id);
check("Ctrl+Maj+H : un mur sur la chaîne d'arêtes, en un pas, note affichée", (await pas()) === pas1 + 1 && Math.abs(Math.hypot(nouveau.axe[1].x - nouveau.axe[0].x, nouveau.axe[1].y - nouveau.axe[0].y) - 2) < 1e-6 && ((await barre.locator("[data-planche-mur-note]").textContent()) ?? "").includes("1 mur(s) posé(s)"), JSON.stringify(nouveau?.axe));
await page.screenshot({ path: `${OUT}/3-murs-depuis-aretes.png` });

// --- Annuler -----------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
check("Annuler retire le mur posé depuis les arêtes", (await murs()).length === 1);

// --- Copier garde l'ouvrage ----------------------------------------------------------------------------------------------
const nombreDeMurs = (n) => page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === k, n);
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("m");
await page.keyboard.press("Control");
const pas2 = await pas();
await page.mouse.move(cx - 60, cy + 120, { steps: 4 });
await page.mouse.click(cx - 60, cy + 120);
await page.mouse.move(cx + 40, cy + 120, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("10");
await page.keyboard.press("Enter");
await nombreDeMurs(2);
const copie = (await murs()).find((x) => x.id !== w.id);
check("copié : un mur à part entière, 10 m plus loin, choisi, en un pas", (await pas()) === pas2 + 1 && copie.epaisseur === 0.2 && copie.axe.every((p, i) => Math.abs(p.x - w.axe[i].x - 10) < 1e-6 && Math.abs(p.y - w.axe[i].y) < 1e-6)
  && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(copie.occurrence), JSON.stringify(copie.axe));
await page.keyboard.type("x3");
await page.keyboard.press("Enter");
await nombreDeMurs(4);
check("« x3 » : trois copies au lieu d'une, toujours un seul pas", (await pas()) === pas2 + 1);
await page.screenshot({ path: `${OUT}/4-copies.png` });
const avantGrande = JSON.stringify(await modele());
await page.keyboard.type("x2500");
await page.keyboard.press("Enter");
const avis = page.locator("[data-planche-avis-copies]");
/** L'avis se lit en entier, dans l'écran, sans rien par-dessus. */
const avisLisible = async (largeur) => {
  await avis.waitFor();
  const lu = await avis.evaluate((e) => {
    const r = e.getBoundingClientRect(), dedans = (x, y) => e.contains(document.elementFromPoint(x, y));
    return { texte: e.textContent.replace(/\s/g, " "), entier: e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1, ecran: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, devant: [[r.left + 14, r.top + 12], [r.right - 14, r.top + 12], [r.left + r.width / 2, r.top + r.height / 2], [r.left + 14, r.bottom - 12], [r.right - 14, r.bottom - 12]].every(([x, y]) => dedans(x, y)) };
  });
  check(`${largeur} px : l'avis se lit en entier, milliers espacés`, lu.entier && lu.ecran && lu.devant && /Copies demandées : 2 500\. Copies possibles avec leur fiche : \d \d{3}\./.test(lu.texte), JSON.stringify(lu));
};
await avisLisible(1440);
check("réseau trop lourd : annoncé avant, rien n'est copié", JSON.stringify(await modele()) === avantGrande && (await pas()) === pas2 + 1);
await page.screenshot({ path: `${OUT}/5-reseau-trop-lourd.png` });
await vue.focus();
await page.keyboard.type("x2500");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
check("la même demande refaite : toujours rien de copié, l'avis reste", JSON.stringify(await modele()) === avantGrande && (await avis.count()) === 1);
for (const [largeur, hauteur] of [[1280, 800], [390, 844]]) {
  await page.setViewportSize({ width: largeur, height: hauteur });
  await page.waitForTimeout(300);
  await avisLisible(largeur);
  await page.screenshot({ path: `${OUT}/5-reseau-trop-lourd-${largeur}.png` });
}
await page.locator("[data-planche-copies-fermer]").click();
check("« Ne rien copier » : l'avis se ferme, le dessin n'a pas changé", (await avis.count()) === 0 && JSON.stringify(await modele()) === avantGrande);
const auDessin = () => vue.evaluate((e) => e.contains(document.activeElement));
check("l'avis fermé rend le clavier au dessin", await auDessin());
await page.setViewportSize({ width: 1440, height: 900 });
await page.keyboard.type("x2500");
await page.keyboard.press("Enter");
await page.locator("[data-planche-copies-formes]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2501);
check("« Copier les formes seules » : 2500 formes, aucune copiée à moitié, toujours un seul pas, avis fermé", (await murs()).length === 1 && (await pas()) === pas2 + 1 && (await avis.count()) === 0 && (await auDessin()));
await vue.focus();
await page.keyboard.press("Control+z");
await nombreDeMurs(1);
check("un seul Annuler retire toutes les copies", (await pas()) === pas2 && Object.keys((await modele()).racine.occurrences).length === 1);

// --- Une copie qui reste une forme le dit ------------------------------------------------------------------------------
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
await page.keyboard.press("m");
await page.keyboard.press("Control");
await page.mouse.move(cx - 60, cy + 120, { steps: 4 });
await page.mouse.click(cx - 60, cy + 120);
await page.mouse.move(cx - 60, cy + 60, { steps: 6 });
await page.keyboard.press("ArrowUp");
await page.keyboard.type("3");
await page.keyboard.press("Enter");
await avis.waitFor();
const dit = (await avis.textContent()) ?? "";
check("copie posée à une autre hauteur : une forme, comptée et expliquée sur la vue", (await murs()).length === 1 && Object.keys((await modele()).racine.occurrences).length === 2 && dit.includes("Copie sans fiche d'ouvrage") && dit.includes("sans fiche d'ouvrage\u00a0: 1.") && dit.includes("autre hauteur"), dit);
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/6-copie-sans-fiche-390.png` });
await page.keyboard.press("Escape");
await avis.waitFor({ state: "detached" });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des murs : tous les contrôles passent.");
