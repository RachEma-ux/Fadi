/**
 * Recette de la famille F06 Réparation et nettoyage (lot R de la feuille de route, missions M2, M3, M4) : trois parcours
 * de bout en bout, enchaînés dans le même dessin, sans maquette (aucun écran nouveau).
 * - M2, fusion de volumes poussés-tirés à part : deux boîtes de 1 m, chacune tracée à la Ligne, poussée de 1 m et
 *   groupée à part, côte à côte ; les deux groupes sélectionnés, Ctrl+Maj+F6 ouvre « Préparer un fond DAO » sur l'aperçu
 *   (la face commune, intérieure), Fusionner en un pas : un seul objet, solide fermé de 2 m³ ; Ctrl+Z revient aux deux groupes ;
 * - M4, réparation d'un import ouvert : une boîte OBJ sans dessus importée (sélecteur de fichier intercepté dès la
 *   création de la page, #606) ; Ctrl+Maj+Espace, Maj+I, O : 1 trou de 4 arêtes ; « Réparer le solide » en un pas, le
 *   relevé ne compte plus d'objet non solide ;
 * - M3, réduction d'un objet relevé lourd : une sphère OBJ importée ; Ctrl+Maj+Espace, Maj+I, W la classe en tête des
 *   objets les plus lourds ; un toucher la sélectionne, « Réduire le maillage » ouvre le panneau du cas 4 sur elle ;
 *   Réduire en un pas : le classement redescend ; Ctrl+Z la rend entière ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f06-recette node apps/web/e2e/planche-f06-recette.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f06-recette";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Boîte de 1 m sans face du dessus, en OBJ (5 quadrilatères ; valeurs de recette). */
function boiteOuverteObj() {
  const v = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([x, y, z]) => `v ${x + 5} ${y} ${z}`);
  const f = ["f 1 4 3 2", "f 1 2 6 5", "f 2 3 7 6", "f 3 4 8 7", "f 4 1 5 8"];
  return Buffer.from([...v, ...f].join("\n") + "\n");
}

/** Sphère UV (48 × 24, rayon 1 m, centre en (10 ; 0 ; 1)), en OBJ (valeurs de recette). */
function sphereObj() {
  const l = [];
  const nu = 48;
  const nv = 24;
  let n = 0;
  const sommet = (x, y, z) => (l.push(`v ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`), ++n);
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    idx.push([]);
    for (let i = 0; i < nu; i++) {
      if ((j === 0 || j === nv) && i > 0) {
        idx[j].push(idx[j][0]);
        continue;
      }
      const th = (2 * Math.PI * i) / nu;
      const ph = (Math.PI * j) / nv;
      idx[j].push(sommet(10 + Math.sin(ph) * Math.cos(th), Math.sin(ph) * Math.sin(th), 1 + Math.cos(ph)));
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = idx[j][i], b = idx[j][(i + 1) % nu], d = idx[j + 1][i], e = idx[j + 1][(i + 1) % nu];
      if (j > 0) l.push(`f ${a} ${d} ${b}`);
      if (j < nv - 1) l.push(`f ${b} ${d} ${e}`);
    }
  return Buffer.from(l.join("\n") + "\n");
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Sélecteur de fichier intercepté dès la création de la page (consigne de la veille, #606).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `f06-recette-${Date.now()}@example.com`, "planche-f06-recette-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-panneau='controle']");
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
};
const ecran = (p) => pointVisiblePlanche(page, p);
const survoler = async (p) => {
  const e = await ecran(p);
  await page.mouse.move(e.x, e.y, { steps: 4 });
};
const occurrences = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences));
const facesLibres = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
const porte = async (lettre) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+I");
  await page.keyboard.press(lettre);
};

