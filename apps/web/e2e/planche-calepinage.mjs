/**
 * Recette « Calepiner un revêtement » de la Planche (famille F12, lot 4, validation 100 du 5.12.2026 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot4a-*.png` à `f12-lot4e-*.png`). Aucune écriture en base : la face, les
 * matières et les dimensions sont des valeurs d'essai tapées par la recette (Fadi n'en propose aucune).
 * - Porte : Ctrl+Maj+Espace, Maj+M montre « Calepiner un revêtement » (Maj+R) ; sans face choisie, la barre ne s'ouvre pas ;
 * - Sans donnée : face choisie, la barre s'ouvre sans aucune dimension, rien n'est calculé ni dessiné ;
 * - Aperçu : Mesures « longueur;largeur;joint » remplit l'élément, l'aperçu et le décompte suivent, rien n'entre dans le
 *   modèle ; un clic sur la face place le départ (accroché au sommet) sans changer la sélection ;
 * - Affectation : « Calepiner » pose le groupe en un pas sur la face en L (face d'origine gardée) ; Annuler rétablit la face
 *   seule ; Info entité donne motif, décompte, surfaces ; export CSV ; « Modifier le calepinage » remplace le groupe en
 *   un pas ;
 * - Substitutions : même graine, même répartition (après réouverture comprise) ; « Tirer à nouveau » change la graine ;
 * - Plafond annoncé avant le calcul, Calepiner grisé ; Échap ferme sans rien changer ; téléphone ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-calepinage node apps/web/e2e/planche-calepinage.mjs
 */
