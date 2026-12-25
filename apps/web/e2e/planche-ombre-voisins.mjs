/**
 * Recette « Ombre sur les voisins » de la Planche (famille F17 « Analyses », lot 5 ; maquettes
 * `analyses/familles/F17-Analyses/maquettes/f17-lot5/f17-lot5a-designation.png`, `f17-lot5b-avant-apres.png` et
 * `f17-lot5c-carte-difference.png`, validées le 5 décembre 2026, n° 103) :
 * - voisin (objet) et projet (objet) pris dans la sélection ; refus motivés : sans Emplacement, sans voisin, sans projet,
 *   voisin qui fait partie du projet, plafond de points ;
 * - calcul (Ctrl+Maj+Espace, Maj+T, Maj+N) hors du fil principal : une tour posée au sud du voisin le 21 décembre lui
 *   ajoute de l'ombre sur toute sa façade sud, pas sur sa façade nord ; tableau par face et par date, carte de différence
 *   et légende commune (points sans ombre ajoutée en gris neutre), carte avant / après, hypothèses, « Conformité : non
 *   évaluée », seuil comparé seulement avec sa source ; le modèle n'est pas modifié ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ombre-voisins node apps/web/e2e/planche-ombre-voisins.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ombre-voisins";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text().slice(0, 300));
});
await inscrireDansLaPage(page, `ombre-voisins-${Date.now()}@example.com`, "planche-ombre-voisins-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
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
  await page.waitForTimeout(120);
};
const icone = async (id) => {
  await racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
  await page.waitForTimeout(200);
};
const commande = async (...touches) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press("Shift+T");
  await page.waitForTimeout(80);
  for (const t of touches) await page.keyboard.press(t);
  await page.waitForTimeout(300);
};
/** Boîte (x0, y0, largeur sur x, profondeur sur y, hauteur) tirée de la géométrie libre, puis groupée (Ctrl+G). */
const boiteGroupee = async (x0, y0, a, b, h) => {
  const avant = Object.keys((await modele()).racine.occurrences);
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer({ x: x0, y: y0, z: 0 });
  await survoler({ x: x0 + a / 2, y: y0 + b / 2, z: 0 });
  await saisir(`${a};${b}`);
  await page.keyboard.press("p");
  await cliquer({ x: x0 + a / 2, y: y0 + b / 2, z: 0 });
  await saisir(String(h));
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const r = window.fadiPlanche.modele().racine;
    window.fadiPlanche.choisir([...Object.keys(r.faces), ...Object.keys(r.aretes)]);
  });
  await vue.focus();
  await page.keyboard.press("Control+g");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n, avant.length + 1);
  await page.keyboard.press("Escape");
  return Object.keys((await modele()).racine.occurrences).find((id) => !avant.includes(id));
};

// Voisin 4 × 2 × 3 m (y de 8 à 10) et tour du projet 4 × 2 × 12 m posée 2 m au sud (y de 4 à 6).
const voisin = await boiteGroupee(0, 8, 4, 2, 3);
const projet = await boiteGroupee(0, 4, 4, 2, 12);
check("voisin et projet groupés, deux objets", !!voisin && !!projet && voisin !== projet);

await icone("ombres");
const section = racine.locator("[data-planche-ombre-voisins]");
await section.waitFor();
const bouton = section.locator('[data-planche-commande="ombre-voisins"]');
const refus = section.locator("[data-planche-voisins-refus]");
check("Lot 5 : bouton « Calculer » avec son raccourci", (await bouton.innerText()).includes("Maj+T, Maj+N"), await bouton.innerText());
check("Lot 5 : sans voisin ni projet, « Calculer » refusé", await bouton.isDisabled());

