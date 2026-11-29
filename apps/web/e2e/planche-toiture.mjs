/**
 * Recette « Toiture » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 4b : D4-F5-053 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4b-toiture.png`) :
 * - Ctrl+Maj+Espace, Maj+B, O choisit l'outil Toiture ; la famille Bâtiment et la recherche de l'encadré le listent ;
 * - barre d'options : nom et raccourci, type (Plate, Monopente, Deux pans), pente, épaisseur, base « du niveau brut » ;
 *   valeur invalide signalée ;
 * - deux pans : contour tracé fermé par Entrée, puis Entrée pour le côté le plus long : posée en un pas, faîtage calculé ;
 * - Info entité : type, pente, épaisseur, faîtage et surface rampante calculés ; pente modifiée en un pas ; type plate ;
 * - toiture plate posée dès le contour fermé ; Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-toiture node apps/web/e2e/planche-toiture.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-toiture";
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
await inscrireDansLaPage(page, `toiture-${Date.now()}@example.com`, "planche-toiture-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const toitures = async () => Object.values((await modele()).annotations?.toitures ?? {});
const vue = page.locator("[data-planche-vue]");
/** Clique les sommets d'une boucle du plan z = 0 (chaque point rendu visible d'abord), puis Entrée la ferme. */
const boucle = async (points) => {
  for (const p of points) {
    const e = await pointVisiblePlanche(page, { ...p, z: 0 });
    await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
    await page.mouse.move(e.x, e.y, { steps: 3 });
    await page.mouse.click(e.x, e.y);
  }
  await vue.focus();
  await page.keyboard.press("Enter");
};

// --- Outil Toiture par le menu par familles ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:toiture']").waitFor();
check("famille Bâtiment : l'outil Toiture est listé avec sa touche O", ((await page.locator("[data-planche-deux-temps-commande='outil:toiture']").textContent()) ?? "").includes("Toiture"));
await page.keyboard.press("o");
const barre = page.locator("[data-planche-toiture-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, O choisit l'outil Toiture", (await page.evaluate(() => window.fadiPlanche.outil())) === "toiture");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre d'options : nom et raccourci, Deux pans, 35°, 0,30, base 0,00 du niveau brut",
  texteBarre.includes("Toiture (Ctrl+Maj+Espace, Maj+B, O)") &&
    (await barre.locator("[data-planche-option-valeur='type:deux-pans']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-option-valeur^='type:']").count()) === 3 &&
    (await barre.locator("[data-planche-toiture-champ='pente']").inputValue()) === "35" &&
    (await barre.locator("[data-planche-toiture-champ='epaisseur']").inputValue()) === "0,30" &&
    (await barre.locator("[data-planche-toiture-champ='base']").inputValue()) === "0,00" &&
    texteBarre.includes("du niveau brut"),
  texteBarre,
);
await barre.locator("[data-planche-toiture-champ='pente']").fill("0");
check("pente nulle : signalée", (await barre.locator("[data-planche-toiture-champ='pente'][aria-invalid='true']").count()) === 1);
await barre.locator("[data-planche-toiture-champ='pente']").fill("35");

// --- Deux pans sur un contour 10 × 8 : Entrée ferme, Entrée prend le côté le plus long --------------------------------------
const pas0 = await pas();
await boucle([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }]);
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.contour);
check("contour fermé : la consigne demande l'arête du faîtage", ((await page.locator("body").textContent()) ?? "").includes("arête du faîtage"));
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.toitures ?? {}).length === 1);
let [toit] = await toitures();
const z0 = toit.contour[0].z;
check("Entrée : toiture à deux pans posée en un pas, égout sur le côté le plus long, sélectionnée", (await pas()) === pas0 + 1 && toit.type === "deux-pans" && toit.pente === 35 && [0, 2].includes(toit.egout) && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(toit.occurrence), JSON.stringify({ t: toit.type, e: toit.egout }));
await page.screenshot({ path: `${OUT}/1-toiture-deux-pans.png` });

// --- Info entité ----------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await info.locator("[data-planche-info-toiture-type]").waitFor();
const faitage = Number(await info.locator("[data-planche-info-toiture-faitage]").getAttribute("data-planche-info-toiture-faitage"));
const attendu = z0 + 0.3 + 4 * Math.tan((35 * Math.PI) / 180);
check(
  "Info entité : Deux pans, 35°, 0,30, faîtage calculé, surface rampante",
  (await info.locator("[data-planche-info-toiture-type]").inputValue()) === "deux-pans" &&
    (await info.locator("[data-planche-info-toiture-pente]").inputValue()) === "35" &&
    (await info.locator("[data-planche-info-toiture-epaisseur]").inputValue()) === "0,30" &&
    Math.abs(faitage - attendu) < 0.05 &&
    ((await info.locator("[data-planche-info-toiture-faitage]").textContent()) ?? "").includes("(calculé)") &&
    ((await info.locator("[data-planche-info-toiture-surface]").textContent()) ?? "").includes("m²"),
  String(faitage),
);
await info.screenshot({ path: `${OUT}/2-info-entite-toiture.png` });
const pas1 = await pas();
const pente = info.locator("[data-planche-info-toiture-pente]");
await pente.fill("30");
await pente.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures)[0].pente === 30);
check("pente modifiée : 30°, en un pas, même toiture", (await pas()) === pas1 + 1 && (await toitures())[0].id === toit.id);
await info.locator("[data-planche-info-toiture-type]").selectOption("plate");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures)[0].type === "plate");
check("type plate : la ligne Pente disparaît", (await info.locator("[data-planche-info-toiture-pente]").count()) === 0);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures)[0].type === "deux-pans");
check("Annuler : deux pans revient", true);

// --- Toiture plate : posée dès le contour fermé ------------------------------------------------------------------------
await barre.locator("[data-planche-option-valeur='type:plate']").click();
check("type Plate : la pente est désactivée", await barre.locator("[data-planche-toiture-champ='pente']").isDisabled());
const pas2 = await pas();
await boucle([{ x: 14, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 3 }, { x: 14, y: 3 }]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.toitures ?? {}).length === 2);
check("toiture plate posée en un pas", (await pas()) === pas2 + 1 && (await toitures()).some((x) => x.type === "plate" && x.pente === null));
// Une plate passée en Monopente dans Info entité reprend la pente saisie dans la barre (35°), même barre sur « Plate ».
await page.waitForFunction(() => document.querySelector("[data-planche-info-toiture-type]")?.value === "plate");
await info.locator("[data-planche-info-toiture-type]").selectOption("monopente");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures).some((x) => x.type === "monopente"));
check("plate passée en Monopente dans Info entité : pente 35° de la barre", (await toitures()).some((x) => x.type === "monopente" && x.pente === 35));

// --- Recherche de l'encadré ------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Tab");
await page.keyboard.type("toiture");
await page.locator("[data-planche-deux-temps-resultat='outil:toiture']").waitFor();
check("recherche « toiture » : l'outil Toiture est trouvé", true);
await page.keyboard.press("Escape");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette toiture : tout est vert");
