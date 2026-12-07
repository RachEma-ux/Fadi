/**
 * Recette « Congé et chanfrein » de la Planche (cas 4, lot C1, suite point 6 : D2-F1-001, D1-F2-035 ; maquettes
 * `cas-4/maquettes/c1-suite-6a-conge.png` et `c1-suite-6b-conge-2d.png`, point 43 validé le 29.11.2026) :
 * - socle 4 × 3 × 1 m en géométrie libre ; les 4 arêtes du dessus choisies, Ctrl+Maj+Espace, Maj+Q, W ouvre le panneau :
 *   une chaîne fermée, 4 coins à deux arêtes en onglet, 24 nouvelles faces (4 bandes de 6), aperçu bleu, rien modifié ;
 * - « + » dans la vue : 7 segments ; Ctrl + molette : 6 ; rayon trop grand : refusé, arêtes en rouge, « Appliquer » grisé ;
 * - Entrée applique en un pas (30 faces, forme fermée), Ctrl+Z revient ;
 * - coin de trois arêtes en onglet (24 faces) puis arrondi (triangle sphérique) ; chanfrein d'une arête (7 faces) ;
 * - 2D : rectangle 4 × 3, rayon 0,50, quatre angles arrondis en un pas ; rayon 2,00 : deux angles refusés, dits, en rouge ;
 * - Échap ferme le panneau ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-conge node apps/web/e2e/planche-conge.mjs
 */
import { isDeepStrictEqual } from "node:util";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-conge";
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
await inscrireDansLaPage(page, `conge-${Date.now()}@example.com`, "planche-conge-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const panneau = racine.locator("[data-planche-conge]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
const apercu = () => page.evaluate(() => window.fadiPlanche.apercuConge());
const message = () => page.locator("[data-planche-etat]").first().textContent().then((t) => t ?? "");
const nbFaces = async () => Object.keys((await modele()).racine.faces).length;
const toile = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => {
  const b = await toile();
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return { x: b.x + e.x, y: b.y + e.y };
};
const survoler = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  return e;
};
const cliquer = async (q) => {
  const e = await survoler(q);
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(40);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
};
/** Arêtes de la racine dont les deux bouts vérifient `filtre` (évalué dans la page). */
const aretesOu = (filtre) =>
  page.evaluate((src) => {
    const f = new Function("p", `return ${src}`);
    const c = window.fadiPlanche.modele().racine;
    return Object.values(c.aretes)
      .filter((a) => f(c.sommets[a.a].position) && f(c.sommets[a.b].position))
      .map((a) => a.id);
  }, filtre);
const facesOu = (filtre) =>
  page.evaluate((src) => {
    const f = new Function("p", `return ${src}`);
    const c = window.fadiPlanche.modele().racine;
    return Object.values(c.faces)
      .filter((x) => x.exterieur.every((s) => f(c.sommets[s].position)))
      .map((x) => x.id);
  }, filtre);
/** Chaque arête de la racine bordée par 0 ou 2 faces (aucune arête de bord ouverte créée). */
const formeFermee = () =>
  page.evaluate(() => {
    const c = window.fadiPlanche.modele().racine;
    const u = new Map();
    for (const f of Object.values(c.faces)) for (const b of [f.exterieur, ...f.trous]) for (let i = 0; i < b.length; i++) {
      const k = [b[i], b[(i + 1) % b.length]].sort().join("|");
      u.set(k, (u.get(k) ?? 0) + 1);
    }
    return Object.values(c.aretes).filter((a) => u.get([a.a, a.b].sort().join("|")) !== 2).length;
  });
const ouvrir = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press("Shift+Q");
  await page.waitForTimeout(80);
  await page.keyboard.press("w");
  await panneau.first().waitFor({ timeout: 5000 });
};
const attr = (sel, a) => racine.locator(sel).first().getAttribute(a);
const annulerTout = async (jusqua) => {
  for (let i = 0; i < 20 && (await pas()) > jusqua; i++) {
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(80);
  }
};