// 1. Désignation : sélection vide refusée, voisin par objet, voisin pris comme projet (chevauchement), puis le projet.
await choisir([]);
await section.locator("[data-planche-voisins-prendre-voisins]").click();
check("Lot 5 : sélection vide, refus motivé (voisins)", (await refus.innerText()).includes("voisin"), await refus.innerText());
await choisir([voisin]);
await section.locator("[data-planche-voisins-prendre-voisins]").click();
check("Lot 5 : voisin désigné, 5 faces (celle du dessous écartée)", (await section.locator("[data-planche-voisins-voisins] b").innerText()).includes("(5 faces)"), await section.locator("[data-planche-voisins-voisins] b").innerText());
check("Lot 5 : sans Emplacement, refus motivé", (await refus.innerText()).includes("Emplacement"), await refus.innerText());
await choisir([projet]);
await section.locator("[data-planche-voisins-prendre-projet]").click();
check("Lot 5 : projet désigné, 1 objet", (await section.locator("[data-planche-voisins-projet] b").innerText()).includes("(1 objet)"), await section.locator("[data-planche-voisins-projet] b").innerText());
check("Lot 5 : sans Emplacement, « Calculer » refusé", await bouton.isDisabled());
await page.screenshot({ path: `${OUT}/1-designation.png` });

// Emplacement (exemple de recette), fuseau Europe/Zurich.
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await icone("emplacement");
const lieu = racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Parcelle exemple"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForTimeout(400);
await icone("ombres");
await racine.locator("[data-planche-ombres-fuseau]").selectOption("Europe/Zurich");
await page.waitForTimeout(300);
// Le voisin pris aussi comme projet : refus motivé (chevauchement), puis le projet est rétabli.
await choisir([voisin]);
await section.locator("[data-planche-voisins-prendre-projet]").click();
check("Lot 5 : voisin pris comme projet, refus motivé (chevauchement)", (await refus.innerText()).includes("fait partie du projet"), await refus.innerText());
await choisir([projet]);
await section.locator("[data-planche-voisins-prendre-projet]").click();

// 2. Grille au pas commun (Mesures) : plafond de points refusé, puis 1 m.
const points = async () => (await section.locator("[data-planche-voisins-points] b").innerText()).replace(/\s/g, "");
check("Lot 5 : grille au pas de 1 m sur les 5 faces du voisin (44 points)", (await points()) === "44/2000", await points());
await section.locator("[data-planche-voisins-pas]").click();
await vue.focus();
await saisir("0,1");
check("Lot 5 : plafond de points dépassé, refus motivé", (await refus.innerText()).includes("4400"), await refus.innerText());
await saisir("1");
await page.keyboard.press("Escape");
check("Lot 5 : pas revenu à 1 m", (await points()) === "44/2000", await points());

// 3. Dates : le 21 décembre seul (les deux autres retirées), pas de 30 min.
for (const d of ["3-20", "6-21"]) await section.locator(`[data-planche-voisins-date="${d}"]`).click();
await section.locator("[data-planche-voisins-pas-minutes]").selectOption("30");
await page.waitForTimeout(200);
check("Lot 5 : une date, 48 instants annoncés", (await section.locator("[data-planche-voisins-instants] b").innerText()).replace(/\s/g, "") === "48/20000", await section.locator("[data-planche-voisins-instants] b").innerText());
check("Lot 5 : aucun refus avant le calcul", (await refus.count()) === 0);
await section.screenshot({ path: `${OUT}/2-section.png` });

