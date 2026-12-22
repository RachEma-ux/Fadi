/**
 * Recette « Débit des panneaux » de la Planche (famille F08, lot 1 ; maquettes `analyses/familles/F08-Bois-agencement/
 * maquettes/f08-lot1a`, `1b`, validation 92 du 4 décembre 2026) :
 * - une matière créée (Maj+M, M), puis trois panneaux posés par l'outil Panneau (Maj+B, 1) : deux identiques, un chanté ;
 * - Liste de débit (Alt+Maj+T), onglets Profilés et Panneaux ; onglet Panneaux : deux lignes, cotes au dixième, cote de
 *   débit chants déduits, fil verrouillé ; totaux par matière (format « non évalué », puis saisi en un pas) et chants ;
 * - clic sur une ligne = exactement ses pièces ; Renuméroter agit sur l'onglet ouvert ;
 * - Exporter le CSV (Alt+Maj+X) : `debit-panneaux.csv`, gabarit générique, point décimal ;
 * - Imprimer : mêmes lignes que le CSV, virgule décimale, un seul total à la fin ; fenêtre bloquée annoncée ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-debit-panneaux node apps/web/e2e/planche-debit-panneaux.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { bloquerImpression, imprimer, releverImpressions } from "./lib-impression.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-debit-panneaux";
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
await inscrireDansLaPage(page, `debit-panneaux-${Date.now()}@example.com`, "planche-debit-panneaux-ci-123", BASE);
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

// --- Liste de débit, onglet Panneaux ------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Alt+Shift+T");
const debit = page.locator("[data-planche-debit]");
await debit.waitFor();
const ongletP = debit.locator("[data-planche-debit-onglet='panneaux']");
check("deux onglets : Profilés (0) et Panneaux (3)", ((await debit.locator("[data-planche-debit-onglet='profiles']").textContent()) ?? "").includes("(0)") && ((await ongletP.textContent()) ?? "").includes("(3)"));
await ongletP.click();
await debit.locator("[data-planche-debit-panneaux]").waitFor();
const lignes = debit.locator("[data-planche-debit-panneaux] tbody tr");
const textes = await lignes.evaluateAll((tr) => tr.map((x) => ({ nb: x.querySelector("[data-planche-debit-nombre]")?.textContent, finie: x.querySelector("[data-planche-debit-finie]")?.textContent, coupe: x.querySelector("[data-planche-debit-coupe]")?.textContent, chants: x.querySelector("[data-planche-debit-chants]")?.textContent, fil: x.querySelector("[data-planche-debit-fil]")?.getAttribute("data-planche-debit-fil") })));
const deux = textes.find((x) => x.nb === "2");
const un = textes.find((x) => x.nb === "1");
check("deux lignes : 2 pièces 600,0 × 400,0 × 19,0, et 1 pièce de débit 800,0 × 398,0", textes.length === 2 && deux?.finie === "600,0 × 400,0 × 19,0" && un?.coupe === "800,0 × 398,0" && un?.chants === "2,0 · — · — · —", JSON.stringify(textes));
check("fil le long de la longueur, verrouillé", textes.every((x) => x.fil === "longueur"));
const surface = (await debit.locator(`[data-planche-debit-total-matiere='${chene}'] [data-planche-debit-surface]`).textContent()) ?? "";
check("totaux par matière : surface des cotes de débit 0,80 m²", surface.includes("0,80"), surface);
check("format brut « non évalué » sans saisie", (await debit.locator(`[data-planche-debit-format='${chene}']`).inputValue()) === "" && (await debit.locator(`[data-planche-debit-format='${chene}']`).getAttribute("placeholder")) === "non évalué");
const chantL = (await debit.locator("[data-planche-debit-chant-longueur]").first().textContent()) ?? "";
check("chants par matière : 0,80 m", chantL.includes("0,80"), chantL);
await page.screenshot({ path: `${OUT}/1-onglet-panneaux.png` });

// --- Format brut saisi : un pas ----------------------------------------------------------------------------------------------
const pas0 = await pas();
const format = debit.locator(`[data-planche-debit-format='${chene}']`);
await format.fill("2800 × 2070");
await format.press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.materiaux[id].format?.longueur === 2.8, chene);
check("format brut 2800 × 2070 saisi en un pas", (await pas()) === pas0 + 1 && JSON.stringify(await P((id) => window.fadiPlanche.modele().annotations.materiaux[id].format, chene)) === JSON.stringify({ longueur: 2.8, largeur: 2.07 }));

// --- Clic sur une ligne : exactement ses pièces ---------------------------------------------------------------------------------
const iDeux = textes.indexOf(deux);
await lignes.nth(iDeux).click();
await page.waitForFunction(() => window.fadiPlanche.selection().length === 2);
const sel = await P(() => window.fadiPlanche.selection());
const attendus = occs.filter((o) => o.def !== grand.id).map((o) => o.id).sort();
check("clic sur la ligne de 2 : ses deux pièces sélectionnées", JSON.stringify([...sel].sort()) === JSON.stringify(attendus), sel.join(","));

// --- Renuméroter sur l'onglet ouvert ----------------------------------------------------------------------------------------------
await P(() => window.fadiPlanche.choisir([]));
const pas1 = await pas();
await debit.locator("[data-planche-commande='renumeroter']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.occurrences).every((o) => o.repere));
const reperes = await P(() => Object.values(window.fadiPlanche.modele().racine.occurrences).map((o) => o.repere).sort());
check("Renuméroter : repères des panneaux en un pas (deux P du même numéro)", (await pas()) === pas1 + 1 && reperes.length === 3 && new Set(reperes).size === 2, reperes.join(","));

// --- Export CSV de l'onglet ouvert --------------------------------------------------------------------------------------------------
await vue.focus();
const [telechargement] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Alt+Shift+X")]);
const chemin = `${OUT}/debit-panneaux.csv`;
await telechargement.saveAs(chemin);
const csv = readFileSync(chemin, "utf8");
const lignesCsv = csv.replace(/^﻿/, "").trim().split(/\r\n/);
check("nom du fichier : debit-panneaux.csv", telechargement.suggestedFilename() === "debit-panneaux.csv", telechargement.suggestedFilename());
check(
  "CSV de découpe : BOM, en-tête du gabarit, point décimal, chant par côté",
  csv.startsWith("﻿") &&
    lignesCsv[0] === "Repère;Désignation;Matière;Épaisseur (mm);Longueur de débit (mm);Largeur de débit (mm);Quantité;Fil;Chant L1;Chant L2;Chant l1;Chant l2" &&
    lignesCsv.some((l) => /;Chêne plaqué 19;19\.0;600\.0;400\.0;2;longueur;;;;$/.test(l)) &&
    lignesCsv.some((l) => /;Chêne plaqué 19;19\.0;800\.0;398\.0;1;longueur;2\.0;;;$/.test(l)),
  lignesCsv.join(" | "),
);
await page.screenshot({ path: `${OUT}/2-export.png` });

// --- Impression de l'onglet ouvert ---------------------------------------------------------------------------------------------------
await releverImpressions(page);
const boutonImprimer = debit.locator("[data-planche-debit-imprimer]");
const feuille = await imprimer(page, boutonImprimer);
const attenduesImprimees = lignesCsv.slice(1).map((l) => l.split(";").map((c) => c.replace(/^(\d+)\.(\d+)$/, "$1,$2")));
check("Imprimer : panneaux en français, mêmes lignes que le CSV avec la virgule décimale", feuille?.langue === "fr" && feuille.entetes.length === 12
  && feuille.lignes.length === 2 && feuille.lignes.every((l, i) => l.every((c, j) => j === 7 ? c.length > 0 : c === attenduesImprimees[i][j])), JSON.stringify({ feuille, attenduesImprimees }));
check("Imprimer : total général de 3 pièces, jamais répété en bas de page", feuille?.total?.[6] === "3" && feuille.affichagePied === "table-row-group",
  JSON.stringify({ total: feuille?.total, pied: feuille?.affichagePied }));
await bloquerImpression(page, true);
await boutonImprimer.click();
await debit.locator("[data-planche-debit-impression-bloquee]").waitFor();
await bloquerImpression(page, false);
await imprimer(page, boutonImprimer);
check("fenêtre bloquée annoncée, avis retiré à l'impression suivante", (await debit.locator("[data-planche-debit-impression-bloquee]").count()) === 0);

// --- Onglet Profilés inchangé ---------------------------------------------------------------------------------------------------------
await debit.locator("[data-planche-debit-onglet='profiles']").click();
await debit.locator("[data-planche-debit-vide]").waitFor();
check("onglet Profilés : liste des profilés, vide ici", ((await debit.locator("[data-planche-debit-vide]").textContent()) ?? "").includes("profilé"));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette débit des panneaux : tout est vert");
