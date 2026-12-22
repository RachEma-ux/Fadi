/**
 * Recette « Annotations des vues », lot D4b (C2, volet D : D7-F11-063, -190, -197, -186 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/d4/c2-d4b-reperes-etiquettes.png`), dans les panneaux existants :
 * - mur de 4 m, fenêtre F1 au milieu ; repère « M1 » saisi dans le tableau des baies d'Info entité ;
 * - deux niveaux à sol fini, escalier droit de RDC à R+1 ; guide du Mètre perpendiculaire au mur, nommé « A » dans Info entité ;
 * - deux cotes du modèle (outil Cotation) ;
 * - feuille, fenêtre de dessus : puces « Étiquettes de baies » (« M1 · 120×135 », allège), « Escaliers » (numéros, flèche
 *   inversée d'un clic sur l'aperçu), « Files de trame » (bulle « A », tableau des files), « Repères de coupe » retirés ;
 * - Info entité : police d'une cote, puis deux cotes choisies (police « — » mixte), hauteur changée pour les deux en un pas ;
 *   aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-annotations-vues node apps/web/e2e/planche-annotations-vues.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-annotations-vues";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `annotations-vues-${Date.now()}@example.com`, "planche-annotations-vues-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const ouvrirPanneau = async (id) => {
  if ((await racine.locator(`[data-planche-panneau='${id}']`).count()) === 0) await racine.locator(`[data-planche-panneau-icone='${id}']`).click();
  const p = racine.locator(`[data-planche-panneau='${id}']`);
  await p.waitFor();
  return p;
};
const fermer = (id) => page.locator(`[data-planche-panneau='${id}'] .canevas-fermer`).evaluate((b) => b.click());
const famille = async (porte, lettre, id) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press(porte);
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(lettre);
};

// --- Mur droit de 4 m et fenêtre F1 au milieu -------------------------------------------------------------------------------
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.4;
const cy = boite.y + boite.height * 0.5;
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 120, cy, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("4");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
let [w] = await murs();
const [a0, a1] = w.axe;
const L = Math.hypot(a1.x - a0.x, a1.y - a0.y);
const d = { x: (a1.x - a0.x) / L, y: (a1.y - a0.y) / L };
const n = { x: -d.y, y: d.x };
check("mur droit posé : 4,00 m", Math.abs(L - 4) < 1e-6);
await vue.focus();
await page.keyboard.press("Escape");
await famille("Shift+B", "b", "outil:baie");
await page.locator("[data-planche-baie-barre]").waitFor();
const milieu = await pointVisiblePlanche(page, { x: (a0.x + a1.x) / 2, y: (a0.y + a1.y) / 2, z: 2.5 });
await page.mouse.move(milieu.x - 20, milieu.y, { steps: 4 });
await page.mouse.move(milieu.x, milieu.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.click(milieu.x, milieu.y);
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = await murs();
check("fenêtre F1 posée au milieu du mur, sans repère", w.baies[0].id === "F1" && w.baies[0].repere === undefined);

// --- Repère de menuiserie « M1 » dans Info entité ---------------------------------------------------------------------------
const info = await ouvrirPanneau("info-entite");
await deplierInfo(page, "mur");
await info.locator("[data-planche-baies]").waitFor();
const champRepere = info.locator("[data-planche-baie='F1'] [data-planche-baie-cellule='repere']");
const pasRepere = await pas();
await champRepere.fill("M1");
await champRepere.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies[0].repere === "M1");
check("repère « M1 » saisi dans le tableau des baies, en un pas, rien reconstruit d'autre", (await pas()) === pasRepere + 1);
await info.locator("[data-planche-baies]").screenshot({ path: `${OUT}/1-repere-baie.png` });
await vue.focus();
await page.keyboard.press("Escape");
await page.evaluate(() => window.fadiPlanche.choisir([]));

// --- Deux niveaux à sol fini, escalier droit de RDC à R+1 ------------------------------------------------------------------
const pNiveaux = await ouvrirPanneau("niveaux");
const niveaux = page.locator("[data-planche-niveaux]");
await niveaux.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await niveaux.locator("[data-planche-niveau-champ='altitude']").fill("0");
await niveaux.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await niveaux.locator("[data-planche-commande='ajouter-niveau']").click();
await niveaux.locator("[data-planche-niveau]").first().waitFor();
await niveaux.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
const lvs = Object.values((await modele()).annotations?.niveaux ?? {});
for (const lv of lvs) {
  const champ = niveaux.locator(`[data-planche-niveau-sol-fini='${lv.id}']`);
  await champ.fill("0,08");
  await champ.press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].solFini === 0.08, lv.id);
}
void pNiveaux;
await fermer("niveaux");
await famille("Shift+B", "i", "outil:escalier");
const barreEsc = page.locator("[data-planche-escalier-barre]");
await barreEsc.waitFor();
const rdc = lvs.find((x) => x.nom === "RDC");
const r1 = lvs.find((x) => x.nom !== "RDC");
await barreEsc.locator("[data-planche-escalier-niveau='depart']").selectOption(rdc.id);
await barreEsc.locator("[data-planche-escalier-niveau='arrivee']").selectOption(r1.id);
const e0 = { x: a0.x + n.x * 2 + d.x * 0.3, y: a0.y + n.y * 2 + d.y * 0.3, z: 0 };
const e1 = { x: a0.x + n.x * 2 + d.x * 3.7, y: a0.y + n.y * 2 + d.y * 3.7, z: 0 };
await cliquer(e0);
await cliquer(e1);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 1, null, { timeout: 8000 }).catch(async (e) => {
  await page.screenshot({ path: `${OUT}/echec-escalier.png` });
  console.log(JSON.stringify({ e0, e1, etat: await page.evaluate(() => window.fadiPlanche.etatOutil()), barre: await page.locator("[data-planche-escalier-barre]").textContent() }));
  throw e;
});
const escalier = Object.values((await modele()).annotations.escaliers)[0];
check("escalier droit posé de RDC à R+1, 16 contremarches", escalier.contremarches === 16);
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.evaluate(() => window.fadiPlanche.choisir([]));

// --- Guide du Mètre parallèle au mur, nommé « A » --------------------------------------------------------------------------
const nbGuides = async () => Object.keys((await modele()).annotations?.guides ?? {}).length;
// Rectangle de 4 × 1 m au sol devant le mur : ses arêtes portent le guide et les cotes.
await vue.focus();
await page.keyboard.press("r");
{
  const r0 = await pointVisiblePlanche(page, { x: a0.x - n.x * 2, y: a0.y - n.y * 2, z: 0 });
  await page.mouse.move(r0.x, r0.y, { steps: 4 });
  await page.mouse.click(r0.x, r0.y);
  await page.mouse.move(r0.x + 60, r0.y + 30, { steps: 4 });
  await page.keyboard.type("4;1");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length >= 1);
}
await page.keyboard.press("Space");
await page.evaluate(() => window.fadiPlanche.choisir([]));
const g0 = await nbGuides();
const mm = await modele();
const areteBas = Object.values(mm.racine.aretes).find((ar) => {
  const p = mm.racine.sommets[ar.a].position;
  const q = mm.racine.sommets[ar.b].position;
  return Math.abs(p.z) < 1e-6 && Math.abs(q.z) < 1e-6 && Math.abs(Math.abs((q.x - p.x) * d.x + (q.y - p.y) * d.y) - Math.hypot(q.x - p.x, q.y - p.y)) < 1e-6 && Math.hypot(q.x - p.x, q.y - p.y) > 1;
});
// Arête courte du rectangle (perpendiculaire au mur), la plus proche du départ du mur : le guide tiré de 1 m vers
// l'intérieur traverse tout le dessin.
const courtes = Object.values(mm.racine.aretes).filter((ar) => {
  const p = mm.racine.sommets[ar.a].position;
  const q = mm.racine.sommets[ar.b].position;
  return Math.abs(p.z) < 1e-6 && Math.abs(q.z) < 1e-6 && Math.abs((q.x - p.x) * d.x + (q.y - p.y) * d.y) < 1e-6 && Math.hypot(q.x - p.x, q.y - p.y) > 0.5;
});
const le = (ar) => { const p = mm.racine.sommets[ar.a].position; return (p.x - a0.x) * d.x + (p.y - a0.y) * d.y; };
const areteCourte = courtes.sort((u, v) => le(u) - le(v))[0];
let bMetre = page.locator('.planche-outils [data-planche-outil="metre"]');
if ((await bMetre.count()) !== 1) {
  await page.locator("[data-planche-plus]").click();
  await page.waitForSelector("[data-planche-grille]");
  bMetre = page.locator('[data-planche-grille] [data-planche-outil="metre"]');
}
await bMetre.click();
await vue.focus();
{
  const p = mm.racine.sommets[areteCourte.a].position;
  const q = mm.racine.sommets[areteCourte.b].position;
  const m4 = await pointVisiblePlanche(page, { x: p.x + (q.x - p.x) * 0.5, y: p.y + (q.y - p.y) * 0.5, z: 0 });
  await page.mouse.move(m4.x, m4.y, { steps: 4 });
  await page.mouse.click(m4.x, m4.y);
  const loin = await pointVisiblePlanche(page, { x: (p.x + q.x) / 2 + d.x * 1.5, y: (p.y + q.y) / 2 + d.y * 1.5, z: 0 });
  await page.mouse.move(loin.x, loin.y, { steps: 6 });
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
}
await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.guides ?? {}).length === k + 1, g0);
const guide = Object.values((await modele()).annotations.guides).find((g) => g.genre !== "point");
check("Mètre : guide perpendiculaire au mur", !!guide && guide.genre === "ligne" && Math.abs(guide.direction.x * d.x + guide.direction.y * d.y) < 1e-6, JSON.stringify(guide?.direction));
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.evaluate((id) => window.fadiPlanche.choisir([id]), guide.id);
await ouvrirPanneau("info-entite");
const champFile = info.locator("[data-planche-info-file]");
await champFile.waitFor();
await champFile.fill("A");
await champFile.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.guides[id].nom === "A", guide.id);
check("Info entité : le guide reçoit le nom de file « A »", true);
await info.screenshot({ path: `${OUT}/2-nom-file.png` });
await page.evaluate(() => window.fadiPlanche.choisir([]));

// --- Deux cotes du modèle (outil Cotation) ---------------------------------------------------------------------------------
const nbCotes = async () => Object.keys((await modele()).annotations?.cotes ?? {}).length;
let bCote = page.locator('.planche-outils [data-planche-outil="cotation"]');
if ((await bCote.count()) !== 1) {
  await page.locator("[data-planche-plus]").click();
  await page.waitForSelector("[data-planche-grille]");
  bCote = page.locator('[data-planche-grille] [data-planche-outil="cotation"]');
}
await bCote.click();
await vue.focus();
{
  const p = mm.racine.sommets[areteBas.a].position;
  const q = mm.racine.sommets[areteBas.b].position;
  await cliquer(p);
  await cliquer(q);
  await cliquer({ x: (p.x + q.x) / 2 - n.x * 3, y: (p.y + q.y) / 2 - n.y * 3, z: 0 });
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cotes ?? {}).length === 1);
  await cliquer(p);
  await cliquer({ x: p.x, y: p.y, z: 2.5 });
  await cliquer({ x: p.x - d.x * 1.5, y: p.y - d.y * 1.5, z: 1.2 });
}
await page.waitForTimeout(300);
check("deux cotes du modèle posées", (await nbCotes()) === 2, String(await nbCotes()));
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await page.evaluate(() => window.fadiPlanche.choisir([]));

// --- Feuille, fenêtre de dessus à 1:50 -------------------------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("50");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 50);
const fen = async () => Object.values((await modele()).annotations.feuilles)[0].fenetres[0];
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const annotations = panneau.locator("[data-planche-annotations]");
await annotations.waitFor();
const puce = (k) => annotations.locator(`[data-planche-annotation='${k}']`);
check("quatre puces d'annotations (repères, baies, escaliers, files), repères actifs par défaut", (await annotations.locator("[data-planche-annotation]").count()) === 4 && (await puce("reperes").getAttribute("aria-pressed")) === "true" && (await puce("baies").getAttribute("aria-pressed")) === "false");
let svg = await apercu();
check("sans réglage : aucune étiquette de baie", !svg.includes("M1 · "));

// Étiquettes de baies (063).
await puce("baies").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etiquettesBaies === true);
svg = await apercu();
check("étiquette de la fenêtre : « M1 · 120×135 » et allège 0,95", svg.includes("M1 · 120×135") && svg.includes("allège 0,95"), svg.match(/M1 · [^<]*/)?.[0]);

