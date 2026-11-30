/**
 * Recette « Réduire le maillage » de la Planche (cas 4 du catalogue des extensions, lot C1, suite point 4 : D3-F15b-001 ;
 * maquettes `cas-4/maquettes/c1-suite-4a-reduire.png` et `c1-suite-4b-refus.png` ; « Ok » de Roch sur 18a et 18c) :
 * - une statue OBJ (sphère de 2 304 triangles sur un socle) importée, sélectionnée ;
 * - la commande (Ctrl+Maj+Espace, Maj+I, R) ouvre le panneau ; aperçu calculé hors du fil principal : faces avant / après,
 *   écart réel, arêtes vives du socle (12) gardées ;
 * - 5 % des faces avec 1 mm admis : refusé (écart en rouge, « Réduire » grisé, refus dit) ;
 * - 40 % avec 30 mm admis : « Réduire » en un pas, faces réduites, nom gardé ; Annuler revient ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reduire-maillage node apps/web/e2e/planche-reduire-maillage.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reduire-maillage";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Statue : sphère UV (48 × 24, rayon 1 m, centre à 2 m) posée sur un socle de 3 × 3 × 0,5 m, en OBJ (valeurs de recette). */
function statueObj() {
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
      idx[j].push(sommet(Math.sin(ph) * Math.cos(th), Math.sin(ph) * Math.sin(th), 2 + Math.cos(ph)));
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = idx[j][i], b = idx[j][(i + 1) % nu], d = idx[j + 1][i], e = idx[j + 1][(i + 1) % nu];
      if (j > 0) l.push(`f ${a} ${d} ${b}`);
      if (j < nv - 1) l.push(`f ${b} ${d} ${e}`);
    }
  const c = [];
  for (const z of [0, 0.5]) for (const [x, y] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) c.push(sommet(x, y, z));
  const q = (a, b, cc, d) => l.push(`f ${a} ${b} ${cc}`, `f ${a} ${cc} ${d}`);
  q(c[0], c[3], c[2], c[1]);
  q(c[4], c[5], c[6], c[7]);
  q(c[0], c[1], c[5], c[4]);
  q(c[1], c[2], c[6], c[5]);
  q(c[2], c[3], c[7], c[6]);
  q(c[3], c[0], c[4], c[7]);
  return Buffer.from(l.join("\n") + "\n");
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Interception du sélecteur de fichier active dès la création de la page (sinon, sous charge, le sélecteur peut partir
// avant que Playwright l'intercepte : rouge de main 5713a28, #606).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `reduire-${Date.now()}@example.com`, "planche-reduire-maillage-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-reduire]");

// --- Import de la statue ---------------------------------------------------------------------------------------------
await page.locator("[data-planche-menu-ouvrir]").click();
if (!(await page.locator("[data-planche-importer='obj']").isVisible().catch(() => false))) await page.locator("[data-planche-menu-item='importer']").click();
const choix = page.waitForEvent("filechooser");
await page.locator("[data-planche-importer='obj']").click();
await (await choix).setFiles({ name: "statue.obj", mimeType: "text/plain", buffer: statueObj() });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1 && !document.querySelector("[data-planche-import-cours]"), null, { timeout: 120000 });
const m0 = await modele();
const occ = Object.keys(m0.racine.occurrences)[0];
const defId = m0.racine.occurrences[occ].definition;
const facesAvant = Object.keys(m0.definitions[defId].contenu.faces).length;
const nomAvant = m0.definitions[defId].nom;
check("statue importée : un objet", !!occ && facesAvant > 1000, `${facesAvant} faces`);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [occ]);

