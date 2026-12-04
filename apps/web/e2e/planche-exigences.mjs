/**
 * Recette « Vérifier les exigences BIM » de la Planche (famille F16 BIM, lot 5, point 87 validé le 30.11.2026 ;
 * maquettes `analyses/familles/F16-BIM/maquettes/f16-lot-5a-administration.png` et `f16-lot-5b-verifier.png`). Ensemble
 * d'essai seulement (aucune exigence réelle), effacé au début et à la fin.
 * - Extensions › Administration : nom, édition et source saisis, fichier CSV (classe ; jeu ; propriété ; table exigée) jugé
 *   sans rien écrire (exigences, classes, ligne refusée pour classe inconnue), puis rangé après accord ; listé, archivé ;
 * - Planche : composant « Poteau » classé IfcColumn, composant « Bloc » générique ; Ctrl+Maj+Espace, Maj+I, X ouvre la
 *   section « Exigences BIM » du Contrôle ; sans ensemble, seuls les génériques sont comptés ; l'ensemble choisi est copié
 *   dans la Planche en un pas ; quatre rubriques comptées, Sélectionner, Précédent / Suivant ; rien n'est corrigé ;
 * - « IFC structuré » : constat des exigences qui signale sans bloquer ; Maj+U exporte ; aucune erreur JavaScript.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-exigences node apps/web/e2e/planche-exigences.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-exigences";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL attendu : la recette promeut son compte en administrateur de la plateforme.");
  process.exit(1);
}
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const ENSEMBLE = "Ensemble de recette";
const nettoyer = () => sql.query("DELETE FROM sandbox_exigences_ensembles WHERE nom = $1", [ENSEMBLE]);
await nettoyer();
// Ensemble d'essai : aucune exigence réelle. « IfcFoo » n'est pas une classe IFC : une ligne refusée.
const CSV = ["classe;jeu;propriété;table exigée", "IfcColumn;Jeu de recette;Porteur;", "IfcColumn;;;Table de recette", "IfcFoo;;;Table de recette"].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const telechargements = [];
  page.on("download", (d) => telechargements.push(d));
  const email = `exigences-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-exigences-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  // La session de la recette est tenue pour ouverte avec le second facteur (l'enrôlement est recetté par comptes-admin.mjs).
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : essai, puis rangement.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-exigences]");
  await section.waitFor();
  check("bouton du fichier inactif tant que nom, édition et source manquent", await section.locator("[data-admin-exigences-choisir]").isDisabled());
  await section.locator("[data-admin-exigences-nom]").fill(ENSEMBLE);
  await section.locator("[data-admin-exigences-edition]").fill("2026");
  await section.locator("[data-admin-exigences-source]").fill("Fichier de recette");
  await section.locator("[data-admin-exigences-fichier]").setInputFiles({ name: "recette-exigences.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  const essai = section.locator("[data-admin-exigences-essai]");
  await essai.waitFor();
  const texteEssai = (await essai.textContent()) ?? "";
  const refus = (await section.locator("[data-admin-exigences-refus]").textContent()) ?? "";
  const ranges = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_exigences_ensembles WHERE nom = $1", [ENSEMBLE])).rows[0].n);
  check("essai : 2 exigences sur 1 classe, rien n'est écrit", texteEssai.includes("2 exigence(s) lue(s) sur 1 classe(s)") && (await ranges()) === 0, texteEssai);
  check("essai : ligne 4 refusée, classe IFC inconnue", refus.includes("1 ligne(s) refusée(s)") && refus.includes("ligne 4 « IfcFoo » : classe IFC inconnue"), refus);
  await page.screenshot({ path: `${OUT}/1-administration-essai.png` });
  await section.locator("[data-admin-exigences-ranger]").click();
  await section.locator("[data-admin-exigences-range]").waitFor();
  const ligne = section.locator(`[data-admin-exigences-ligne="${ENSEMBLE} 2026"]`);
  await ligne.waitFor();
  check("rangé : ensemble en base, listé avec sa source, son nombre d'exigences et son fichier", (await ranges()) === 1 && ((await ligne.textContent()) ?? "").includes("Fichier de recette") && ((await ligne.textContent()) ?? "").includes("recette-exigences.csv"), (await ligne.textContent()) ?? "");
  await page.screenshot({ path: `${OUT}/2-administration-range.png` });
  await ligne.locator("[data-admin-exigences-telecharger]").click();
  for (let i = 0; i < 50 && telechargements.length < 1; i++) await page.waitForTimeout(100);
  const archive = telechargements.length ? readFileSync(await telechargements.shift().path(), "utf8") : "";
  check("fichier archivé téléchargé tel quel", archive === CSV);

  // ——— 2. Planche : composant Poteau classé IfcColumn, composant Bloc générique.
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const vue = page.locator("[data-planche-vue]");
  const saisir = async (t) => {
    await page.keyboard.type(t);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
  };
  const viser = async (p) => {
    const e = await pointVisiblePlanche(page, p);
    await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
    await page.mouse.move(e.x, e.y, { steps: 3 });
    return e;
  };
  const deuxTemps = async (touche) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press(touche);
    await page.waitForTimeout(80);
  };
  const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const boite = async (x0, y0, nom, occurrences) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.fadiPlanche.choisir([]));
    const avant = await faces();
    await vue.focus();
    await page.keyboard.press("l");
    await viser({ x: x0 + 0.5, y: y0 + 0.5, z: 0 });
    for (const p of [`[${x0};${y0};0]`, `[${x0 + 1};${y0};0]`, `[${x0 + 1};${y0 + 1};0]`, `[${x0};${y0 + 1};0]`, `[${x0};${y0};0]`]) await saisir(p);
    await page.keyboard.press("Escape");
    await page.keyboard.press("p");
    const c = await pointVisiblePlanche(page, { x: x0 + 0.5, y: y0 + 0.5, z: 0 });
    await page.mouse.move(c.x, c.y, { steps: 4 });
    await page.mouse.click(c.x, c.y);
    await page.mouse.move(c.x, c.y - 60, { steps: 6 });
    await saisir("1");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n + 6, avant, { timeout: 8000 });
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const c = window.fadiPlanche.modele().racine;
      window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]);
    });
    await vue.focus();
    await page.keyboard.press("g");
    await page.locator("[data-planche-composant-nom]").fill(nom);
    await page.locator("[data-planche-composant-creer]").click();
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n, occurrences);
    return page.evaluate((n) => {
      const m = window.fadiPlanche.modele();
      return Object.keys(m.racine.occurrences).find((id) => m.definitions[m.racine.occurrences[id].definition].nom === n);
    }, nom);
  };
  const poteau = await boite(10, 0, "Poteau", 1);
  const bloc = await boite(10, -4, "Bloc", 2);
  check("composants Poteau et Bloc posés", !!poteau && !!bloc);
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), poteau);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+I");
  await page.locator("[data-planche-deux-temps-commande='classer-objet-ifc']").waitFor();
  await page.keyboard.press("c");
  await page.locator("[data-planche-info-bim-choix]").selectOption("IfcColumn");
  await page.waitForFunction((id) => {
    const m = window.fadiPlanche.modele();
    return m.definitions[m.racine.occurrences[id].definition].classeIfc?.classe === "IfcColumn";
  }, poteau);

  // ——— 3. Extension « Contrôle et nettoyage » activée ; Ctrl+Maj+Espace, Maj+I, X : section « Exigences BIM ».
  const racine = page.locator("[data-sandbox-planche]");
  await page.keyboard.press("Escape");
  await racine.locator("[data-planche-menu-ouvrir]").click();
  await racine.locator('[data-planche-menu-item="extensions"]').click();
  await racine.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await deuxTemps("Shift+I");
  await page.locator("[data-planche-deux-temps-commande='verifier-exigences-bim']").waitFor();
  await page.keyboard.press("x");
  const sx = page.locator("[data-planche-exigences]");
  await sx.waitFor();
  check("Maj+I, X ouvre le Contrôle sur la section Exigences BIM", (await page.evaluate(() => window.fadiPlanche.panneau())) === "controle");
  const titre = (await sx.locator("h4").textContent()) ?? "";
  check("titre et raccourci montrés", titre.includes("Exigences BIM") && titre.includes("Maj+I") && titre.includes("X"), titre);
  const choix = sx.locator("[data-planche-exigences-ensemble]");
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-exigences-ensemble] option").length >= 2);
  const options = await choix.locator("option").allTextContents();
  check("ensembles proposés : « aucune exigence (page d'administration) » puis l'ensemble rangé", options[0] === "aucune exigence (page d'administration)" && options.includes(`${ENSEMBLE} 2026 (2 exigence(s))`), options.join(" | "));
  const compte = async () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-planche-exigences-compte]")].map((e) => [e.getAttribute("data-planche-exigences-compte"), Number(e.textContent)])));
  const sans = await compte();
  check("sans ensemble : seuls les objets génériques sont comptés (Bloc)", JSON.stringify(sans) === JSON.stringify({ generiques: 1, code: 0, propriete: 0, "non-evaluee": 0 }), JSON.stringify(sans));
  const pas0 = await pas();
  await choix.selectOption({ label: `${ENSEMBLE} 2026 (2 exigence(s))` });
  await page.waitForFunction(() => !!window.fadiPlanche.modele().annotations?.exigencesBim);
  const copie = await page.evaluate(() => window.fadiPlanche.modele().annotations.exigencesBim);
  check("ensemble copié dans la Planche (nom, édition, source, exigences), en un pas", copie.nom === ENSEMBLE && copie.edition === "2026" && copie.source === "Fichier de recette" && copie.exigences.length === 2 && (await pas()) === pas0 + 1, JSON.stringify(copie));
  await page.waitForFunction(() => document.querySelector("[data-planche-exigences]")?.getAttribute("data-planche-exigences") === "3");
  const avec = await compte();
  check("quatre rubriques : 1 générique, 1 code absent, 1 propriété absente, 0 non évaluée", JSON.stringify(avec) === JSON.stringify({ generiques: 1, code: 1, propriete: 1, "non-evaluee": 0 }), JSON.stringify(avec));
  const position = (await sx.locator("[data-planche-exigences-position]").textContent()) ?? "";
  check("3 écarts sur 2 objets", position.includes("3 écart(s) sur 2 objet(s)"), position);
  const modeleAvant = JSON.stringify(await modele());
  await sx.locator("[data-planche-exigences-suivant]").click();
  await sx.locator("[data-planche-exigences-point]").waitFor();
  const point = (await sx.locator("[data-planche-exigences-point]").textContent()) ?? "";
  const sel1 = await page.evaluate(() => window.fadiPlanche.selection());
  check("Suivant : écart 1 / 3, le Bloc générique sélectionné", point.includes("1 / 3") && point.includes("Objet générique : Bloc (IfcBuildingElementProxy)") && sel1.length === 1 && sel1[0] === bloc, point);
  await sx.locator("[data-planche-exigences-suivant]").click();
  await sx.locator("[data-planche-exigences-suivant]").click();
  const point3 = (await sx.locator("[data-planche-exigences-point]").textContent()) ?? "";
  check("écart 3 / 3 : propriété exigée absente sur le Poteau", point3.includes("3 / 3") && point3.includes("Propriété exigée absente : Poteau (IfcColumn) sans Jeu de recette.Porteur"), point3);
  await sx.locator("[data-planche-exigences-precedent]").click();
  const point2 = (await sx.locator("[data-planche-exigences-point]").textContent()) ?? "";
  check("Précédent : écart 2 / 3, code de Table de recette absent", point2.includes("2 / 3") && point2.includes("sans code de Table de recette"), point2);
  await sx.locator("[data-planche-exigences-selectionner='generiques']").click();
  const sel2 = await page.evaluate(() => window.fadiPlanche.selection());
  check("Sélectionner une rubrique : ses objets sélectionnés", sel2.length === 1 && sel2[0] === bloc, JSON.stringify(sel2));
  check("rien n'est corrigé (modèle inchangé, aucun pas)", JSON.stringify(await modele()) === modeleAvant && (await pas()) === pas0 + 1);
  const debord = await page.evaluate(() => {
    const s = document.querySelector("[data-planche-exigences]");
    const droite = s?.getBoundingClientRect().right ?? 0;
    return [...(s?.querySelectorAll("*") ?? [])].filter((e) => e.getBoundingClientRect().right > droite + 1).map((e) => e.outerHTML.slice(0, 80));
  });
  check("la section tient dans la largeur du panneau", debord.length === 0, JSON.stringify(debord));
  await sx.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/3-exigences.png` });

  // ——— 4. IFC structuré : constat qui signale sans bloquer, export possible.
  await deuxTemps("u");
  const exp = page.locator("[data-planche-ifc]");
  await exp.waitFor();
  await deuxTemps("Shift+K");
  await page.waitForFunction(() => (document.querySelector("[data-planche-ifc-constats]")?.getAttribute("data-planche-ifc-constats") ?? "") !== "");
  const constat = exp.locator("[data-planche-ifc-constat='exigences']");
  const texteConstat = (await constat.textContent()) ?? "";
  check("constat : Exigences BIM (ensemble) 3 écarts sur 2 objets, détail dans Contrôle", texteConstat.includes(`Exigences BIM (${ENSEMBLE} 2026) : 3 écart(s) sur 2 objet(s) ; détail dans Contrôle (Maj+I, X)`) && ((await constat.getAttribute("class")) ?? "").includes("est-attention"), texteConstat);
  check("export possible", await exp.locator("[data-planche-commande='exporter-ifc']").isEnabled());
  await page.screenshot({ path: `${OUT}/4-ifc.png` });
  await deuxTemps("Shift+U");
  for (let i = 0; i < 100 && telechargements.length < 1; i++) await page.waitForTimeout(100);
  const ifc = telechargements.length ? readFileSync(await telechargements.shift().path(), "utf8") : "";
  check("Maj+U : le fichier IFC est écrit malgré les écarts", ifc.startsWith("ISO-10303-21;") && ifc.includes("IFCCOLUMN("));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  await nettoyer();
  await sql.end();
}
if (echecs > 0) {
  console.error(`Recette des exigences BIM : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette des exigences BIM : tous les contrôles passent.");
