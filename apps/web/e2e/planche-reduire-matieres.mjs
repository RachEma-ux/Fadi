/**
 * Recette « Réduire un objet à plusieurs matières » (famille F06 Réparation et nettoyage, lot 5 ; maquette
 * `analyses/familles/F06-Reparation/maquettes/f06-lot5a-matieres.png`, point 68) :
 * - une statue OBJ (sphère sur un socle) importée ; une matière « Bronze » créée et posée, objet ouvert, sur le dessus du
 *   socle : l'objet porte deux matières (la réduction du cas 4 le refusait) ;
 * - « Réduire le maillage » (Ctrl+Maj+Espace, Maj+I, R) : aperçu prêt, lignes « Matières » (2) et « Frontières de
 *   matières » (arêtes gardées) ;
 * - « Réduire » en un pas : le dessus du socle garde le Bronze, les autres faces restent sans matière ; Annuler revient ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reduire-matieres node apps/web/e2e/planche-reduire-matieres.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reduire-matieres";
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
// Sélecteur de fichier intercepté dès la création de la page (consigne de la veille, #606).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `reduire-matieres-${Date.now()}@example.com`, "planche-reduire-matieres-ci-123", BASE);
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
check("statue importée : un objet", !!occ && facesAvant > 1000, `${facesAvant} faces`);

// --- Matière « Bronze » posée, objet ouvert, sur le dessus du socle --------------------------------------------------------
await page.locator('[data-planche-panneau-icone="materiaux"]').click();
await page.waitForSelector("[data-planche-materiaux]");
await page.locator("[data-planche-materiau-nom]").fill("Bronze");
await page.locator("[data-planche-materiau-creer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.materiaux ?? {}).length === 1);
const bronze = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().annotations.materiaux)[0]);
await page.locator('[data-planche-panneau-icone="materiaux"]').click();
const dessus = await pointVisiblePlanche(page, { x: 1.2, y: -1.2, z: 0.5 });
await page.keyboard.press("Space");
await page.mouse.dblclick(dessus.x, dessus.y);
await page.waitForFunction((g) => window.fadiPlanche.dans() === g, occ);
await vue.focus();
await page.keyboard.press("b");
const d2 = await pointVisiblePlanche(page, { x: 1.2, y: -1.2, z: 0.5 });
await page.mouse.click(d2.x, d2.y);
await page.waitForFunction(({ d, b }) => Object.values(window.fadiPlanche.modele().definitions[d].contenu.faces).some((f) => f.materiauRecto === b), { d: defId, b: bronze });
const peintes = await page.evaluate(({ d, b }) => Object.values(window.fadiPlanche.modele().definitions[d].contenu.faces).filter((f) => f.materiauRecto === b).length, { d: defId, b: bronze });
check("objet ouvert, dessus du socle peint en Bronze : deux matières dans l'objet", peintes === 1, `${peintes} face(s)`);
await page.keyboard.press("Space");
await page.keyboard.press("Shift+Home");
await page.waitForFunction(() => window.fadiPlanche.dans() === undefined);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [occ]);

// --- Réduire le maillage : Ctrl+Maj+Espace, Maj+I, R -----------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
await page.locator("[data-planche-deux-temps-commande='reduire-maillage']").waitFor();
await page.keyboard.press("r");
await panneau.waitFor();
await panneau.locator("[data-planche-reduire-saisie='part']").fill("40");
await panneau.locator("[data-planche-reduire-saisie='ecart']").fill("30");
await page.waitForSelector("[data-planche-reduire='pret']", { timeout: 20000 });
const valeur = (ligne, col) => panneau.locator(`[data-planche-reduire-ligne='${ligne}'] td`).nth(col).getAttribute("data-valeur");
const texteMatieres = ((await panneau.locator("[data-planche-reduire-ligne='matieres'] td").nth(2).textContent()) ?? "").trim();
const frontieres = Number(await valeur("frontieres", 2));
check("aperçu prêt (plus de refus « matières ») : « Matières » 2, Bronze nommé", (await valeur("matieres", 2)) === "2" && texteMatieres === "2 · Bronze, matière par défaut" || texteMatieres === "2 · matière par défaut, Bronze", texteMatieres);
check("« Frontières de matières » : les 4 côtés du dessus du socle, gardés", frontieres === 4 && ((await panneau.locator("[data-planche-reduire-ligne='frontieres'] td").nth(2).textContent()) ?? "").includes("4 arêtes gardées"), String(frontieres));
check("aperçu : rien n'est modifié", (await pas()) === 3);
await page.screenshot({ path: `${OUT}/1-apercu-matieres.png` });
await panneau.screenshot({ path: `${OUT}/1-apercu-matieres-panneau.png` });

// --- Réduire : un pas, chaque matière gardée --------------------------------------------------------------------------
const apres = Number(await valeur("faces", 2));
await panneau.locator("[data-planche-reduire-valider]").click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 4);
const bilan = await page.evaluate(({ o, b }) => {
  const m = window.fadiPlanche.modele();
  const c = m.definitions[m.racine.occurrences[o].definition].contenu;
  const fs = Object.values(c.faces);
  const bz = fs.filter((f) => f.materiauRecto === b);
  const haut = bz.every((f) => f.exterieur.every((s) => Math.abs(c.sommets[s].position.z - 0.5) < 1e-9));
  return { faces: fs.length, bronze: bz.length, haut, autres: fs.filter((f) => f.materiauRecto && f.materiauRecto !== b).length };
}, { o: occ, b: bronze });
check("Réduire : un pas, faces réduites, le dessus du socle reste en Bronze, aucune autre matière", bilan.faces === apres && apres < facesAvant && bilan.bronze >= 1 && bilan.haut && bilan.autres === 0, JSON.stringify(bilan));
await page.screenshot({ path: `${OUT}/2-reduit.png` });
await vue.focus();
await page.keyboard.press("Control+Z");
await page.waitForFunction(() => window.fadiPlanche.pas() === 3);
check("Annuler : la statue revient entière", Object.keys((await modele()).definitions[defId].contenu.faces).length === facesAvant);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette réduire un objet à plusieurs matières : tous les contrôles passent.");
