/**
 * Recette « Volume vers bâtiment » de la Planche (cas 4 du catalogue des extensions, lot C1, suite point 5a : D4-F5-023 ;
 * maquette `cas-4/maquettes/c1-suite-5a-volume.png`) :
 * - un volume d'esquisse OBJ (emprise 10 × 8 m tirée de 8,40 m) importé, sélectionné ;
 * - la commande (Ctrl+Maj+Espace, Maj+B, W) ouvre le panneau ; aperçu sans rien modifier : 3 étages R, R+1, R+2 aux
 *   altitudes 0,00 / 2,80 / 5,60, 4 murs chacun, 240 m² indicatifs ;
 * - réglage illisible : refusé, dit, « Créer » grisé ;
 * - « Créer » en un pas : 3 niveaux, 3 dalles, 12 murs rattachés, volume masqué ; Annuler revient ;
 * - nouvelle création avec une hauteur de 4,20 m et des dalles de 0,31 m explicitement saisies, contrôlées dans le modèle ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-volume-batiment node apps/web/e2e/planche-volume-batiment.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-volume-batiment";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Volume d'esquisse : boîte de 10 × 8 × 8,40 m, six faces quadrangulaires (valeurs de recette). */
const volumeObj = () =>
  Buffer.from(["v 0 0 0", "v 10 0 0", "v 10 8 0", "v 0 8 0", "v 0 0 8.4", "v 10 0 8.4", "v 10 8 8.4", "v 0 8 8.4", "f 1 4 3 2", "f 5 6 7 8", "f 1 2 6 5", "f 2 3 7 6", "f 3 4 8 7", "f 4 1 5 8"].join("\n") + "\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Écouteur posé à la création de la page : le sélecteur de fichier ouvert sous charge n'échappe pas à la recette (#606).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `volume-${Date.now()}@example.com`, "planche-volume-batiment-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-volume]");
const compter = (m) => ({ niveaux: Object.keys(m.annotations?.niveaux ?? {}).length, dalles: Object.keys(m.annotations?.dalles ?? {}).length, murs: Object.keys(m.annotations?.murs ?? {}).length });

// --- Import du volume -------------------------------------------------------------------------------------------------
await page.locator("[data-planche-menu-ouvrir]").click();
if (!(await page.locator("[data-planche-importer='obj']").isVisible().catch(() => false))) await page.locator("[data-planche-menu-item='importer']").click();
const choix = page.waitForEvent("filechooser");
await page.locator("[data-planche-importer='obj']").click();
await (await choix).setFiles({ name: "esquisse.obj", mimeType: "text/plain", buffer: volumeObj() });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1 && !document.querySelector("[data-planche-import-cours]"), null, { timeout: 60000 });
const m0 = await modele();
const occ = Object.keys(m0.racine.occurrences)[0];
const pas0 = await pas();
check("volume importé : un objet de six faces", !!occ && Object.keys(m0.definitions[m0.racine.occurrences[occ].definition].contenu.faces).length === 6);
await page.locator("[data-planche-cadrer]").first().click();
await page.waitForTimeout(300);
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [occ]);

// --- Commande : Ctrl+Maj+Espace, Maj+B, W ----------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='volume-batiment']").waitFor();
await page.keyboard.press("w");
await page.waitForSelector("[data-planche-volume='pret']");
check("la commande ouvre le panneau « Volume vers bâtiment »", (await page.evaluate(() => window.fadiPlanche.panneau())) === "volume-batiment");
const saisie = (cle) => panneau.locator(`[data-planche-volume-saisie='${cle}']`);
check(
  "réglages de départ : 2,80 m, murs 0,20 m à l'intérieur, dalles 0,20 m, R à 0,00 m",
  (await saisie("hauteur").inputValue()) === "2,80" && (await saisie("murs").inputValue()) === "0,20" && (await panneau.locator("[data-planche-volume-cote]").inputValue()) === "interieur" && (await saisie("dalles").inputValue()) === "0,20" && (await saisie("nom").inputValue()) === "R" && (await saisie("altitude").inputValue()) === "0,00",
);
const lignes = await panneau.locator("[data-planche-volume-niveau]").evaluateAll((l) => l.map((x) => [x.getAttribute("data-planche-volume-niveau"), Number(x.getAttribute("data-altitude")), x.querySelectorAll("td")[2]?.textContent]));
check("aperçu : R, R+1, R+2 à 0 / 2,8 / 5,6 m, 4 murs chacun", JSON.stringify(lignes) === JSON.stringify([["R", 0, "4"], ["R+1", 2.8, "4"], ["R+2", 5.6, "4"]]), JSON.stringify(lignes));
const total = Number(await panneau.locator("[data-planche-volume-total]").getAttribute("data-planche-volume-total"));
check("total : 240 m² indicatifs, 12 murs", Math.abs(total - 240) < 1e-6 && /indicatif/.test((await panneau.locator("[data-planche-volume-total]").textContent()) ?? ""), String(total));
check("note : 8,40 m = 3 étages de 2,80 m", /8,40 m = 3 étages de 2,80 m/.test((await panneau.locator("[data-planche-volume-note]").textContent()) ?? ""));
check("aperçu : rien n'est modifié", (await pas()) === pas0 && compter(await modele()).niveaux === 0);
await page.screenshot({ path: `${OUT}/volume-apercu.png` });