// Escaliers en plan (190).
await puce("escaliers").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].escaliersPlan === true);
svg = await apercu();
check("escalier en plan : numéros 1 et 16 de la ligne de foulée", svg.includes(">1<") && svg.includes(">16<"));
const fleche = panneau.locator(`[data-planche-escalier-fleche$=':${escalier.id}']`);
await fleche.waitFor();
check("flèche de montée offerte sur l'aperçu", (await fleche.getAttribute("data-planche-escalier-sens")) === "montee");
const pasInv = await pas();
await fleche.dispatchEvent("click");
await page.waitForFunction((id) => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].escaliersInverses ?? []).includes(id), escalier.id);
check("un clic sur la flèche inverse le sens, en un pas, pour cette fenêtre seule", (await pas()) === pasInv + 1 && (await panneau.locator(`[data-planche-escalier-fleche$=':${escalier.id}']`).getAttribute("data-planche-escalier-sens")) === "descente");

// Files de trame (197).
await puce("files").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].filesTrame === true);
svg = await apercu();
check("file « A » bullée sur la vue, tableau des files : 1 file", svg.includes(">A<") && (await panneau.locator("[data-planche-files='1']").count()) === 1, JSON.stringify({ bulle: svg.includes(">A<"), files: await panneau.locator("[data-planche-files]").getAttribute("data-planche-files").catch(() => null), guide: (await modele()).annotations.guides[guide.id] }));