// 4. Calcul (Maj+T, Maj+N) ; résultat entier à la fin seulement.
const avantModele = JSON.stringify(await modele());
await commande("Shift+N");
await section.locator("[data-planche-voisins-tableau]").waitFor({ timeout: 60000 });
// Ligne d'une face par son orientation exacte (« 0° » ne doit pas trouver « 180° »).
const ligne = (orientation) => section.locator("[data-planche-voisins-face]").filter({ has: page.locator("td:nth-child(2)", { hasText: new RegExp(`^${orientation}$`) }) });
const ajoutee = async (orientation) => Number((await ligne(orientation).locator("[data-planche-voisins-ajoutee]").innerText()).replace(",", "."));
check("Lot 5 : une ligne par face du voisin", (await section.locator("[data-planche-voisins-face]").count()) === 5);
check("Lot 5 : façade sud, ombre ajoutée par la tour (> 2 h/j)", (await ajoutee("180°")) > 2, String(await ajoutee("180°")));
check("Lot 5 : façade sud, ombre ajoutée sur toute son aire (12 m²)", (await ligne("180°").locator("[data-planche-voisins-aire-ombre]").innerText()).replace(/\s/g, "") === "12m²", await ligne("180°").locator("[data-planche-voisins-aire-ombre]").innerText());
check("Lot 5 : façade nord, aucune ombre ajoutée", (await ajoutee("0°")) === 0, String(await ajoutee("0°")));
check("Lot 5 : onglet de la date calculée", (await section.locator('[data-planche-voisins-onglet="12-21"]').getAttribute("aria-pressed")) === "true");
check("Lot 5 : hypothèses écrites (dont l'état avant)", (await section.locator("[data-planche-voisins-hypotheses]").innerText()).includes("sans les objets du projet"));
check("Lot 5 : conformité non évaluée", (await section.locator("[data-planche-voisins-conformite] b").innerText()).trim() === "non évaluée");
const legende = page.locator("[data-superposition]");
check("Lot 5 : légende de l'ombre ajoutée, cinq classes et « sans ombre ajoutée »", (await legende.locator("[data-superposition-classe]").count()) === 5 && (await legende.locator("[data-superposition-a-part]").count()) === 1 && (await legende.innerText()).includes("Ombre ajoutée"));
check("Lot 5 : affichage seul, le modèle n'est pas modifié", JSON.stringify(await modele()) === avantModele);
await page.screenshot({ path: `${OUT}/3-carte-difference.png` });

// 5. Carte avant / après : même légende des heures d'ensoleillement, sans la ligne « sans ombre ajoutée ».
await section.locator('[data-planche-voisins-carte="avant"]').click();
await page.waitForTimeout(200);
const legendeAvant = await legende.innerText();
check("Lot 5 : carte avant, légende des heures d'ensoleillement", legendeAvant.includes("Heures d'ensoleillement") && (await legende.locator("[data-superposition-a-part]").count()) === 0, legendeAvant);
await section.locator('[data-planche-voisins-carte="apres"]').click();
await page.waitForTimeout(200);
check("Lot 5 : carte après, même légende que l'avant", (await legende.innerText()) === legendeAvant);
await page.screenshot({ path: `${OUT}/4-carte-apres.png` });

// 6. Seuil : comparaison de l'état après seulement avec sa source, jamais « conforme ».
await section.locator("[data-planche-voisins-seuil]").fill("2");
check("Lot 5 : seuil sans source, refus motivé", (await section.locator("[data-planche-voisins-refus-seuil]").innerText()).includes("source"));
await section.locator("[data-planche-voisins-source]").fill("Seuil d'exemple de la recette");
const comparaison = await section.locator("[data-planche-voisins-comparaison]").innerText();
check("Lot 5 : comparaison au seuil saisi, jamais « conforme »", comparaison.includes("seuil") && !/conforme/i.test(comparaison), comparaison);
await section.screenshot({ path: `${OUT}/5-section-resultat.png` });

// 7. Effacer la carte, puis projet vidé : « Calculer » refusé avec son motif.
// Dessin modifié (annuler, rétablir) : la carte quitte la vue, qui dit pourquoi ; « Recalculer » la refait.
await vue.focus();
await page.keyboard.press("Control+z");
const retiree = page.locator("[data-superposition-retiree]");
await retiree.waitFor();
await page.keyboard.press("Control+y");
check("Lot 5 : carte périmée retirée, avec son motif", (await legende.count()) === 0 && (await retiree.innerText()).includes("Ombre sur les voisins") && (await retiree.locator('[role="status"]').innerText()).length > 10, await retiree.innerText());
await retiree.locator("[data-planche-superposition-recalculer]").click();
await legende.waitFor({ timeout: 60000 });
check("Lot 5 : carte recalculée", (await retiree.count()) === 0 && (await legende.locator("[data-superposition-classe]").count()) === 5);
await section.locator("[data-planche-voisins-effacer]").click();
check("Lot 5 : carte effacée, légende retirée", (await legende.count()) === 0);
await section.locator("[data-planche-voisins-vider-projet]").click();
check("Lot 5 : sans projet, « Calculer » refusé avec son motif", (await bouton.isDisabled()) && ((await bouton.getAttribute("title")) ?? "").includes("projet"), String(await bouton.getAttribute("title")));

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Ombre sur les voisins : tout est vert.");
process.exit(echecs ? 1 : 0);
