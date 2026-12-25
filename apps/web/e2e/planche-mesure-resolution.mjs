/**
 * Recette de la famille F10, lot 1 (maquettes `analyses/familles/F10-Cotation-plans-2D/maquettes/f10-lot-1a`, `1b` et
 * `1c` ; point 30 validé le 29.11.2026) :
 * - Mètre en mode Mesure : survol d'un groupe → Mesures « Hors-tout 1,20 × 0,60 × 0,75 m », boîte et étiquettes ;
 *   bascule « Axes du modèle / Axes de l'objet » dans la vue, mémorisée ; clic : la mesure reste ; Échap l'efface ;
 *   survol d'une arête → « Longueur » ; rien n'entre dans l'historique ;
 * - Fonds calés, méthode « Résolution et échelle » : résolution lue dans le PNG (pHYs), échelle 1:100 saisie, Caler pose
 *   l'échelle seule (coin haut gauche en place), un pas ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-mesure-resolution node apps/web/e2e/planche-mesure-resolution.mjs
 */
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-mesure-resolution";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** PNG uni de l × h, avec un bloc pHYs (points par mètre) si `ppm` est donné. */
function png(l, h, ppm) {
  const crc = (b) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const bloc = (type, data) => {
    const t = Buffer.from(type);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(l, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const phys = Buffer.alloc(9);
  if (ppm) {
    phys.writeUInt32BE(ppm, 0);
    phys.writeUInt32BE(ppm, 4);
    phys[8] = 1;
  }
  const lignes = Buffer.alloc((l * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < l; x++) lignes.set([235, 232, 222 - (x % 40 === 0 ? 120 : 0)], y * (l * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", ihdr), ...(ppm ? [bloc("pHYs", phys)] : []), bloc("IDAT", deflateSync(lignes)), bloc("IEND", Buffer.alloc(0))]);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `mesure-${Date.now()}@example.com`, "planche-mesure-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const survoler = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.waitForTimeout(80);
  return e;
};
const cliquer = async (q) => {
  const e = await survoler(q);
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(80);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
};
const mesures = async () => ({ libelle: (await page.locator("label[for='planche-mesures']").textContent())?.trim() ?? "", valeur: await page.locator("[data-planche-mesures]").inputValue() });
const etiquettes = () => page.locator(".planche-etiquette-apercu").allTextContents();

// --- Bureau 1,20 × 0,60 × 0,75 groupé ---------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 1, y: 0.5, z: 0 });
await saisir("1.2;0.6");
await page.keyboard.press("p");
await cliquer({ x: 0.6, y: 0.3, z: 0 });
await saisir("0.75");
await page.keyboard.press(" ");
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+g");
await page.waitForTimeout(150);
await page.keyboard.press("Escape");
check("un groupe à la racine (bureau)", (await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length)) === 1);
// Une ligne libre de 1,50 m à côté du bureau, pour la mesure d'arête.
await vue.focus();
await page.keyboard.press("l");
await cliquer({ x: 1.6, y: 0, z: 0 });
await survoler({ x: 2.5, y: 0, z: 0 });
await saisir("1.5");
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
// Cadrer sur le tout pour que la visée soit franche.
await vue.focus();
await page.keyboard.press("Shift+z");
await page.waitForTimeout(300);

// --- Mètre, mode Mesure -------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("t");
check("T choisit le Mètre", (await page.evaluate(() => window.fadiPlanche.outil())) === "metre");
await page.keyboard.press("Control");
await page.keyboard.press("Control");
check("Ctrl, Ctrl : mode Mesure", (await page.evaluate(() => window.fadiPlanche.etatOutil()?.mode)) === "mesure");
check("bascule « Axes du modèle / Axes de l'objet » dans la vue, axes du modèle par défaut", (await page.locator("[data-planche-option='axes']").count()) === 1 && (await page.locator("[data-planche-option-valeur='axes:modele']").getAttribute("aria-pressed")) === "true");
const pas0 = await pas();
check("la ligne libre de 1,50 m est posée", (await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.aretes).length)) === 1);
await survoler({ x: 0.6, y: 0.3, z: 0.75 });
let m = await mesures();
check("survol du bureau : « Hors-tout 1,20 × 0,60 × 0,75 m »", m.libelle === "Hors-tout" && m.valeur === "1,20 × 0,60 × 0,75 m", JSON.stringify(m));
const et = await etiquettes();
check("trois étiquettes sur la boîte : 1,20 m, 0,60 m, 0,75 m", ["0,60 m", "0,75 m", "1,20 m"].every((x) => et.includes(x)), JSON.stringify(et));
await page.screenshot({ path: `${OUT}/1-mesure-survol.png` });
await cliquer({ x: 0.6, y: 0.3, z: 0.75 });
await survoler({ x: 4, y: 4, z: 0 });
m = await mesures();
check("clic : la mesure reste affichée en survolant le vide", m.libelle === "Hors-tout" && m.valeur === "1,20 × 0,60 × 0,75 m", JSON.stringify(m));
await page.keyboard.press("Escape");
await page.waitForTimeout(80);
m = await mesures();
check("Échap efface la mesure", m.libelle !== "Hors-tout" && (await etiquettes()).length === 0, JSON.stringify(m));
await page.locator("[data-planche-option-valeur='axes:objet']").click();
await page.waitForTimeout(80);
check("bascule « Axes de l'objet » mémorisée par l'appareil", (await page.evaluate(() => JSON.parse(localStorage.getItem("fadi.sandbox.prefs") ?? "{}").parametresOutil?.axesMesureMetre)) === "objet");
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press(" ");
await page.keyboard.press("t");
await page.keyboard.press("Control");
await page.keyboard.press("Control");
check("réactivé, le Mètre garde « Axes de l'objet »", (await page.locator("[data-planche-option-valeur='axes:objet']").getAttribute("aria-pressed")) === "true");
await page.locator("[data-planche-option-valeur='axes:modele']").click();
await vue.focus();
check("rien n'est entré dans l'historique", (await pas()) === pas0, `${await pas()} / ${pas0}`);

// Arête libre (posée à côté du bureau) : « Longueur ».
await page.keyboard.press("Escape");
await page.keyboard.press("t");
await page.keyboard.press("Control");
await page.keyboard.press("Control");
await survoler({ x: 2.3, y: 0, z: 0 });
m = await mesures();
check("survol d'une arête : « Longueur 1,50 m »", m.libelle === "Longueur" && m.valeur === "1,50 m", JSON.stringify(m));
await page.screenshot({ path: `${OUT}/2-mesure-arete.png` });
await page.keyboard.press("Escape");
await page.keyboard.press(" ");

// --- Fond calé par résolution et échelle -------------------------------------------------------------------------------
await vue.focus();
const choix = page.waitForEvent("filechooser");
await page.keyboard.press("Control+Alt+Shift+F3");
// 300 ppp = 11 811 points par mètre.
await (await choix).setFiles({ name: "plan-scan.png", mimeType: "image/png", buffer: png(1200, 900, 11811) });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.fonds ?? {}).length === 1);
let [f] = Object.values((await page.evaluate(() => window.fadiPlanche.modele())).annotations.fonds);
check("à l'import, la résolution du PNG est lue : 300 ppp", f.resolution?.lue === 300 && f.resolution?.ppp === 300, JSON.stringify(f.resolution));
await page.locator("[data-planche-fonds-methode='resolution']").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].methode === "resolution");
check("méthode « Résolution et échelle » : champ résolution 300, « lue dans le fichier »", (await page.locator("[data-planche-fonds-ppp]").inputValue()) === "300" && /lue dans le fichier/.test((await page.locator("[data-planche-fonds-resolution]").textContent()) ?? ""));
const coinAvant = { x: f.pose.x, y: f.pose.y };
await page.locator("[data-planche-fonds-echelle-dessin]").fill("100");
await page.locator("[data-planche-fonds-echelle-dessin]").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].resolution?.echelle === 100);
const texte = (await page.locator("[data-planche-fonds-resolution]").textContent()) ?? "";
check("un pixel vaut 8,47 mm ; taille réelle 10,16 × 7,62 m", /8,47 mm/.test(texte) && /10,16 × 7,62 m/.test(texte), texte);
await page.screenshot({ path: `${OUT}/3-calage-resolution.png` });
const pas1 = await pas();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+F4");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].cale);
[f] = Object.values((await page.evaluate(() => window.fadiPlanche.modele())).annotations.fonds);
check("Caler : échelle 25,4 mm ÷ 300 × 100 par pixel, coin haut gauche en place, un pas", Math.abs(f.pose.echelle - 0.0254 / 3) < 1e-9 && Math.abs(f.pose.x - coinAvant.x) < 1e-6 && Math.abs(f.pose.y - coinAvant.y) < 1e-6 && (await pas()) === pas1 + 1, JSON.stringify(f.pose));

check("aucune erreur JS", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette F10 lot 1 : tout est vert." : `Recette F10 lot 1 : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