// --- Socle 4 × 3 × 1 en géométrie libre --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 2, y: 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 0 });
await saisir("1");
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press(" ");
check("socle 4 × 3 × 1 dessiné (6 faces, forme fermée)", (await nbFaces()) === 6 && (await formeFermee()) === 0, String(await nbFaces()));
const pas0 = await pas();
const socleIntact = await modele();
await page.locator("[data-planche-cadrer]").first().click();
await page.waitForTimeout(300);

// --- Quatre arêtes du dessus --------------------------------------------------------------------------------------------
const dessus = await aretesOu("Math.abs(p.z - 1) < 1e-6");
check("quatre arêtes du dessus", dessus.length === 4, String(dessus.length));
await choisir(dessus);
await ouvrir();
await page.waitForFunction(() => document.querySelector("[data-planche-conge]")?.getAttribute("data-planche-conge") === "3d");
check("Maj+Q, W : panneau 3D, rayon 0,12, 6 segments", (await attr("[data-planche-conge-saisie='rayon']", "value")) === "0,12" && (await attr("[data-planche-conge-segments]", "data-planche-conge-segments")) === "6");
check("une chaîne fermée de 4 arêtes", (await attr("[data-planche-conge-choisies]", "data-chaine")) === "fermee" && (await attr("[data-planche-conge-choisies]", "data-planche-conge-choisies")) === "4");
check("4 coins à deux arêtes en onglet, aucun à trois", (await attr("[data-planche-conge-coins]", "data-deux")) === "4" && (await attr("[data-planche-conge-coins]", "data-planche-conge-coins")) === "0");
check("24 nouvelles faces (4 bandes de 6)", (await attr("[data-planche-conge-nouvelles]", "data-planche-conge-nouvelles")) === "24");
check("aperçu bleu : 24 facettes, rien de rouge", (await apercu())?.bleu === 24 && (await apercu())?.rouge === 0, JSON.stringify(await apercu()));
check("rien n'est modifié par l'aperçu", (await pas()) === pas0 && isDeepStrictEqual(await modele(), socleIntact));
check("message d'aperçu", /Aperçu : congé de 0,12 m sur 4 arêtes \(6 segments/.test(await message()), await message());
await page.screenshot({ path: `${OUT}/01-apercu-dessus.png` });

// --- Segments dans la vue ------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("+");
await page.waitForTimeout(150);
check("« + » dans la vue : 7 segments, 28 nouvelles faces", (await attr("[data-planche-conge-segments]", "data-planche-conge-segments")) === "7" && (await attr("[data-planche-conge-nouvelles]", "data-planche-conge-nouvelles")) === "28");
const b = await toile();
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
await page.keyboard.down("Control");
await page.mouse.wheel(0, 120);
await page.keyboard.up("Control");
await page.waitForTimeout(150);
check("Ctrl + molette vers le bas : 6 segments", (await attr("[data-planche-conge-segments]", "data-planche-conge-segments")) === "6");

// --- Rayon qui ne tient pas ----------------------------------------------------------------------------------------------
await racine.locator("[data-planche-conge-saisie='rayon']").fill("1,2");
await page.waitForTimeout(200);
check("rayon 1,20 : refusé, dit, « Appliquer » grisé", (await racine.locator("[data-planche-conge-erreur]").count()) === 1 && (await racine.locator("[data-planche-conge-appliquer]").isDisabled()), await racine.locator("[data-planche-conge-erreur]").first().textContent().catch(() => ""));
check("arêtes refusées en rouge", ((await apercu())?.rouge ?? 0) > 0, JSON.stringify(await apercu()));
check("rayon refusé : modèle et historique intégralement inchangés", isDeepStrictEqual(await modele(), socleIntact) && (await pas()) === pas0);
await page.screenshot({ path: `${OUT}/02-refus.png` });
await racine.locator("[data-planche-conge-saisie='rayon']").fill("0,12");
await page.waitForTimeout(200);

// --- Entrée applique ------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(250);
check("Entrée : un pas, 30 faces, forme fermée", (await pas()) === pas0 + 1 && (await nbFaces()) === 30 && (await formeFermee()) === 0, `${await pas()} ${await nbFaces()} ${await formeFermee()}`);
check("message de fin", /Congé appliqué sur 4 arêtes : 24 nouvelles faces/.test(await message()), await message());
check("panneau refermé", (await panneau.count()) === 0);
await page.screenshot({ path: `${OUT}/03-applique.png` });
await annulerTout(pas0);
check("Ctrl+Z : retour exact au socle", isDeepStrictEqual(await modele(), socleIntact) && (await pas()) === pas0);

// --- Coin de trois arêtes : onglet puis arrondi ---------------------------------------------------------------------------
const coin = [...(await aretesOu("Math.abs(p.x - 4) < 1e-6 && Math.abs(p.y - 3) < 1e-6")), ...(await aretesOu("Math.abs(p.z - 1) < 1e-6 && Math.abs(p.x - 4) < 1e-6")), ...(await aretesOu("Math.abs(p.z - 1) < 1e-6 && Math.abs(p.y - 3) < 1e-6"))];
await choisir([...new Set(coin)]);
await ouvrir();
await racine.locator("[data-planche-conge-choix='coins-onglet']").click();
await page.waitForTimeout(150);
check("coin de trois arêtes : 1 coin à trois, 18 nouvelles faces en onglet", (await attr("[data-planche-conge-coins]", "data-planche-conge-coins")) === "1" && (await attr("[data-planche-conge-nouvelles]", "data-planche-conge-nouvelles")) === "18");
await racine.locator("[data-planche-conge-appliquer]").click();
await page.waitForTimeout(250);
check("onglet appliqué : 24 faces, forme fermée", (await nbFaces()) === 24 && (await formeFermee()) === 0, `${await nbFaces()} ${await formeFermee()}`);
await annulerTout(pas0);
await choisir([...new Set(coin)]);
await ouvrir();
await racine.locator("[data-planche-conge-choix='coins-arrondi']").click();
await page.waitForTimeout(150);
const nArrondi = Number(await attr("[data-planche-conge-nouvelles]", "data-planche-conge-nouvelles"));
check("coin arrondi : 18 facettes de bandes + 36 du triangle sphérique", nArrondi === 18 + 36, String(nArrondi));
await racine.locator("[data-planche-conge-appliquer]").click();
await page.waitForTimeout(250);
check("raccord arrondi : arêtes réellement adoucies dans le modèle", Object.values((await modele()).racine.aretes).some((a) => a.adoucie));
check("arrondi appliqué : forme fermée", (await nbFaces()) === 6 + 54 && (await formeFermee()) === 0, `${await nbFaces()} ${await formeFermee()}`);
await page.screenshot({ path: `${OUT}/04-coin-arrondi.png` });
await annulerTout(pas0);

// --- Chanfrein d'une arête ---------------------------------------------------------------------------------------------------
const avant = await aretesOu("Math.abs(p.z - 1) < 1e-6 && Math.abs(p.y) < 1e-6");
await choisir(avant);
await ouvrir();
await racine.locator("[data-planche-conge-choix='genre-chanfrein']").click();
await racine.locator("[data-planche-conge-saisie='d1']").fill("0,2");
await racine.locator("[data-planche-conge-saisie='d2']").fill("0,3");
await page.waitForTimeout(150);
check("chanfrein : distances dissymétriques affichées", (await racine.locator("[data-planche-conge-saisie='d1']").inputValue()) === "0,2" && (await racine.locator("[data-planche-conge-saisie='d2']").inputValue()) === "0,3");
check("chanfrein : 1 nouvelle face", (await attr("[data-planche-conge-nouvelles]", "data-planche-conge-nouvelles")) === "1");
await racine.locator("[data-planche-conge-appliquer]").click();
await page.waitForTimeout(250);
check("chanfrein appliqué : 7 faces, forme fermée", (await nbFaces()) === 7 && (await formeFermee()) === 0);
await annulerTout(pas0);

// --- 2D : rectangle 4 × 3 au sol ---------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
// Recul de la caméra (molette), puis coin du rectangle choisi là où ses quatre sommets sont visibles (loin du socle).
{
  const b0 = await toile();
  await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(80);
  }
}
let x0 = null;
let y0 = null;
{
  const b = await toile();
  for (const [x, y] of [[-6, 0], [0, -5], [6, 0], [0, 5], [-6, -5], [6, -5], [-3, -4], [5, 4]]) {
    const pts = await Promise.all([[x, y], [x + 4, y], [x + 4, y + 3], [x, y + 3]].map(([u, w]) => page.evaluate((q) => window.fadiPlanche.versEcran(q), { x: u, y: w, z: 0 })));
    if (pts.every((e) => e && e.x > 80 && e.y > 40 && e.x < b.width - 260 && e.y < b.height - 40)) {
      x0 = x;
      y0 = y;
      break;
    }
  }
}
check("place libre et visible pour le rectangle", x0 !== null, `${x0} ${y0}`);
await page.keyboard.press("r");
await cliquer({ x: x0, y: y0, z: 0 });
await survoler({ x: x0 + 2, y: y0 + 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press(" ");
const plan = await facesOu(`p.x >= ${x0} - 0.05 && p.x <= ${x0 + 4} + 0.05 && p.y >= ${y0} - 0.05 && p.y <= ${y0 + 3} + 0.05 && Math.abs(p.z) < 1e-6 && !(p.x >= -1e-6 && p.x <= 4 + 1e-6 && p.y >= -1e-6 && p.y <= 3 + 1e-6)`);
check("rectangle 4 × 3 au sol", plan.length === 1);
await choisir(plan);
await ouvrir();
await page.waitForFunction(() => document.querySelector("[data-planche-conge]")?.getAttribute("data-planche-conge") === "2d");
await racine.locator("[data-planche-conge-choix='genre-conge']").click();
await racine.locator("[data-planche-conge-saisie='rayon']").fill("0,5");
await page.waitForTimeout(200);
check("2D : quatre angles de 90°, arrondis", (await attr("[data-planche-conge-angle]", "data-planche-conge-angle")) === "A,B,C,D" && (await attr("[data-planche-conge-angle]", "data-etat")) === "ok");
check("2D : aperçu bleu de 4 arcs", (await apercu())?.bleu === 4, JSON.stringify(await apercu()));
await racine.locator("[data-planche-conge-saisie='rayon']").fill("2");
await page.waitForTimeout(200);
check("2D, rayon 2,00 : deux angles refusés, dits, en rouge", (await racine.locator("[data-planche-conge-angle][data-etat='ne-tient-pas']").count()) === 1 && (await racine.locator("[data-planche-conge-erreur]").count()) === 1 && (await apercu())?.rouge === 2, JSON.stringify(await apercu()));
await page.locator("[data-planche-cadrer]").first().click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/05-2d-refus.png` });
await racine.locator("[data-planche-conge-saisie='rayon']").fill("0,5");
await page.waitForTimeout(200);
const pas2 = await pas();
await racine.locator("[data-planche-conge-appliquer]").click();
await page.waitForTimeout(250);
const arcs = Object.values((await modele()).racine.courbes).filter((k) => k.genre === "arc").length;
check("2D appliqué : un pas, 4 arcs, la face reste", (await pas()) === pas2 + 1 && arcs === 4 && (await facesOu(`p.x >= ${x0} - 0.05 && p.x <= ${x0 + 4} + 0.05 && p.y >= ${y0} - 0.05 && p.y <= ${y0 + 3} + 0.05 && Math.abs(p.z) < 1e-6 && !(p.x >= -1e-6 && p.x <= 4 + 1e-6 && p.y >= -1e-6 && p.y <= 3 + 1e-6)`)).length === 1, `${arcs}`);
await page.screenshot({ path: `${OUT}/06-2d-applique.png` });

// --- Échap ferme ----------------------------------------------------------------------------------------------------------------
await choisir(await facesOu(`p.x >= ${x0} - 0.05 && p.x <= ${x0 + 4} + 0.05 && p.y >= ${y0} - 0.05 && p.y <= ${y0 + 3} + 0.05 && Math.abs(p.z) < 1e-6 && !(p.x >= -1e-6 && p.x <= 4 + 1e-6 && p.y >= -1e-6 && p.y <= 3 + 1e-6)`));
await ouvrir();
await vue.focus();
await page.keyboard.press("Escape");
await page.waitForTimeout(150);
check("Échap ferme le panneau sans rien modifier", (await panneau.count()) === 0 && (await pas()) === pas2 + 1);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));

await browser.close();
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Recette congé et chanfrein : tout est vert.");
process.exit(echecs ? 1 : 0);