// Repères de coupe retirés de la fenêtre.
await puce("reperes").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].reperesCoupe === false);
check("repères de coupe retirés pour cette fenêtre", (await puce("reperes").getAttribute("aria-pressed")) === "false");
await annotations.screenshot({ path: `${OUT}/3-annotations.png` });
const loupe = await context.newPage();
loupe.on("filechooser", () => {});
{
  const src = await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src");
  await loupe.setViewportSize({ width: 1400, height: 900 });
  await loupe.setContent(`<body style="margin:0;background:#fff"><img id="f" src="${src}" style="width:2400px;display:block"></body>`);
  await loupe.locator("#f").evaluate((i) => i.decode());
  await loupe.screenshot({ path: `${OUT}/4-feuille.png`, clip: { x: 40, y: 40, width: 1400, height: 900 } });
}

// --- Police, hauteur, alignement (186) -------------------------------------------------------------------------------------
const [c1, c2] = Object.keys((await modele()).annotations.cotes);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), c1);
await ouvrirPanneau("info-entite");
const style = info.locator("[data-planche-info-style]");
await style.waitFor();
await style.locator("[data-planche-info-police]").selectOption("serif");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.cotes[id].police === "serif", c1);
check("police « Avec empattement » posée sur une cote", true);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [c1, c2]);
await info.locator("[data-planche-info-style='2']").waitFor();
check("deux cotes choisies : police mixte affichée « — »", (await style.locator("[data-planche-info-police]").inputValue()) === "mixte" && ((await style.locator("[data-planche-info-police] option[value='mixte']").textContent()) ?? "") === "—");
const pasStyle = await pas();
await style.locator("[data-planche-info-hauteur-texte]").selectOption("3.5");
await page.waitForFunction((ids) => ids.every((id) => window.fadiPlanche.modele().annotations.cotes[id].hauteurTexte === 3.5), [c1, c2]);
check("hauteur 3,5 mm pour les deux cotes, en un pas", (await pas()) === pasStyle + 1);
await style.locator("[data-planche-info-alignement]").selectOption("gauche");
await page.waitForFunction((ids) => ids.every((id) => window.fadiPlanche.modele().annotations.cotes[id].alignement === "gauche"), [c1, c2]);
await info.screenshot({ path: `${OUT}/5-style-texte.png` });
if ((await panneau.count()) === 0) {
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit1");
  await panneau.waitFor();
}
svg = await apercu();
check("feuille : la cote reprise suit la police (empattement) et la hauteur 3,5", /font-family="Times[^"]*" font-size="3\.5"/.test(svg));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Annotations des vues » (D4b) : tout est vert.");
