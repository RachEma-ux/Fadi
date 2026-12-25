/**
 * Recette « Écart entre la parcelle et le bâtiment » (D20, PLA-016), panneau Emplacement de la Planche. Coordonnées
 * inventées, dans un « Système A » qui n'existe pas :
 * - sans point : « Non évalué », avec le motif ; sans repère déclaré, rien ne s'ajoute ;
 * - un point sans source est refusé, avec le motif ;
 * - deux points : écart de chacun et écart le plus grand ; le second pris sur une extrémité de l'arête choisie ;
 * - points alignés avec l'origine : « Non évalué », et ce qu'il faut ajouter ;
 * - retirer un point s'annule avec Annuler ; les points reviennent au rechargement ;
 * - un autre système au point de base : « Non évalué » ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-controle-position node apps/web/e2e/planche-controle-position.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-controle-position";
const LARGEUR = Number(process.env.LARGEUR ?? 1280), EN = process.env.LANGUE === "en", TEL = LARGEUR < 600;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail !== "" ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: LARGEUR, height: TEL ? 844 : 900 }, hasTouch: TEL, deviceScaleFactor: 2, locale: EN ? "en-GB" : "fr-CH" }));
if (EN) await context.addInitScript(() => window.localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `controle-position-${Date.now()}@example.com`, "planche-controle-position-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const ouvrir = async () => {
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
await ouvrir();
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
const interrupteur = page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="emplacement"]');
await interrupteur.click();
await page.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="emplacement"]')?.getAttribute("aria-checked") !== "false");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const vue = page.locator("[data-planche-vue]");
const panneau = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+B");
  await page.locator("[data-planche-controle-position]").waitFor();
};
const q = (nom, valeur) => page.locator(`[data-planche-controle-position-${nom}${valeur === undefined ? "" : `="${valeur}"`}]`);
const remplir = async (v) => { for (const [c, x] of Object.entries(v)) await q("champ", c).fill(x); };
const max = () => q("max").getAttribute("data-planche-controle-position-max");
const nombrePoints = async () => (await modele()).annotations?.reglages?.pointsControle?.length ?? 0;
const attendrePoints = (n) => page.waitForFunction((n) => (window.fadiPlanche.modele().annotations?.reglages?.pointsControle?.length ?? 0) === n, n);
const capture = async (nom) => {
  await page.locator("[data-planche-controle-position]").evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${OUT}/${nom}-${EN ? "en" : "fr"}-${LARGEUR}.png` });
};

// Un rectangle de 40 par 30 posé par le modèle public de la recette : sa première arête sert de repère dans le dessin.
await vue.focus();
await page.keyboard.press("r");
const boite = await vue.locator("canvas").boundingBox();
const cx = boite.x + boite.width / 2, cy = boite.y + boite.height / 2;
await page.mouse.move(cx, cy, { steps: 3 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 40, cy + 20, { steps: 3 });
await page.keyboard.type(EN ? "4.5;3.25" : "4,5;3,25");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
await page.keyboard.press("Space");

// --- Sans point ni repère -------------------------------------------------------------------------------------------
await panneau();
check("sans point : écart non évalué, avec le motif", (await max()) === "non-evalue" && (await q("motif", "aucun-point").count()) === 1);
check("aucun champ prérempli", (await page.locator("[data-planche-controle-position-champ]").evaluateAll((l) => l.every((e) => e.value === ""))));
check("sans repère déclaré : rien ne s'ajoute, la raison est dite", (await q("ajouter").isDisabled()) && (await q("repere-absent").count()) === 1);
await capture("1-sans-point");

const base = async (systeme) => {
  for (const [c, x] of Object.entries({ e: "1000", n: "2000", systeme, rotation: "0" })) await page.locator(`[data-planche-point-de-base-champ="${c}"]`).fill(x);
  await page.locator("[data-planche-point-de-base-enregistrer]").click();
  await page.waitForFunction((s) => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systeme === s, systeme);
};
await base("Système A");

// --- Saisie refusée, puis deux points -------------------------------------------------------------------------------
const B1 = { nom: "B1", a: "1000,01", b: "2030", x: "0", y: "30", source: "Plan de bornage" };
await remplir({ ...B1, source: "" });
await q("ajouter").click();
check("un point sans source est refusé, avec le motif", (await q("erreur", "source").innerText()).length > 20 && (await nombrePoints()) === 0);
await remplir({ source: B1.source });
await q("ajouter").click();
await attendrePoints(1);
check("un seul point : son écart est mesuré, le plus grand reste non évalué", Math.abs(Number(await q("ecart").getAttribute("data-planche-controle-position-ecart")) - 0.01) < 1e-6 && (await q("motif", "un-seul-point").count()) === 1);

const arete = await page.evaluate(() => {
  const m = window.fadiPlanche.modele().racine;
  const a = Object.values(m.aretes).find((a) => { const p = m.sommets[a.a].position, q = m.sommets[a.b].position; return Math.hypot(p.x, p.y) > 0.5 && Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > 1; });
  return { id: a.id, p: m.sommets[a.a].position };
});
check("sans arête choisie, les extrémités sont grisées", await q("extremite", "1").isDisabled());
await page.evaluate((id) => window.fadiPlanche.choisir([id]), arete.id);
await page.waitForFunction(() => !document.querySelector('[data-planche-controle-position-extremite="1"]')?.disabled);
await q("extremite", "1").click();
const lu = await Promise.all(["x", "y"].map((c) => q("champ", c).inputValue()));
const nombre = (s) => Number(s.replace(/\s/g, "").replace("−", "-").replace(",", "."));
check("l'extrémité de l'arête choisie remplit x et y", Math.abs(nombre(lu[0]) - arete.p.x) < 0.001 && Math.abs(nombre(lu[1]) - arete.p.y) < 0.001, lu.join(" ; "));

await remplir({ nom: "B2", a: "1040,02", b: "1999,97", x: "40", y: "0", source: "Plan de bornage" });
await capture("2-saisie");
await q("ajouter").click();
await attendrePoints(2);
const evalue = Number(await max());
check("deux points : écart le plus grand 0,036 m, au point B2", Math.abs(evalue - Math.hypot(0.02, 0.03)) < 1e-6 && (await page.locator(".planche-controle-position-bilan").innerText()).includes("B2"), evalue);
const texte = await page.locator("[data-planche-controle-position]").innerText();
check(EN ? "nombres et textes en anglais" : "nombres et textes en français", EN ? texte.includes("0.036 m") && /Largest gap/.test(texte) && !/Écart|Parcelle/.test(texte) : texte.includes("0,036 m") && /Écart le plus grand/.test(texte));
await capture("3-deux-points");

// --- Retrait, Annuler, alignement -----------------------------------------------------------------------------------
const retirer = page.locator('[data-planche-controle-position-point="B1"] [data-planche-controle-position-retirer]');
const zone = await retirer.boundingBox();
check("retirer : zone de toucher de 44 px", zone.width >= 44 && zone.height >= 44, `${zone.width} × ${zone.height}`);
await retirer.click();
await attendrePoints(1);
await vue.focus();
await page.keyboard.press("Control+z");
await attendrePoints(2);
check("Annuler rend le point retiré", (await max()) === String(evalue));
await retirer.click();
await attendrePoints(1);
await remplir({ nom: "B3", a: "1020", b: "2000", x: "20", y: "0", source: "Plan de bornage" });
await q("ajouter").click();
await attendrePoints(2);
check("points alignés avec l'origine : non évalué, et ce qu'il faut ajouter", (await max()) === "non-evalue" && /hors de cette ligne|off that line/.test(await q("motif", "points-alignes").innerText()));
await capture("4-points-alignes");
for (let k = 0; k < 2; k += 1) { await vue.focus(); await page.keyboard.press("Control+z"); }
check("deux Annuler rendent les deux premiers points", (await max()) === String(evalue));

// --- Autre système, puis rechargement -------------------------------------------------------------------------------
await base("Système B");
check("autre système au point de base : les deux points sont non évalués", (await max()) === "non-evalue" && (await q("motif-point", "autre-systeme").count()) === 2);
await capture("5-autre-systeme");
await base("Système A");
await page.waitForTimeout(2500); // Enregistrement local différé de la Planche.
await ouvrir();
await attendrePoints(2);
await panneau();
check("après rechargement, les points et l'écart sont là", (await max()) === String(evalue));
const deborde = await page.locator("[data-planche-controle-position]").evaluate((e) => e.scrollWidth - e.clientWidth);
check("rien ne déborde du panneau", deborde <= 0, deborde);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette « Écart entre la parcelle et le bâtiment » : tout est vert.");
process.exit(echecs ? 1 : 0);