// --- Refus : réglage illisible ------------------------------------------------------------------------------------------
await saisie("hauteur").fill("0");
await page.waitForSelector("[data-planche-volume='refuse'] [data-planche-volume-erreur]");
check("hauteur 0 : refusé, dit, « Créer » grisé", /Réglage illisible/.test((await panneau.locator("[data-planche-volume-erreur]").textContent()) ?? "") && (await panneau.locator("[data-planche-volume-creer]").isDisabled()));
await saisie("hauteur").fill("2,80");
await page.waitForSelector("[data-planche-volume='pret']");

// --- Créer ---------------------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-volume-creer]").click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pas0);
const m1 = await modele();
const n1 = compter(m1);
const niveauxNoms = Object.values(m1.annotations?.niveaux ?? {}).map((n) => n.nom).sort();
const mursRattaches = Object.values(m1.annotations?.murs ?? {}).every((w) => !!m1.racine.occurrences[w.occurrence]?.niveau);
check("Créer : un pas, 3 niveaux, 3 dalles, 12 murs rattachés, volume masqué, panneau fermé", n1.niveaux === 3 && n1.dalles === 3 && n1.murs === 12 && mursRattaches && JSON.stringify(niveauxNoms) === JSON.stringify(["R", "R+1", "R+2"]) && m1.racine.occurrences[occ]?.masquee === true && (await page.evaluate(() => window.fadiPlanche.panneau())) === null, JSON.stringify(n1));
check("message : niveaux, dalles et murs créés", /3 niveaux \(R à R\+2\), 3 dalles et 12 murs créés/.test((await page.locator("[data-planche-etat]").first().textContent()) ?? ""));
await page.screenshot({ path: `${OUT}/volume-cree.png` });
await vue.focus();
await page.keyboard.press("Control+Z");
await page.waitForFunction((p) => window.fadiPlanche.pas() === p, pas0);
const m2 = await modele();
const sansBatiment = (m) => {
  const n = compter(m);
  return n.niveaux === 0 && n.dalles === 0 && n.murs === 0 &&
    Object.keys(m.racine.occurrences).length === 1 && !!m.racine.occurrences[occ] &&
    !m.racine.occurrences[occ].masquee;
};
check("Annuler : le volume revient seul, visible", sansBatiment(m2));

// --- Paramètres saisis, différents des valeurs par défaut -----------------------------------------------------------
await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [occ]);
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='volume-batiment']").waitFor();
await page.keyboard.press("w");
await page.waitForSelector("[data-planche-volume='pret']");
await saisie("hauteur").fill("4,20");
await saisie("dalles").fill("0,31");
await page.waitForFunction(() => {
  const l = document.querySelectorAll("[data-planche-volume-niveau]");
  return l.length === 2 && Number(l[1].getAttribute("data-altitude")) === 4.2;
});
check("aperçu de deux niveaux à 0 et 4,20 m, aucune mutation",
  (await pas()) === pas0 && sansBatiment(await modele()));
await panneau.locator("[data-planche-volume-creer]").click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, pas0);
const specifique = await modele();
const niv = Object.values(specifique.annotations.niveaux).sort((a, b) => a.altitude - b.altitude);
const dalles = Object.values(specifique.annotations.dalles);
const murs = Object.values(specifique.annotations.murs);
const proche = (a, b) => Math.abs(a - b) < 1e-9;
const attaches = (o, n) => specifique.racine.occurrences[o.occurrence]?.niveau === n.id;
check("hauteur de 4,20 m saisie : deux niveaux de la bonne hauteur et à la bonne altitude",
  niv.length === 2 && niv.every((n, i) => proche(n.hauteur, 4.2) && proche(n.altitude, i * 4.2)),
  JSON.stringify(niv.map((n) => [n.nom, n.altitude, n.hauteur])));
check("épaisseur de 0,31 m saisie : une dalle par niveau, altitudes et épaisseurs réelles",
  dalles.length === 2 && niv.every((n) => dalles.filter((d) => attaches(d, n) &&
    proche(d.epaisseur, 0.31) && d.contour.every((q) => proche(q.z, n.altitude + 0.31))).length === 1));
check("quatre murs par niveau, sur chaque dalle et hauteur nette 3,89 m",
  murs.length === 8 && niv.every((n) => murs.filter((w) => attaches(w, n) &&
    proche(w.hauteur, 3.89) && w.axe.every((q) => proche(q.z, n.altitude + 0.31))).length === 4));
await vue.focus();
await page.keyboard.press("Control+Z");
await page.waitForFunction((p) => window.fadiPlanche.pas() === p, pas0);
check("un seul Annuler retire les deux niveaux, leurs dalles et murs (transaction bâtiment, pas une par niveau)",
  sansBatiment(await modele()));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette volume vers bâtiment : tout est vert.");
