/**
 * Recette « Baies dans les murs » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 2 : D4-F5-006,
 * D4-F5-038 ; maquettes `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-2a-baie-pose.png` et
 * `c1-etape-2b-baie-plan.png`) :
 * - Ctrl+Maj+Espace, Maj+B, B choisit l'outil Baie ; la famille Bâtiment et la recherche de l'encadré le listent ;
 * - barre d'options : nom et raccourci, genre, largeur, hauteur, allège « du niveau fini », vantaux ; valeur invalide
 *   signalée ;
 * - survol d'un mur : la baie suit le curseur, cotes aux deux bouts ; clic : posée en un pas, mur percé (volume) ;
 * - distance tapée : depuis le bout le plus proche ;
 * - Info entité du mur : nombre de baies, allège « depuis le pied du mur », tableau modifiable (distance, genre), retrait ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-baies node apps/web/e2e/planche-baies.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-baies";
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
await inscrireDansLaPage(page, `baies-${Date.now()}@example.com`, "planche-baies-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const vue = page.locator("[data-planche-vue]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.4;
const cy = boite.y + boite.height * 0.6;

// --- Un mur droit de 4 m, 0,20 × 2,50 -----------------------------------------------------------------------------------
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
check("mur droit posé : 4,00 m", Math.abs(Math.hypot(w.axe[1].x - w.axe[0].x, w.axe[1].y - w.axe[0].y) - 4) < 1e-6, JSON.stringify(w.axe));

// --- Outil Baie par le menu par familles --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:baie']").waitFor();
check("famille Bâtiment : l'outil Baie est listé avec sa touche B", ((await page.locator("[data-planche-deux-temps-commande='outil:baie']").textContent()) ?? "").includes("Baie"));
await page.keyboard.press("b");
const barre = page.locator("[data-planche-baie-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, B choisit l'outil Baie", (await page.evaluate(() => window.fadiPlanche.outil())) === "baie");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre d'options : nom et raccourci, Fenêtre, 1,20, 1,35, 0,95 du niveau fini, 2 vantaux",
  (await barre.locator('.planche-options-tete[title="Baie (Ctrl+Maj+Espace, Maj+B, B)"]').count()) === 1 &&
    (await barre.locator("[data-planche-option-valeur='genre:fenetre']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-option-valeur^='genre:']").count()) === 4 &&
    (await barre.locator("[data-planche-baie-champ='largeur']").inputValue()) === "1,20" &&
    (await barre.locator("[data-planche-baie-champ='hauteur']").inputValue()) === "1,35" &&
    (await barre.locator("[data-planche-baie-champ='allege']").inputValue()) === "0,95" &&
    texteBarre.includes("du niveau fini") &&
    (await barre.locator("[data-planche-option-valeur='vantaux:2']").getAttribute("aria-pressed")) === "true",
  texteBarre,
);
await barre.locator("[data-planche-baie-champ='largeur']").fill("0");
check("largeur nulle : signalée", (await barre.locator("[data-planche-baie-champ='largeur'][aria-invalid='true']").count()) === 1);
await barre.locator("[data-planche-baie-champ='largeur']").fill("1,20");

// --- Survol puis clic au milieu du mur ------------------------------------------------------------------------------------
const milieu = { x: (w.axe[0].x + w.axe[1].x) / 2, y: (w.axe[0].y + w.axe[1].y) / 2, z: 2.5 };
const ecran = await pointVisiblePlanche(page, milieu);
await page.mouse.move(ecran.x - 20, ecran.y, { steps: 4 });
await page.mouse.move(ecran.x, ecran.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
const cible = await page.evaluate(() => window.fadiPlanche.etatOutil().cible);
check("survol : la baie suit le curseur dans le mur, cotes aux deux bouts", cible.mur === w.id && Math.abs(cible.avant + cible.apres + 1.2 - 4) < 1e-6 && Math.abs(cible.avant - 1.4) < 0.2, JSON.stringify(cible));
await page.screenshot({ path: `${OUT}/1-baie-survol.png` });
const pas0 = await pas();
await page.mouse.click(ecran.x, ecran.y);
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = await murs();
check("clic : baie F1 posée en un pas, mur sélectionné", (await pas()) === pas0 + 1 && w.baies[0].id === "F1" && w.baies[0].largeur === 1.2 && w.baies[0].allege === 0.95 && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(w.occurrence), JSON.stringify(w.baies));

// --- Distance tapée depuis le bout le plus proche : seconde baie (porte au pied) ---------------------------------------
await barre.locator("[data-planche-option-valeur='genre:porte']").click();
await barre.locator("[data-planche-baie-champ='largeur']").fill("0,90");
await barre.locator("[data-planche-baie-champ='hauteur']").fill("2,10");
await barre.locator("[data-planche-baie-champ='allege']").fill("0");
const pres = await pointVisiblePlanche(page, { x: w.axe[0].x + 0.6, y: w.axe[0].y, z: 2.5 });
await vue.focus();
await page.mouse.move(pres.x + 10, pres.y, { steps: 4 });
await page.mouse.move(pres.x, pres.y, { steps: 4 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.keyboard.type("0,30");
await page.keyboard.press("Enter");
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 2);
[w] = await murs();
const p1 = w.baies.find((b) => b.id === "P1");
check("distance tapée 0,30 : porte P1 à 0,30 m du bout le plus proche", !!p1 && Math.abs(p1.distance - 0.3) < 1e-6 && p1.allege === 0, JSON.stringify(w.baies));
await page.screenshot({ path: `${OUT}/2-baies-posees.png` });

// --- Info entité : baies, allège, tableau modifiable, retrait (le mur reste sélectionné après la pose) -------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "mur");
await info.locator("[data-planche-baies]").waitFor();
check("Info entité : 2 baies, allège depuis le pied du mur", (await info.locator("[data-planche-info-mur-baies]").getAttribute("data-planche-info-mur-baies")) === "2" && (await info.locator("[data-planche-info-mur-allege]").getAttribute("data-planche-info-mur-allege")) === "pied" && ((await info.locator("[data-planche-info-mur-allege]").textContent()) ?? "").includes("pied du mur"));
check("tableau : P1 puis F1, dans l'ordre des distances", (await info.locator("[data-planche-baie]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-baie")))).join(",") === "P1,F1");
await info.screenshot({ path: `${OUT}/3-info-entite-baies.png` });
const pas1 = await pas();
const distanceF1 = info.locator("[data-planche-baie='F1'] [data-planche-baie-cellule='distance']");
await distanceF1.fill("2,50");
await distanceF1.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies.find((b) => b.id === "F1")?.distance === 2.5);
check("distance de F1 modifiée : 2,50, en un pas", (await pas()) === pas1 + 1);
await info.locator("[data-planche-baie='F1'] [data-planche-baie-cellule='genre']").selectOption("porte-fenetre");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies.some((b) => b.id === "PF1"));
check("genre changé : F1 devient PF1", true);
// Chevauchement refusé, avec son motif.
const distancePF1 = info.locator("[data-planche-baie='PF1'] [data-planche-baie-cellule='distance']");
await distancePF1.fill("0,50");
await distancePF1.press("Enter");
await page.waitForFunction(() => document.body.textContent.includes("chevaucherait"));
check("chevauchement refusé avec son motif, rien ne change", (await murs())[0].baies.find((b) => b.id === "PF1").distance === 2.5);
// Annuler : le genre revient (F1).
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies.some((b) => b.id === "F1"));
check("Annuler : F1 revient", true);
// Annuler vide la sélection : le mur est rechoisi d'un clic avec l'outil Sélection.
await page.keyboard.press("Space");
[w] = await murs();
const surMur = await pointVisiblePlanche(page, { x: w.axe[0].x + 3.8, y: w.axe[0].y, z: 2.5 });
await page.mouse.move(surMur.x, surMur.y, { steps: 4 });
await page.mouse.click(surMur.x, surMur.y);
await page.waitForFunction((o) => window.fadiPlanche.selection().includes(o), w.occurrence);
await page.locator("[data-planche-baie-retirer='F1']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.murs)[0].baies?.length === 1);
check("retirer F1 : il reste P1", (await murs())[0].baies.map((b) => b.id).join(",") === "P1");

// --- Recherche de l'encadré ------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Tab");
await page.keyboard.type("baie");
await page.locator("[data-planche-deux-temps-resultat='outil:baie']").waitFor();
check("recherche « baie » : l'outil Baie est trouvé", true);
await page.keyboard.press("Escape");

// F11.3 : les vrais métrés du mur reprennent la baie restante et l'orientation n'est pas inventée.
await page.locator("[data-planche-panneau-icone='metres']").click();
await page.locator("[data-planche-f11-onglet='parois']").click();
const parois=page.locator("[data-planche-f11-parois='parois']");
await parois.locator("[data-planche-f11-parois-portee]").selectOption("tout");
const mur=parois.locator("[data-planche-paroi]");
await mur.locator("summary").click();
const mFinal=(await murs())[0], baieFinale=mFinal.baies[0];
const netAttendu=4*mFinal.hauteur-baieFinale.largeur*baieFinale.hauteur;
check("F11.3 : mur brut moins la baie native, déduction détaillée",
  Math.abs(Number(await mur.locator("[data-planche-paroi-net]").getAttribute("data-planche-paroi-net"))-netAttendu)<1e-7
  && (await mur.innerText()).includes("P1"));
await page.locator("[data-planche-f11-onglet='enveloppe']").click();
check("F11.3 : pas de secteurs d’orientation sans nord déclaré",
  (await page.locator("[data-planche-f11-parois='enveloppe']").innerText()).includes("Orientation non évaluée")
  && await page.locator("[data-planche-paroi-secteur]").count()===0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette baies : tout est vert");