// --- Extension « Contrôle et nettoyage » ---------------------------------------------------------------------------------
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// === M2 : deux volumes poussés-tirés à part, fusionnés ===================================================================
const boiteGroupee = async (x) => {
  const avant = (await occurrences()).length;
  await vue.focus();
  await page.keyboard.press("l");
  await survoler({ x: x + 0.5, y: 0.5, z: 0 });
  for (const p of [`[${x};0;0]`, `[${x + 1};0;0]`, `[${x + 1};1;0]`, `[${x};1;0]`, `[${x};0;0]`]) await saisir(p);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await page.keyboard.press("p");
  const c = await ecran({ x: x + 0.5, y: 0.5, z: 0 });
  await page.mouse.move(c.x, c.y, { steps: 4 });
  await page.mouse.click(c.x, c.y);
  await page.mouse.move(c.x, c.y - 60, { steps: 6 });
  await saisir("1");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6, null, { timeout: 8000 });
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.evaluate(() => { const c = window.fadiPlanche.modele().racine; window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]); });
  await vue.focus();
  await page.keyboard.press("Control+g");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n + 1, avant);
};
await boiteGroupee(0);
await boiteGroupee(1);
const deux = await occurrences();
check("M2 : deux boîtes poussées-tirées et groupées à part, côte à côte", deux.length === 2 && (await facesLibres()) === 0, `${deux.length} objet(s)`);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), deux);
const pasM2 = await pas();
await vue.focus();
await page.keyboard.press("Control+Shift+F6");
const vueDao = panneau.locator("[data-planche-controle-vue='fond-dao']");
await vueDao.waitFor();
await page.waitForFunction(() => document.querySelector("[data-planche-volumes-selectionnes]")?.textContent?.trim() === "2");
const interieures = ((await vueDao.locator("[data-planche-volumes-interieures]").textContent()) ?? "").trim();
check("Ctrl+Maj+F6 : aperçu de la fusion, 2 objets choisis, la face commune relevée comme intérieure, rien n'est modifié", interieures === "1" && (await pas()) === pasM2, interieures);
await vue.focus();
await page.keyboard.press("Shift+Z");
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/1-fusion-apercu.png` });
await vueDao.locator("[data-planche-commande='fusionner-volumes']").first().click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pasM2);
const fusion = await page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  const ids = Object.keys(m.racine.occurrences);
  const c = m.definitions[m.racine.occurrences[ids[0]].definition].contenu;
  const zs = Object.values(c.sommets).map((s) => s.position.x);
  return { objets: ids.length, faces: Object.keys(c.faces).length, largeur: Math.max(...zs) - Math.min(...zs), selection: window.fadiPlanche.selection() };
});
check("Fusionner en un pas : un seul objet de 2 m de long, sélectionné, sans les faces intérieures", fusion.objets === 1 && Math.abs(fusion.largeur - 2) < 1e-9 && fusion.selection.length === 1 && fusion.faces < 12, JSON.stringify(fusion));
await porte("o");
await panneau.locator("[data-planche-solide-diagnostic]").waitFor();
const etatFusion = await panneau.locator("[data-planche-solide-diagnostic]").getAttribute("data-planche-solide-diagnostic");
check("le volume fusionné est un solide fermé (vue « Réparer le solide »)", etatFusion === "solide", etatFusion ?? "");
await page.screenshot({ path: `${OUT}/2-fusionne.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((p) => window.fadiPlanche.pas() === p, pasM2);
check("Ctrl+Z revient en un pas aux deux groupes", (await occurrences()).length === 2);
await vue.focus();
await page.keyboard.press("Control+y");
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pasM2);

// --- Import OBJ (menu Fichier) -------------------------------------------------------------------------------------------
const importer = async (nom, contenu) => {
  const avant = await occurrences();
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await page.locator("[data-planche-menu-ouvrir]").click();
  if (!(await page.locator("[data-planche-importer='obj']").isVisible().catch(() => false))) await page.locator("[data-planche-menu-item='importer']").click();
  const choix = page.waitForEvent("filechooser");
  await page.locator("[data-planche-importer='obj']").click();
  await (await choix).setFiles({ name: nom, mimeType: "text/plain", buffer: contenu });
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n + 1 && !document.querySelector("[data-planche-import-cours]"), avant.length, { timeout: 120000 });
  const id = (await occurrences()).find((o) => !avant.includes(o));
  await page.keyboard.press("Escape");
  return id;
};