// --- Commande : Ctrl+Maj+Espace, Maj+I, R ----------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
await page.locator("[data-planche-deux-temps-commande='reduire-maillage']").waitFor();
await page.keyboard.press("r");
await panneau.waitFor();
check("la commande ouvre le panneau « Réduire le maillage »", (await page.evaluate(() => window.fadiPlanche.panneau())) === "reduire-maillage");
const saisir = async (cle, texte) => {
  const champ = panneau.locator(`[data-planche-reduire-saisie='${cle}']`);
  await champ.fill(texte);
};
const valeur = (ligne, col) => panneau.locator(`[data-planche-reduire-ligne='${ligne}'] td`).nth(col).getAttribute("data-valeur");
check("réglages de départ : 20 %, 5 mm, 30°", (await panneau.locator("[data-planche-reduire-saisie='part']").inputValue()) === "20" && (await panneau.locator("[data-planche-reduire-saisie='ecart']").inputValue()) === "5" && (await panneau.locator("[data-planche-reduire-saisie='angle']").inputValue()) === "30");
// Statue de recette grossière (2 316 triangles) : 40 % des faces avec 30 mm admis.
await saisir("part", "40");
await saisir("ecart", "30");
await page.waitForSelector("[data-planche-reduire='pret']", { timeout: 20000 });
const fa = Number(await valeur("faces", 1));
const fp = Number(await valeur("faces", 2));
const ecart = Number(await valeur("ecart", 2));
check("aperçu 40 % / 30 mm : faces avant et après, écart mesuré sous 30 mm", fa === facesAvant && fp > 0 && fp < facesAvant * 0.7 && ecart > 0 && ecart <= 30, `${fa} → ${fp}, ${ecart.toFixed(2)} mm`);
const vives = await panneau.locator("[data-planche-reduire-ligne='vives'] td").nth(1).textContent();
const gardees = await valeur("vives", 2);
check("arêtes vives du socle : 12, toutes gardées", vives === "12" && gardees === "12", `${vives} / ${gardees}`);
check("note : groupe, seul cet objet change", /Groupe/.test((await panneau.locator("[data-planche-reduire-note]").textContent()) ?? ""));
check("aperçu : rien n'est modifié", (await pas()) === 1 && Object.keys((await modele()).definitions[defId].contenu.faces).length === facesAvant);
await page.screenshot({ path: `${OUT}/reduire-apercu.png` });

// --- Refus : 5 % des faces, 1 mm admis (18c) --------------------------------------------------------------------------
await saisir("part", "5");
await saisir("ecart", "1");
await page.waitForSelector("[data-planche-reduire='refuse'] [data-planche-reduire-erreur]", { timeout: 20000 });
const erreur = (await panneau.locator("[data-planche-reduire-erreur]").textContent()) ?? "";
check("5 % / 1 mm : refusé, écart en rouge, « Réduire » grisé", /au-delà de l'écart maximal admis \(1,0 mm\)/.test(erreur) && (await panneau.locator("[data-planche-reduire-valider]").isDisabled()) && (await panneau.locator("[data-planche-reduire-ligne='ecart'] td.planche-scinder-alerte").count()) === 1, erreur);
await page.screenshot({ path: `${OUT}/reduire-refus.png` });

// --- Réduire : 40 %, 30 mm admis --------------------------------------------------------------------------------------
await saisir("part", "40");
await saisir("ecart", "30");
await page.waitForSelector("[data-planche-reduire='pret']", { timeout: 20000 });
const apres = Number(await valeur("faces", 2));
await panneau.locator("[data-planche-reduire-valider]").click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 2);
const m1 = await modele();
const def1 = m1.definitions[m1.racine.occurrences[occ]?.definition];
check("Réduire : un pas, faces réduites, nom gardé, panneau fermé", !!def1 && Object.keys(def1.contenu.faces).length === apres && apres < facesAvant && def1.nom === nomAvant && (await page.evaluate(() => window.fadiPlanche.panneau())) === null, `${facesAvant} → ${apres}`);
await page.screenshot({ path: `${OUT}/reduire-fait.png` });
await vue.focus();
await page.keyboard.press("Control+Z");
await page.waitForFunction(() => window.fadiPlanche.pas() === 1);
check("Annuler : la statue revient entière", Object.keys((await modele()).definitions[defId].contenu.faces).length === facesAvant);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette réduire le maillage : tout est vert.");
