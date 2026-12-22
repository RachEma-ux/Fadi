/**
 * Recette « Dalle » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 4a : D4-F5-053 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4a-dalle.png`) :
 * - Ctrl+Maj+Espace, Maj+B, F choisit l'outil Dalle ; la famille Bâtiment et la recherche de l'encadré le listent ;
 * - barre d'options : nom et raccourci, épaisseur, usage (Plancher, Isolée), décalage du dessus, contour (Tracé, Murs,
 *   Face) ; valeur invalide signalée ;
 * - contour tracé fermé par Entrée : dalle posée en un pas, épaisseur vers le bas ; Maj seul puis contour fermé : trémie ;
 * - Info entité : épaisseur, usage, dessus, surface (contour − trémies), trémies retirables ; épaisseur modifiée en un pas ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dalle node apps/web/e2e/planche-dalle.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dalle";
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
await inscrireDansLaPage(page, `dalle-${Date.now()}@example.com`, "planche-dalle-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const dalles = async () => Object.values((await modele()).annotations?.dalles ?? {});
const vue = page.locator("[data-planche-vue]");
const surface = (d) => {
  const aire = (p) => Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * a.y, 0)) / 2;
  return aire(d.contour) - d.tremies.reduce((s, t) => s + aire(t), 0);
};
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

// --- Outil Dalle par le menu par familles --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:dalle']").waitFor();
check("famille Bâtiment : l'outil Dalle est listé avec sa touche F", ((await page.locator("[data-planche-deux-temps-commande='outil:dalle']").textContent()) ?? "").includes("Dalle"));
await page.keyboard.press("f");
const barre = page.locator("[data-planche-dalle-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, F choisit l'outil Dalle", (await page.evaluate(() => window.fadiPlanche.outil())) === "dalle");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre d'options : nom et raccourci, 0,22, Plancher, décalage 0,00, contour Tracé",
  (await barre.locator('.planche-options-tete[title="Dalle (Ctrl+Maj+Espace, Maj+B, F)"]').count()) === 1 &&
    (await barre.locator("[data-planche-dalle-champ='epaisseur']").inputValue()) === "0,22" &&
    (await barre.locator("[data-planche-option-valeur='usage:plancher']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-option-valeur^='usage:']").count()) === 2 &&
    (await barre.locator("[data-planche-dalle-champ='decalage']").inputValue()) === "0,00" &&
    (await barre.locator("[data-planche-option-valeur='contour:trace']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-option-valeur^='contour:']").count()) === 3,
  texteBarre,
);
await barre.locator("[data-planche-dalle-champ='epaisseur']").fill("0");
check("épaisseur nulle : signalée", (await barre.locator("[data-planche-dalle-champ='epaisseur'][aria-invalid='true']").count()) === 1);
await barre.locator("[data-planche-dalle-champ='epaisseur']").fill("0,22");
await barre.locator("[data-planche-option-valeur='contour:murs']").click();
await page.waitForFunction(() => document.querySelector("[data-planche-option-valeur='contour:murs']")?.getAttribute("aria-pressed") === "true");
check("contour Murs choisi : la consigne le dit", ((await page.locator("body").textContent()) ?? "").includes("nu intérieur"));
await barre.locator("[data-planche-option-valeur='contour:trace']").click();

// --- Contour tracé 6 × 4 fermé par Entrée --------------------------------------------------------------------------------
const pas0 = await pas();
await boucle([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 4 }]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);
let [d] = await dalles();
check("Entrée : dalle posée en un pas, 0,22 vers le bas, plancher, sélectionnée", (await pas()) === pas0 + 1 && d.epaisseur === 0.22 && d.usage === "plancher" && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(d.occurrence), JSON.stringify({ e: d.epaisseur, u: d.usage }));
check("surface du contour tracé : 24 m² environ", Math.abs(surface(d) - 24) < 0.5, String(surface(d)));

// --- Maj seul : trémie 1,80 × 1,20 ---------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Shift");
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.tremie === true);
check("Maj seul : mode trémie", true);
const pas1 = await pas();
await boucle([{ x: 2, y: 1.4 }, { x: 3.8, y: 1.4 }, { x: 3.8, y: 2.6 }, { x: 2, y: 2.6 }]);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.dalles ?? {})[0]?.tremies.length === 1);
[d] = await dalles();
check("trémie ajoutée à la dalle en un pas", (await pas()) === pas1 + 1 && Math.abs(surface(d) - (24 - 2.16)) < 0.5, String(surface(d)));
await page.screenshot({ path: `${OUT}/1-dalle-tremie.png` });

// --- Info entité ----------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "dalle");
await info.locator("[data-planche-info-dalle-epaisseur]").waitFor();
check(
  "Info entité : intacte, 0,22, plancher, au niveau brut, 1 trémie, surface affichée",
  (await info.locator("[data-planche-info-dalle]").getAttribute("data-planche-info-dalle")) === "intacte" &&
    (await info.locator("[data-planche-info-dalle-epaisseur]").inputValue()) === "0,22" &&
    (await info.locator("[data-planche-info-dalle-usage]").inputValue()) === "plancher" &&
    ((await info.locator("[data-planche-info-dalle-decalage]").textContent()) ?? "").includes("au niveau brut") &&
    (await info.locator("[data-planche-info-dalle-tremies]").getAttribute("data-planche-info-dalle-tremies")) === "1" &&
    ((await info.locator("[data-planche-info-dalle-surface]").textContent()) ?? "").includes("m²"),
);
await info.screenshot({ path: `${OUT}/2-info-entite-dalle.png` });
const pas2 = await pas();
const ep = info.locator("[data-planche-info-dalle-epaisseur]");
await ep.fill("0,25");
await ep.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].epaisseur === 0.25);
check("épaisseur modifiée : 0,25, en un pas, même dalle", (await pas()) === pas2 + 1 && (await dalles())[0].id === d.id);
await info.locator("[data-planche-info-dalle-usage]").selectOption("isolee");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].usage === "isolee");
check("usage modifié : isolée", true);
await info.locator("[data-planche-info-dalle-retirer='0']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].tremies.length === 0);
check("trémie retirée : surface pleine", Math.abs(surface((await dalles())[0]) - 24) < 0.5);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.dalles)[0].tremies.length === 1);
check("Annuler : la trémie revient", true);

// --- Recherche de l'encadré ------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Tab");
await page.keyboard.type("dalle");
await page.locator("[data-planche-deux-temps-resultat='outil:dalle']").waitFor();
check("recherche « dalle » : l'outil Dalle est trouvé", true);
await page.keyboard.press("Escape");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette dalle : tout est vert");