// === M4 : un import ouvert réparé ========================================================================================
const ouvert = await importer("boite-ouverte.obj", boiteOuverteObj());
check("M4 : boîte OBJ sans dessus importée (un objet de 5 faces)", !!ouvert && (await page.evaluate((o) => { const m = window.fadiPlanche.modele(); return Object.keys(m.definitions[m.racine.occurrences[o].definition].contenu.faces).length; }, ouvert)) === 5);
await page.evaluate((o) => window.fadiPlanche.choisir([o]), ouvert);
await porte("o");
const vueSolide = panneau.locator("[data-planche-solide]");
await page.waitForFunction(() => document.querySelector("[data-planche-solide-diagnostic]")?.getAttribute("data-planche-solide-diagnostic") === "ouvert");
const trous = ((await vueSolide.locator("[data-planche-solide-compte='trous']").textContent()) ?? "").trim();
check("Maj+I, O sur l'import : 1 trou de 4 arêtes, « Après réparation : solide fermé »", trous === "1 trou(s) · 4 arêtes" && (await vueSolide.locator("[data-planche-solide-apres]").getAttribute("data-planche-solide-apres")) === "ferme", trous);
await page.screenshot({ path: `${OUT}/3-import-ouvert.png` });
const pasM4 = await pas();
await vueSolide.locator("[data-planche-commande='reparer-solide']").first().click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pasM4);
await page.waitForFunction(() => document.querySelector("[data-planche-solide-diagnostic]")?.getAttribute("data-planche-solide-diagnostic") === "solide");
const repare = await page.evaluate((o) => { const m = window.fadiPlanche.modele(); return Object.keys(m.definitions[m.racine.occurrences[o].definition].contenu.faces).length; }, ouvert);
check("« Réparer le solide » en un pas : 6 faces, le relevé ne compte plus d'objet non solide", repare === 6 && (await vueSolide.locator("[data-planche-controle-solides]").getAttribute("data-planche-controle-solides")) === "0", String(repare));
await page.screenshot({ path: `${OUT}/4-import-repare.png` });

// === M3 : un objet relevé lourd, réduit ==================================================================================
const sphere = await importer("sphere.obj", sphereObj());
const facesSphere = await page.evaluate((o) => { const m = window.fadiPlanche.modele(); return Object.keys(m.definitions[m.racine.occurrences[o].definition].contenu.faces).length; }, sphere);
check("M3 : sphère OBJ importée", !!sphere && facesSphere > 1000, `${facesSphere} faces`);
await porte("w");
const section = panneau.locator("[data-planche-lourds]");
await section.waitFor();
const premiere = section.locator("[data-planche-lourds-ligne]").first();
const textePremiere = ((await premiere.textContent()) ?? "").replace(/\s+/g, " ").trim();
check("Maj+I, W : la sphère importée en tête des objets les plus lourds", textePremiere.replace(/[^\d]/g, "").endsWith(String(facesSphere)), textePremiere);
await premiere.click();
await page.waitForFunction((o) => window.fadiPlanche.selection().length === 1 && window.fadiPlanche.selection()[0] === o, sphere);
check("un toucher sur la ligne sélectionne la sphère", true);
await page.screenshot({ path: `${OUT}/5-lourd-choisi.png` });
await section.locator("[data-planche-lourds-reduire]").click();
const reduire = page.locator("[data-planche-reduire]");
await reduire.waitFor();
await reduire.locator("[data-planche-reduire-saisie='part']").fill("30");
await reduire.locator("[data-planche-reduire-saisie='ecart']").fill("30");
await page.waitForSelector("[data-planche-reduire='pret']", { timeout: 20000 });
const pasM3 = await pas();
await reduire.locator("[data-planche-reduire-valider]").click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pasM3);
const reduite = await page.evaluate((o) => { const m = window.fadiPlanche.modele(); return Object.keys(m.definitions[m.racine.occurrences[o].definition].contenu.faces).length; }, sphere);
check("Réduire en un pas (30 % visés) : la sphère perd plus d'un tiers de ses faces", reduite < facesSphere * 0.6, `${facesSphere} → ${reduite}`);
await page.screenshot({ path: `${OUT}/6-reduit.png` });
await porte("w");
await section.waitFor();
const resume = ((await section.locator("[data-planche-lourds-resume]").textContent()) ?? "").trim();
const facesDessin = Number((resume.match(/· ([\d  ']+) faces dans le dessin/)?.[1] ?? "").replace(/[^\d]/g, ""));
check("le classement suit la réduction (faces du dessin recomptées)", facesDessin > 0 && facesDessin < facesSphere, resume);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((p) => window.fadiPlanche.pas() === p, pasM3);
const rendue = await page.evaluate((o) => { const m = window.fadiPlanche.modele(); return Object.keys(m.definitions[m.racine.occurrences[o].definition].contenu.faces).length; }, sphere);
check("Ctrl+Z rend la sphère entière", rendue === facesSphere, String(rendue));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette de la famille F06 : tous les contrôles passent.");
