/**
 * Recette « Scinder et joindre des murs » de la Planche (cas 4 du catalogue des extensions, lot C1, suite point 3 :
 * D4-F5-073 ; maquettes `cas-4/maquettes/c1-suite-3a-scinder.png` et `c1-suite-3b-joindre.png`) :
 * - un mur de 5 m posé à l'outil Mur, une fenêtre F1 posée à 1 m de son début ;
 * - Info entité : « Scinder… » ouvre le panneau ; la commande (Ctrl+Maj+Espace, Maj+B, K) aussi ;
 * - coupe dans F1 refusée (17a) ; point de coupe cliqué sur l'axe ; Scinder en un pas : deux murs, F1 à sa place ;
 * - Joindre (Ctrl+Maj+Espace, Maj+B, J) les deux moitiés alignées : un seul mur de 5 m, F1 gardée, en un pas ;
 * - un mur perpendiculaire à 3 m : Joindre le prolonge jusqu'à l'axe (raccord en T) ;
 * - Contrôle et nettoyage (Maj+F8), section bâtiment : rubrique « Cotes à réparer » ;
 * - Annuler revient ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-scinder-joindre node apps/web/e2e/planche-scinder-joindre.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-scinder-joindre";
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
await inscrireDansLaPage(page, `scinder-${Date.now()}@example.com`, "planche-scinder-joindre-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const nbMurs = (k) => page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === k, k);
const vue = page.locator("[data-planche-vue]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const choisir = (ids) => page.evaluate((ids) => window.fadiPlanche.choisir(ids), ids);
/** Ctrl+Maj+Espace, Maj+B puis une lettre : commande de la famille Bâtiment. */
const batiment = async (id, lettre) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(lettre);
};