import { deplierOptions } from "./lib-barre.mjs";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { deplierInfo } from "./lib-info-entite.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-calepinage";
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
await inscrireDansLaPage(page, `calepinage-${Date.now()}@example.com`, "planche-calepinage-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const P = (f, a) => page.evaluate(f, a);
const modele = () => P(() => window.fadiPlanche.modele());
const pas = () => P(() => window.fadiPlanche.pas());
const selection = () => P(() => window.fadiPlanche.selection());
const apercu = () => P(() => window.fadiPlanche.apercuCalepinage());
const vue = page.locator("[data-planche-vue]");
const boite = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => { const b = await boite(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(80); };
const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(120); };
const rect = async (coin, dims) => { await vue.focus(); await page.keyboard.press("r"); await cliquer(coin); await saisir(dims); };
const barre = page.locator("[data-planche-calepinage-barre]");
const porte = async (touche, garderSelection = true) => {
  await vue.focus();
  if (!garderSelection) await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
  if (touche) await page.keyboard.press(touche);
  await page.waitForTimeout(150);
};
const faces = async () => Object.values((await modele()).racine.faces);
const groupes = async () => {
  const m = await modele();
  return Object.values(m.racine.occurrences).filter((o) => m.definitions[o.definition]?.calepinage).map((o) => ({ id: o.id, def: m.definitions[o.definition] }));
};
const matieresDuGroupe = (g) => Object.values(g.def.contenu.faces).map((f) => f.materiauRecto ?? "");
const decompte = async () => (await barre.locator("[data-planche-calepinage-decompte]").textContent()) ?? "";

// --- Une face en L (rectangle 5 × 4 m, coin de 2 × 2 m découpé), deux matières d'essai -----------------------------------
await rect({ x: 0, y: 0, z: 0 }, "5;4");
await rect({ x: 3, y: 2, z: 0 }, "2;2");
const toutes = await faces();
check("face en L dessinée (plus une face carrée)", toutes.length === 2, String(toutes.length));
await porte("m", false);
const panneauMat = page.locator("[data-planche-panneau='materiaux']");
await panneauMat.waitFor();
for (const nom of ["Grès clair d'essai", "Grès foncé d'essai"]) {
  await panneauMat.locator("[data-planche-materiau-nom]").fill(nom);
  await panneauMat.locator("[data-planche-materiau-creer]").click();
  await page.waitForTimeout(80);
}
await panneauMat.locator(".canevas-fermer").evaluate((b) => b.click());
const idsMat = Object.values((await modele()).annotations?.materiaux ?? {}).map((x) => x.id);
check("deux matières d'essai créées", idsMat.length === 2);

// --- Porte et refus sans face choisie ----------------------------------------------------------------------------------------
await porte(null, false);
const entree = page.locator("[data-planche-deux-temps-commande='calepiner']");
check("porte Maj+M : « Calepiner un revêtement » (Maj+R)", (await entree.count()) === 1 && /Calepiner un revêtement/.test((await entree.textContent()) ?? ""), (await entree.textContent()) ?? "");
await page.locator("[data-planche-deux-temps]").screenshot({ path: `${OUT}/f12-4d-porte.png` }).catch(() => page.screenshot({ path: `${OUT}/f12-4d-porte.png` }));
await page.keyboard.press("Shift+R");
await page.waitForTimeout(150);
check("sans face choisie, la barre ne s'ouvre pas", (await barre.count()) === 0);

// --- Face choisie : barre sans aucune dimension ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Space");
await cliquer({ x: 1, y: 1, z: 0 });
const sel = await selection();
const faceL = sel[0];
const faceLObj = toutes.find((f) => f.id === faceL);
check("Sélection : la face en L est choisie", sel.length === 1 && !!faceLObj, JSON.stringify(sel));
const p0 = await pas();
await porte("Shift+R");
await barre.waitFor();
const valeurs = await barre.locator("[data-planche-calepinage-champ]").evaluateAll((l) => l.map((x) => `${x.getAttribute("data-planche-calepinage-champ")}=${x.value}`));
check("sans saisie : aucune dimension proposée (longueur, largeur, joint vides)", valeurs.includes("longueur=") && valeurs.includes("largeur=") && valeurs.includes("joint="), valeurs.join(" "));
check("sans saisie : rien n'est calculé ni dessiné, Calepiner grisé", (await barre.locator("[data-planche-calepinage-etat='invite']").count()) === 1 && (await apercu()) === null && (await barre.locator("[data-planche-calepinage-poser]").isDisabled()));
await page.screenshot({ path: `${OUT}/f12-4d-sans-saisie.png` });

// --- Mesures et aperçu --------------------------------------------------------------------------------------------------------
await vue.focus();
await saisir("600;300;3");
const v2 = await barre.locator("[data-planche-calepinage-champ='longueur']").inputValue();
const n1 = await apercu();
check("Mesures « 600;300;3 » : élément saisi, aperçu dessiné, décompte affiché", v2 === "600" && (n1 ?? 0) > 0 && /entiers · \d+ coupés/.test(await decompte()), `${v2} ; ${n1} ; ${await decompte()}`);
check("aperçu : rien n'entre dans le modèle", (await pas()) === p0 && (await groupes()).length === 0);
await barre.locator("[data-planche-calepinage-motif='decale']").click();
await barre.locator("[data-planche-calepinage-champ='decalage']").fill("1/2");
await page.waitForTimeout(120);
const dDecale = await decompte();
check("Décalé 1/2 : décompte recalculé", /\d+ entiers · \d+ coupés · \d+ éléments/.test(dDecale), dDecale);
// Départ : un clic près du sommet (0, 0) s'y accroche ; la sélection ne change pas.
await cliquer({ x: 0.02, y: 0.02, z: 0 });
check("clic sur la face : départ placé (point choisi), sélection gardée", (await barre.locator("[data-planche-calepinage-depart='point']").count()) === 1 && JSON.stringify(await selection()) === JSON.stringify(sel));
await barre.locator("[data-planche-calepinage-ajouter]").selectOption({ label: "Grès clair d'essai" });
await barre.locator("[data-planche-calepinage-ajouter]").selectOption({ label: "Grès foncé d'essai" });
await barre.locator("[data-planche-calepinage-repartition]").selectOption("alternance");
await page.waitForTimeout(120);
check("matières : deux matières en alternance", (await barre.locator("[data-planche-calepinage-matiere]").count()) === 2);
await page.screenshot({ path: `${OUT}/f12-4a-apercu.png` });
const dAvant = await decompte();

// --- Calepiner : un pas, groupe, face gardée ---------------------------------------------------------------------------------
await barre.locator("[data-planche-calepinage-poser]").click();
await page.waitForTimeout(400);
let gs = await groupes();
check("Calepiner : un groupe posé en un pas, la barre se ferme, l'aperçu s'efface", gs.length === 1 && (await pas()) === p0 + 1 && (await barre.count()) === 0 && (await apercu()) === null, `${gs.length} ; ${await pas()}`);
check("le groupe porte le nom « Calepinage · … » et garde ses réglages", /^Calepinage · /.test(gs[0]?.def.nom ?? "") && gs[0]?.def.calepinage?.reglages.motif === "decale" && gs[0]?.def.calepinage?.face === faceL, gs[0]?.def.nom);
check("la face d'origine reste intacte", !!(await faces()).find((f) => f.id === faceL));
const meta = gs[0].def.calepinage;
const attendu = `${meta.decompte.entiers} entiers · ${meta.decompte.coupes} coupés · ${meta.decompte.entiers + meta.decompte.coupes} éléments`;
check("le décompte de la barre est celui du groupe posé", dAvant === attendu, `${dAvant} / ${attendu}`);
check("surfaces : posée + joints = face (16 m²)", Math.abs(meta.decompte.surfacePosee + meta.decompte.surfaceJoints - meta.decompte.surfaceFace) < 1e-9 && Math.abs(meta.decompte.surfaceFace - 16) < 1e-4, JSON.stringify(meta.decompte));
const alternance = matieresDuGroupe(gs[0]);
check("alternance : les deux matières sont posées", idsMat.every((id) => alternance.includes(id)));
check("le groupe posé est choisi", JSON.stringify(await selection()) === JSON.stringify([gs[0].id]));

// --- Info entité, CSV ----------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-calepinage-info]");
const resumeCalepinage = (await info.locator(".planche-section-resume").textContent()) ?? "";
check("section Calepinage pliée : motif et nombre d'éléments", /^\d+ éléments · Décalé/.test(resumeCalepinage) && !(await info.locator("details").evaluate((d) => d.open)), resumeCalepinage);
await deplierInfo(page, "calepinage");
await info.waitFor();
await info.scrollIntoViewIfNeeded();
const txtElements = (await info.locator("[data-planche-calepinage-info-elements]").textContent()) ?? "";
check("Info entité : motif, éléments, surfaces", /Décalé/.test((await info.locator("[data-planche-calepinage-info-motif]").textContent()) ?? "") && txtElements.startsWith(`${meta.decompte.entiers} entiers`) && /posée .* m² · joints .* m² · face 16,00 m²/.test((await info.locator("[data-planche-calepinage-info-surfaces]").textContent()) ?? ""), txtElements);
await page.screenshot({ path: `${OUT}/f12-4c-resultat-decompte.png` });
const [dl] = await Promise.all([page.waitForEvent("download"), info.locator("[data-planche-calepinage-csv]").click()]);
const csv = await readFile(await dl.path(), "utf8");
check("CSV : motif, dimensions, joint, angle, entiers, coupés, par matière, surfaces ; sans géométrie",
  csv.startsWith("matiere;motif;longueur_m;largeur_m;joint_m;angle_deg;entiers;coupes;total") && /Grès clair d'essai;decale;0,6000;0,3000;0,0030;/.test(csv) && /surface_face_m2;16,000/.test(csv) && !/"x"|sommets|boucles/.test(csv), csv.split("\n")[1]);
await info.locator("[data-planche-calepinage-copier]").click();
await page.waitForTimeout(150);
check("Copier le décompte : une note le confirme (ou dit d'exporter)", (await info.locator("[data-planche-calepinage-note]").count()) === 1);

// --- Annuler, Rétablir -----------------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);
check("Annuler rétablit la face seule", (await groupes()).length === 0 && (await pas()) === p0 && !!(await faces()).find((f) => f.id === faceL));
await vue.focus();
await page.keyboard.press("Control+y");
await page.waitForTimeout(200);
gs = await groupes();
check("Rétablir repose le groupe", gs.length === 1);
const groupe = gs[0].id;
await vue.focus();
await page.keyboard.press("Space");
await page.evaluate(() => {}); // la sélection du groupe se fait par Info entité ci-dessous

// --- Modifier : hasard, graine, Tirer à nouveau, un pas --------------------------------------------------------------------------
await cliquer({ x: 1, y: 1, z: 0 });
const selG = await selection();
check("un clic sur le revêtement choisit le groupe", JSON.stringify(selG) === JSON.stringify([groupe]), JSON.stringify(selG));
if ((await info.count()) === 0) await page.locator("[data-planche-panneau-icone='info-entite']").click();
await deplierInfo(page, "calepinage");
await info.locator("[data-planche-calepinage-modifier]").click();
await barre.waitFor();
check("Modifier le calepinage : la barre rouvre les réglages gardés", (await barre.locator("[data-planche-calepinage-champ='longueur']").inputValue()) === "600" && (await barre.locator("[data-planche-calepinage-motif='decale']").getAttribute("aria-pressed")) === "true");
await barre.locator("[data-planche-calepinage-repartition]").selectOption("hasard");
const graine1 = (await barre.locator("[data-planche-calepinage-graine]").textContent()) ?? "";
await barre.locator("[data-planche-calepinage-tirer]").click();
const graine2 = (await barre.locator("[data-planche-calepinage-graine]").textContent()) ?? "";
check("Tirer à nouveau change la graine affichée", graine1 !== graine2 && /^\d+$/.test(graine2), `${graine1} → ${graine2}`);
await page.screenshot({ path: `${OUT}/f12-4b-hasard.png` });
const pM = await pas();
await barre.locator("[data-planche-calepinage-poser]").click();
await page.waitForTimeout(400);
gs = await groupes();
check("Modifier remplace le groupe en un pas (même groupe, réglages nouveaux)", gs.length === 1 && gs[0].id === groupe && (await pas()) === pM + 1 && gs[0].def.calepinage.reglages.repartition === "hasard" && String(gs[0].def.calepinage.reglages.graine) === graine2);
const hasard1 = matieresDuGroupe(gs[0]);
// Même graine, même répartition : rouvrir et recalepiner sans rien changer.
if ((await info.count()) === 0) await page.locator("[data-planche-panneau-icone='info-entite']").click();
await deplierInfo(page, "calepinage");
await info.locator("[data-planche-calepinage-modifier]").click();
await barre.waitFor();
await barre.locator("[data-planche-calepinage-poser]").click();
await page.waitForTimeout(400);
gs = await groupes();
check("même graine → même répartition", JSON.stringify(matieresDuGroupe(gs[0])) === JSON.stringify(hasard1));

// --- Plafond et Échap ------------------------------------------------------------------------------------------------------------
// Face carrée (4 m²) choisie : 20 × 20 mm, joint 1 mm donnent plus de 5 000 éléments.
const carre = (await faces()).find((f) => f.id !== faceL)?.id;
await P((id) => window.fadiPlanche.choisir([id]), carre);
await porte("Shift+R");
await barre.waitFor();
await vue.focus();
await saisir("20;20;1");
await page.waitForTimeout(150);
const refus = (await barre.locator("[data-planche-calepinage-etat='refus']").textContent()) ?? "";
check("plafond annoncé avant le calcul, Calepiner grisé", /plafond de 5.000/.test(refus) && (await barre.locator("[data-planche-calepinage-poser]").isDisabled()), refus);
await page.screenshot({ path: `${OUT}/f12-4d-plafond.png` });
const pE = await pas();
await vue.focus();
await page.keyboard.press("Escape");
await page.waitForTimeout(120);
check("Échap ferme la barre sans rien changer", (await barre.count()) === 0 && (await pas()) === pE && (await apercu()) === null);

// --- Réouverture : la répartition est relue telle quelle --------------------------------------------------------------------------
await page.waitForTimeout(1500);
await page.reload();
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);
gs = await groupes();
check("après réouverture : même graine, même répartition", gs.length === 1 && JSON.stringify(matieresDuGroupe(gs[0])) === JSON.stringify(hasard1));

// --- Téléphone ----------------------------------------------------------------------------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
await P((id) => window.fadiPlanche.choisir([id]), carre);
await porte("Shift+R");
await barre.waitFor();
await vue.focus();
await saisir("600;300;3");
await deplierOptions(page);
const largeur = await barre.evaluate((b) => b.getBoundingClientRect().right);
check("téléphone : barre dans l'écran, motif en liste", largeur <= 390 && (await barre.locator("[data-planche-calepinage-motif-liste]").isVisible()), String(largeur));
await page.screenshot({ path: `${OUT}/f12-4e-telephone.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette calepinage : tout est vert.");
process.exit(echecs ? 1 : 0);
