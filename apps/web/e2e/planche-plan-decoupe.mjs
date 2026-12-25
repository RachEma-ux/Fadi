/**
 * Recette « Optimiser la découpe » de la Planche (famille F08, lot 2 ; maquettes `analyses/familles/F08-Bois-agencement/
 * maquettes/f08-lot2a`, `2b`, validation 101 du 5 décembre 2026) :
 * - trois panneaux posés (deux 600 × 400, un 800 × 400 chanté 2 mm), format brut 2800 × 2070 saisi dans la Liste de débit ;
 * - porte Mise en page (Ctrl+Maj+Espace, Maj+S) : O ouvre le panneau Plan de coupe ; sans trait de scie, « non évalué » ;
 * - trait de scie 4 mm, Optimiser : 1 format, 3 pièces sur 3, chute 86 % · 5,00 m² ; plan dans la vue (3 pièces, 5 coupes
 *   numérotées : refente, tronçonnages, affleurage) ; barre d'état ; rien n'est écrit dans le modèle ;
 * - Maj+S, Maj+O : `plans-de-coupe.pdf`, une page A4 paysage ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-plan-decoupe node apps/web/e2e/planche-plan-decoupe.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-plan-decoupe";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `plan-decoupe-${Date.now()}@example.com`, "planche-plan-decoupe-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const P = (f, a) => page.evaluate(f, a);
const pas = () => P(() => window.fadiPlanche.pas());
const panneauxDuModele = () => P(() => Object.values(window.fadiPlanche.modele().definitions).filter((d) => d.panneau).map((d) => ({ id: d.id, ...d.panneau })));
const vue = page.locator("[data-planche-vue]");
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, { ...p, z: 0 });
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
const survoler = async (p) => {
  const e = await pointVisiblePlanche(page, { ...p, z: 0 });
  await page.mouse.move(e.x, e.y, { steps: 4 });
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
};
const fermer = async () => {
  const b = page.locator(".canevas-fermer").first();
  if (await b.count()) await b.evaluate((x) => x.click());
};

// --- Une matière (Maj+M, M), active pour l'outil Panneau ------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
await page.keyboard.press("m");
const pMat = page.locator("[data-planche-panneau='materiaux']");
await pMat.waitFor();
await pMat.locator("[data-planche-materiau-nom]").fill("Chêne plaqué 19");
await pMat.locator("[data-planche-materiau-creer]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((m) => m.nom === "Chêne plaqué 19"));
const chene = await P(() => Object.values(window.fadiPlanche.modele().annotations.materiaux).find((m) => m.nom === "Chêne plaqué 19").id);
await page.waitForFunction((id) => window.fadiPlanche.materiau() === id, chene);
check("matière créée et active", true);
await fermer();

// --- Trois panneaux : deux 600 × 400, un 800 × 400 --------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:panneau']").waitFor();
await page.keyboard.press("1");
await page.waitForFunction(() => window.fadiPlanche.outil() === "panneau");
await vue.focus();
await saisir("0,019");
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.epaisseur === 0.019);
for (const [x, L] of [[0, "0,6"], [1, "0,6"], [2, "0,8"]]) {
  const n = (await panneauxDuModele()).length;
  await cliquer({ x, y: 0 });
  await survoler({ x: x + 0.5, y: 0 });
  await saisir(`${L};0,4`);
  await page.waitForFunction((k) => Object.values(window.fadiPlanche.modele().definitions).filter((d) => d.panneau).length === k, n + 1);
}
const poses = await panneauxDuModele();
const occs = await P(() => Object.values(window.fadiPlanche.modele().racine.occurrences).map((o) => ({ id: o.id, def: o.definition, materiau: o.materiau ?? null })));
check("trois panneaux posés, matière de la matière active", poses.length === 3 && occs.every((o) => o.materiau === chene), JSON.stringify(occs));

// --- Chant avant 2 mm sur le panneau de 800 (Info entité) --------------------------------------------------------------------
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Space");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
const grand = poses.find((p) => Math.abs(p.longueur - 0.8) < 1e-9);
const occGrand = occs.find((o) => o.def === grand.id).id;
await P((id) => window.fadiPlanche.choisir([id]), occGrand);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "panneau");
await info.locator("[data-planche-info-panneau]").waitFor();
const chant = info.locator("[data-planche-info-panneau-chant-epaisseur='L1']");
await chant.fill("2");
await chant.press("Enter");
await page.waitForFunction((def) => window.fadiPlanche.modele().definitions[def].panneau.chants.L1?.epaisseur === 0.002, grand.id);
check("chant L1 2 mm sur le panneau de 800", true);
await fermer();
await P(() => window.fadiPlanche.choisir([]));

// --- Format brut dans la Liste de débit, onglet Panneaux -------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Alt+Shift+T");
const debit = page.locator("[data-planche-debit]");
await debit.waitFor();
await debit.locator("[data-planche-debit-onglet='panneaux']").click();
const format = debit.locator(`[data-planche-debit-format='${chene}']`);
await format.fill("2800 × 2070");
await format.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.materiaux[id].format?.longueur === 2.8, chene);
check("format brut 2800 × 2070 saisi", true);
await fermer();

// --- Porte Mise en page : O, sans trait de scie -----------------------------------------------------------------------------
const etat = page.locator("[data-planche-etat]");
const pas0 = await pas();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+S");
await page.locator("[data-planche-deux-temps-commande='optimiser-decoupe']").waitFor();
check("porte Mise en page : Optimiser la découpe et Exporter les plans de coupe", (await page.locator("[data-planche-deux-temps-commande='exporter-plans-decoupe']").count()) === 1);
await page.keyboard.press("o");
const plan = page.locator("[data-planche-decoupe]");
await plan.waitFor();
await page.waitForFunction(() => document.querySelector("[data-planche-decoupe-chute]") !== null);
const chute0 = (await plan.locator("[data-planche-decoupe-chute]").first().textContent()) ?? "";
check("sans trait de scie : chute non évaluée, aucun plan dans la vue", chute0.includes("non évaluée") && (await page.locator("[data-planche-decoupe-vue]").count()) === 0, chute0);
check("note : trait de scie non saisi", ((await plan.locator("[data-planche-decoupe-note]").first().textContent()) ?? "").includes("trait de scie non saisi"));
check("barre d'état : découpe non évaluée", ((await etat.textContent()) ?? "").includes("Découpe non évaluée : Chêne plaqué 19."), (await etat.textContent()) ?? "");
check("export indisponible sans plan", await plan.locator("[data-planche-commande='exporter-plans-decoupe']").isDisabled());

// --- Trait de scie 4 mm, Optimiser ------------------------------------------------------------------------------------------
await plan.locator("[data-planche-decoupe-trait]").fill("4");
await plan.locator("[data-planche-decoupe-attente]").waitFor();
await plan.locator("[data-planche-commande='optimiser-decoupe']").click();
await page.locator("[data-planche-decoupe-vue]").waitFor();
const ligne = plan.locator(`[data-planche-decoupe-ligne='${chene}']`);
const resume = { formats: await ligne.locator("[data-planche-decoupe-formats]").textContent(), placees: await ligne.locator("[data-planche-decoupe-placees]").textContent(), chute: await ligne.locator("[data-planche-decoupe-chute]").textContent() };
check("résumé : 1 format, 3 sur 3 · 2 lignes, chute 86 % · 5,00 m²", resume.formats === "1" && resume.placees === "3 sur 3 · 2 lignes" && resume.chute === "86 % · 5,00 m²", JSON.stringify(resume));
const piecesVue = await page.locator("[data-planche-decoupe-piece]").count();
const coupes = await page.locator("[data-planche-decoupe-coupe]").evaluateAll((g) => g.map((x) => `${x.getAttribute("data-planche-decoupe-coupe")}:${x.getAttribute("data-genre")}`));
check("plan dans la vue : 3 pièces, 5 coupes dans l'ordre", piecesVue === 3 && coupes.join(",") === "1:refente,2:tronconnage,3:tronconnage,4:tronconnage,5:affleurage", coupes.join(","));
check("légende des coupes", ((await page.locator("[data-planche-decoupe-legende]").textContent()) ?? "") === "Coupes numérotées dans l'ordre : 1 refente, 2 à 4 tronçonnages, 5 affleurage.", (await page.locator("[data-planche-decoupe-legende]").textContent()) ?? "");
const piecesTable = await plan.locator("[data-planche-decoupe-pieces] tbody tr").evaluateAll((tr) => tr.map((x) => [...x.querySelectorAll("td")].map((td) => td.textContent).join("|")));
check("pièces du format 1 : 800,0 × 398,0 puis 600,0 × 400,0 · 2, fil L verrouillé", piecesTable.length === 2 && piecesTable[0].includes("800,0 × 398,0|L verrouillé") && piecesTable[1].includes("· 2|600,0 × 400,0|L verrouillé"), piecesTable.join(" / "));
check("barre d'état : découpe optimisée", ((await etat.textContent()) ?? "").includes("Découpe optimisée : 1 format, 3 pièces placées, chute 86 % (Chêne plaqué 19)."), (await etat.textContent()) ?? "");
check("rien n'est écrit dans le modèle", (await pas()) === pas0);
await page.screenshot({ path: `${OUT}/1-plan-de-coupe.png` });

// --- Maj+S, Maj+O : plans-de-coupe.pdf --------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+S");
await page.locator("[data-planche-deux-temps-commande='exporter-plans-decoupe']").waitFor();
const [telechargement] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Shift+O")]);
const chemin = `${OUT}/plans-de-coupe.pdf`;
await telechargement.saveAs(chemin);
const pdf = readFileSync(chemin, "latin1");
check("nom du fichier : plans-de-coupe.pdf", telechargement.suggestedFilename() === "plans-de-coupe.pdf", telechargement.suggestedFilename());
check("PDF : une page A4 paysage", pdf.startsWith("%PDF") && (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length === 1 && /\/MediaBox\s*\[\s*0\s+0\s+841\.88/.test(pdf));
await page.waitForFunction(() => (document.querySelector("[data-planche-etat]")?.textContent ?? "").includes("plans-de-coupe.pdf enregistré : 1 page (1 format)."));
check("barre d'état : plans-de-coupe.pdf enregistré", true);
await page.screenshot({ path: `${OUT}/2-export.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette plan de coupe : tout est vert");