// --- Mur de 5 m et fenêtre F1 à 1 m de son début -----------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
const x0 = boite.x + boite.width * 0.3;
const y0 = boite.y + boite.height * 0.55;
await page.mouse.move(x0, y0, { steps: 4 });
await page.mouse.click(x0, y0);
await page.mouse.move(x0 + 140, y0, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("5");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Enter");
await nbMurs(1);
let [w] = await murs();
await page.keyboard.press("Escape");
await batiment("outil:baie", "b");
const barreBaie = page.locator("[data-planche-baie-barre]");
await barreBaie.waitFor();
const pres = await pointVisiblePlanche(page, { x: w.axe[0].x + 0.8, y: w.axe[0].y, z: 2.5 });
await vue.focus();
await page.mouse.move(pres.x + 10, pres.y, { steps: 4 });
await page.mouse.move(pres.x, pres.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.keyboard.type("1");
await page.keyboard.press("Enter");
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = await murs();
const f1 = w.baies[0];
check("mur de 5 m, fenêtre F1 de 1,20 posée à 1 m du début", Math.abs(w.axe[1].x - w.axe[0].x - 5) < 1e-9 && f1.id === "F1" && Math.abs(f1.distance - 1) < 1e-9, JSON.stringify(f1));
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Space");

// --- Info entité : « Scinder… » ----------------------------------------------------------------------------------------------
await choisir([w.occurrence]);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "mur");
await info.locator("[data-planche-info-mur-scinder]").waitFor();
await info.locator("[data-planche-info-mur-scinder]").click();
const panneau = page.locator("[data-planche-panneau='scinder-mur']");
await panneau.waitFor();
check("Info entité : « Scinder… » ouvre « Scinder le mur », distance de départ au milieu (2,50)", (await panneau.locator("[data-planche-scinder-distance]").inputValue()) === "2,50");
const enTete = (await panneau.textContent()) ?? "";
check("en-tête : nom et raccourci Ctrl+Maj+Espace, Maj+B, K", enTete.includes("Scinder le mur") && /K/.test(enTete));
const moitie = async (k) => ({ longueur: Number(await panneau.locator(`[data-planche-scinder-moitie='${k}']`).getAttribute("data-longueur")), baies: await panneau.locator(`[data-planche-scinder-moitie='${k}'] [data-planche-scinder-baies]`).getAttribute("data-planche-scinder-baies") });
const m1 = await moitie(1);
const m2 = await moitie(2);
check("aperçu à 2,50 : moitiés de 2,50 et 2,50, F1 dans la première", Math.abs(m1.longueur - 2.5) < 1e-9 && Math.abs(m2.longueur - 2.5) < 1e-9 && m1.baies === "F1" && m2.baies === "", JSON.stringify([m1, m2]));

// --- Coupe dans la baie : refusée (17a) ----------------------------------------------------------------------------------------
await panneau.locator("[data-planche-scinder-distance]").fill("1,5");
await panneau.locator("[data-planche-scinder-erreur]").waitFor();
const err = (await panneau.locator("[data-planche-scinder-erreur]").textContent()) ?? "";
check("coupe à 1,50 dans F1 : refusée, la baie et ses bornes dites, Scinder grisé", err.includes("F1") && err.includes("1,00") && err.includes("2,20") && (await panneau.locator("[data-planche-scinder-valider]").isDisabled()), err);
await page.screenshot({ path: `${OUT}/1-coupe-dans-baie.png` });

// --- Point de coupe cliqué sur l'axe -----------------------------------------------------------------------------------------
const pc = await pointVisiblePlanche(page, { x: w.axe[0].x + 3.3, y: w.axe[0].y, z: w.axe[0].z });
await page.mouse.click(pc.x, pc.y);
await page.waitForFunction(() => !document.querySelector("[data-planche-scinder-erreur]"));
const lu = Number((await panneau.locator("[data-planche-scinder-distance]").inputValue()).replace(",", "."));
check("clic sur l'axe : distance relevée (≈ 3,30), erreur levée", Math.abs(lu - 3.3) < 0.15, String(lu));
await panneau.locator("[data-planche-scinder-distance]").fill("3,30");
await page.screenshot({ path: `${OUT}/2-scinder-apercu.png` });
const pas0 = await pas();
await panneau.locator("[data-planche-scinder-valider]").click();
await nbMurs(2);
let [a, b] = await murs();
const statut = (await page.locator("[data-planche-statut], .planche-statut").first().textContent().catch(() => "")) ?? "";
check(
  "Scinder en un pas : 3,30 + 1,70, F1 dans la première à 1 m, mêmes épaisseur et hauteur",
  (await pas()) === pas0 + 1 && Math.abs(a.axe[1].x - a.axe[0].x - 3.3) < 1e-9 && Math.abs(b.axe[1].x - b.axe[0].x - 1.7) < 1e-9 && a.baies?.[0]?.id === "F1" && Math.abs(a.baies[0].distance - 1) < 1e-9 && !b.baies && a.epaisseur === b.epaisseur && a.hauteur === b.hauteur,
  JSON.stringify({ a: a.axe, b: b.axe, statut }),
);
await page.screenshot({ path: `${OUT}/3-scinde.png` });

// --- Joindre les deux moitiés : un seul mur ----------------------------------------------------------------------------------
await choisir([a.occurrence, b.occurrence]);
await batiment("joindre-murs", "j");
const joindre = page.locator("[data-planche-panneau='joindre-murs']");
await joindre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, J ouvre « Joindre les murs » : deux moitiés alignées, fusion annoncée", (await joindre.locator("[data-planche-joindre]").getAttribute("data-planche-joindre")) === "fusion");
await page.screenshot({ path: `${OUT}/4-joindre-fusion.png` });
const pas1 = await pas();
await joindre.locator("[data-planche-joindre-valider]").click();
await nbMurs(1);
[w] = await murs();
check("Joindre en un pas : un seul mur de 5 m, F1 à 1 m", (await pas()) === pas1 + 1 && Math.abs(w.axe[w.axe.length - 1].x - w.axe[0].x - 5) < 1e-9 && w.baies?.[0]?.id === "F1" && Math.abs(w.baies[0].distance - 1) < 1e-9, JSON.stringify(w));

// --- Mur perpendiculaire à 3 m : prolongé jusqu'à l'axe (T) ------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
// Départ devant le mur (côté de la caméra), à 3 m de son axe, tracé en s'éloignant : rien ne s'accroche au premier mur.
const depart = await pointVisiblePlanche(page, { x: w.axe[0].x + 2.5, y: w.axe[0].y - 3, z: w.axe[0].z });
await vue.focus();
await page.mouse.move(depart.x, depart.y, { steps: 4 });
await page.mouse.click(depart.x, depart.y);
await page.mouse.move(depart.x, depart.y + 120, { steps: 6 });
await page.keyboard.press("ArrowLeft");
await page.keyboard.type("2");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("Enter");
await nbMurs(2);
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Space");
const tous = await murs();
const v = tous.find((x) => x.id !== w.id);
const ecart = Math.min(...v.axe.map((p) => Math.abs(p.y - w.axe[0].y)));
check("mur perpendiculaire posé à distance du premier (sans raccord)", ecart > 0.5, JSON.stringify(v.axe));
await choisir([v.occurrence, w.occurrence]);
await batiment("joindre-murs", "j");
await joindre.waitFor();
const geste = (await joindre.locator("[data-planche-joindre-geste]").textContent()) ?? "";
check("aperçu : extrémité la plus proche amenée sur l'axe, longueur ajoutée dite", (await joindre.locator("[data-planche-joindre]").getAttribute("data-planche-joindre")) === "prolonge" && geste.includes("+"), geste);
await page.screenshot({ path: `${OUT}/5-joindre-prolonge.png` });
const pas2 = await pas();
await joindre.locator("[data-planche-joindre-valider]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas2);
const v2 = (await murs()).find((x) => x.id === v.id);
check("Joindre en un pas : le mur perpendiculaire touche l'axe du premier (T), le premier inchangé", Math.min(...v2.axe.map((p) => Math.abs(p.y - w.axe[0].y))) < 1e-6 && JSON.stringify((await murs()).find((x) => x.id === w.id).axe) === JSON.stringify(w.axe), JSON.stringify(v2.axe));
await page.screenshot({ path: `${OUT}/6-joint.png` });

// --- Contrôle et nettoyage : rubrique « Cotes à réparer » --------------------------------------------------------------------
const racine = page.locator("[data-sandbox-planche]");
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Shift+F8");
await page.waitForSelector("[data-planche-controle-batiment-rubrique='cotesAReparer']");
const rub = (await page.locator("[data-planche-controle-batiment-rubrique='cotesAReparer']").textContent()) ?? "";
check("Contrôle et nettoyage (Maj+F8), section bâtiment : rubrique « Cotes à réparer » (0 ici)", rub.includes("Cotes à réparer") && (await page.locator("[data-planche-controle-batiment-compte='cotesAReparer']").textContent())?.trim() === "0", rub);
await page.screenshot({ path: `${OUT}/7-controle.png` });

// --- Annuler -----------------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas2);
const v3 = (await murs()).find((x) => x.id === v.id);
check("Annuler : le mur perpendiculaire revient à sa longueur", Math.min(...v3.axe.map((p) => Math.abs(p.y - w.axe[0].y))) > 0.5);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
