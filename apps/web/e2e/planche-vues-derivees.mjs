/**
 * Recette « Vues dérivées », lot D3a (C2, volet D : D7-F11-016, D7-S-003, D7-F11-003, D7-F11-065 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/d3/c2-d3a-plan-etage.png`), dans le panneau Feuilles existant :
 * - boîte 4 × 3 × 2 m, niveaux « RDC » (±0,00) et « Sous-sol » (−1,50), balise « Mobilier » (gabarit d'essai) ;
 * - nature de la vue (réglage de la fenêtre, sans raccourci) : Scène, puis Plan d'étage ; titre au nom du niveau ;
 * - Sous-sol : la boîte est au-dessus du plan de coupe, dessinée en tirets ; RDC : coupée à 1,10 m, pochée ;
 * - hauteur de coupe saisie, éléments hauts refusés sous la coupe (motif dit) ;
 * - hauteurs locales : zone saisie en mètres, zone dessinée sur l'aperçu (deux clics), retrait ;
 * - section ouverte : une face retirée, le contour coupé ne se ferme plus : signalé dans la fenêtre, tracé en rouge à
 *   l'aperçu, jamais poché, compté par Maj+M, T ;
 * - selon l'échelle : détail omis par fenêtre, échelle maximale d'une balise ; retour à la Scène ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-vues-derivees node apps/web/e2e/planche-vues-derivees.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-vues-derivees";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `vues-derivees-${Date.now()}@example.com`, "planche-vues-derivees-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const cliquer = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};
const fermer = (id) => page.locator(`[data-planche-panneau='${id}'] .canevas-fermer`).evaluate((b) => b.click());

// --- Gabarit d'essai : une balise « Mobilier » ----------------------------------------------------------------------------
const gabarit = { format: "fadi-gabarit/1", nom: "Agence · Vues dérivées", source: "Gabarit d'essai de la recette (aucune donnée réelle)", unite: "m", pas: 0.001, balises: [{ nom: "Mobilier", couleur: "#1d2a25" }] };
await vue.focus();
await page.keyboard.press("Control+Shift+9");
const pGabarit = racine.locator("[data-planche-panneau='gabarit']");
await pGabarit.waitFor();
await page.locator("[data-planche-gabarit-fichier]").setInputFiles({ name: "agence-vues.fadi-gabarit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(gabarit), "utf8") });
await pGabarit.locator("[data-planche-gabarit-note]").waitFor();
await pGabarit.locator("[data-planche-commande='creer-planche-gabarit']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.balises ?? {}).length === 1, null, { timeout: 30000 });
const mobilier = Object.values((await modele()).annotations.balises)[0];

// --- Boîte 4 × 3 × 2 m --------------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
await page.mouse.move(boite.x + boite.width * 0.35, boite.y + boite.height * 0.55, { steps: 4 });
await page.mouse.click(boite.x + boite.width * 0.35, boite.y + boite.height * 0.55);
await page.mouse.move(boite.x + boite.width * 0.35 + 60, boite.y + boite.height * 0.55 + 30, { steps: 4 });
await saisir("4;3");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
const sommets = Object.values((await modele()).racine.sommets).map((v) => v.position);
const xMin = Math.min(...sommets.map((p) => p.x));
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
const yMax = Math.max(...sommets.map((p) => p.y));
const centre = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2 };
await page.keyboard.press("p");
await cliquer({ ...centre, z: 0 });
await saisir("2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
await page.keyboard.press("Space");

// --- Niveaux RDC ±0,00 et Sous-sol −1,50 -----------------------------------------------------------------------------------
const niveauxP = page.locator("[data-planche-niveaux]");
if ((await niveauxP.count()) === 0) await page.locator("[data-planche-panneau-icone='niveaux']").click();
await niveauxP.waitFor();
// Le premier niveau vient de la saisie ; le second est proposé au-dessus, puis renommé et placé à ±0,00.
await niveauxP.locator("[data-planche-niveau-champ='nom']").fill("Sous-sol");
await niveauxP.locator("[data-planche-niveau-champ='altitude']").fill("-1,5");
await niveauxP.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await niveauxP.locator("[data-planche-commande='ajouter-niveau']").click();
await niveauxP.locator("[data-planche-niveau]").first().waitFor();
await niveauxP.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
await niveauxP.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await niveauxP.locator("[data-planche-niveau-champ='altitude']").fill("0");
await niveauxP.locator("[data-planche-niveau-champ='altitude']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.niveaux ?? {}).some((x) => x.nom === "RDC" && x.altitude === 0));
const niveaux = Object.values((await modele()).annotations.niveaux);
const rdc = niveaux.find((n) => n.nom === "RDC");
const ssol = niveaux.find((n) => n.nom === "Sous-sol");
check("deux niveaux déclarés (RDC ±0,00, Sous-sol −1,50)", !!rdc && !!ssol && ssol.altitude === -1.5, JSON.stringify(niveaux));
await fermer("niveaux");

// --- Feuille et fenêtre --------------------------------------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("50");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 50);
const fenetre = async () => Object.values((await modele()).annotations.feuilles)[0].fenetres[0];
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const tirets = (s) => (s.match(/<line [^>]*stroke-dasharray/g) ?? []).length;
const poches = (s) => (s.match(/fill-rule="evenodd"/g) ?? []).length;
const pastille = (v) => panneau.locator(`[data-planche-nature-choix='${v}']`);
check("nature de la vue : Scène par défaut, pastilles sans raccourci", (await panneau.locator("[data-planche-nature]").getAttribute("data-planche-nature")) === "scene" && (await pastille("scene").isChecked()) && (await panneau.locator("[data-planche-nature] [title*='Ctrl'], [data-planche-nature] kbd").count()) === 0);

// --- Plan d'étage : Sous-sol, la boîte au-dessus de la coupe en tirets ----------------------------------------------------------
await pastille("plan-etage").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === "plan-etage");
let w = await fenetre();
check("Plan d'étage : niveau le plus bas choisi, champs scène et coupe retirés, un pas", w.etage?.niveau === ssol.id && (await panneau.locator("[data-planche-fenetre-champ='scene']").count()) === 0 && (await panneau.locator("[data-planche-fenetre-champ='coupe']").count()) === 0, JSON.stringify(w.etage));
let svg = await apercu();
check("Sous-sol : titre au nom du niveau, boîte au-dessus de la coupe en tirets, rien de poché", svg.includes("Sous-sol") && tirets(svg) > 0 && poches(svg) === 0, String(svg.length));
// RDC : coupée à 1,10 m.
await panneau.locator("[data-planche-etage-champ='niveau']").selectOption(rdc.id);
await page.waitForFunction((id) => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.niveau === id, rdc.id);
svg = await apercu();
const pocheRdc = (await page.evaluate(() => document.querySelector("[data-planche-feuille-apercu]")?.getAttribute("src") ?? "")).length;
check("RDC : coupée à 1,10 m (aide), pochée, sans tirets, titre « RDC »", ((await panneau.locator(".planche-feuilles-etage .inspecteur-aide").first().textContent()) ?? "").includes("1,1 m") && svg.includes("RDC") && poches(svg) === 1 && tirets(svg) === 0, String(pocheRdc));
// Hauteur de coupe et éléments hauts.
await panneau.locator("[data-planche-etage-champ='hauteur']").fill("1,5");
await panneau.locator("[data-planche-etage-champ='hauteur']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.hauteur === 1.5);
check("hauteur de coupe saisie (1,50 m), réglage de la fenêtre", true);
await panneau.locator("[data-planche-etage-champ='dessus']").fill("1");
await panneau.locator("[data-planche-etage-champ='dessus']").press("Enter");
await page.waitForSelector("[data-planche-feuilles-erreur]");
w = await fenetre();
check("éléments hauts sous la coupe : refusé, motif dit", ((await panneau.locator("[data-planche-feuilles-erreur]").textContent()) ?? "").includes("dépasser") && w.etage.dessus === undefined);
await panneau.locator("[data-planche-etage-champ='dessus']").fill("");
await panneau.locator("[data-planche-etage-champ='dessus']").press("Enter");
await panneau.locator("[data-planche-etage-champ='hauteur']").fill("");
await panneau.locator("[data-planche-etage-champ='hauteur']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.hauteur === undefined);
await panneau.locator("[data-planche-fenetre]").screenshot({ path: `${OUT}/1-plan-etage-reglages.png` });

// --- Hauteurs locales -------------------------------------------------------------------------------------------------------
const r2 = (v) => String(Math.round(v * 100) / 100).replace(".", ",");
await panneau.locator("[data-planche-etage-saisie]").fill(`${r2(xMin)} ; ${r2(yMin)} ; ${r2(centre.x)} ; ${r2(yMax)}`);
await panneau.locator("[data-planche-etage-ajouter]").click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.zones ?? []).length === 1);
w = await fenetre();
check("zone saisie en mètres : rectangle de 2 × 3 m à la hauteur de la fenêtre (1,10 m)", w.etage.zones[0].contour.length === 4 && Math.abs(w.etage.zones[0].hauteur - 1.1) < 1e-9);
await panneau.locator("[data-planche-etage-champ='zone-0']").fill("2,5");
await panneau.locator("[data-planche-etage-champ='zone-0']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.zones?.[0]?.hauteur === 2.5);
svg = await apercu();
check("zone à 2,50 m : la moitié gauche n'est plus coupée, le poché suit la partie hors zone ; bord de zone à l'aperçu", poches(svg) === 1 && svg.length !== pocheRdc && svg.includes("data-zone-coupe"));
await panneau.locator("[data-planche-etage-saisie]").fill("1 ; 2");
await panneau.locator("[data-planche-etage-ajouter]").click();
check("saisie illisible : refusée, motif dit", ((await panneau.locator(".planche-feuilles-zones [role='alert']").textContent()) ?? "").includes("quatre nombres"));
// Zone dessinée sur l'aperçu : deux clics dans la fenêtre.
await panneau.locator("[data-planche-etage-dessiner]").click();
const img = panneau.locator("[data-planche-feuille-apercu]");
await img.waitFor();
const f = Object.values((await modele()).annotations.feuilles)[0];
const largeur = f.sens === "paysage" ? 420 : 297;
const hauteur = f.sens === "paysage" ? 297 : 420;
// (E-16) L'aperçu est une image recalculée à chaque rendu : sa boîte se mesure juste avant chaque clic, une fois l'image
// décodée et sa taille identique sur deux images d'animation (une boîte lue trop tôt plaçait le second coin à côté).
const boiteStable = async () => {
  await page.waitForFunction(() => new Promise((resolve) => {
    const el = document.querySelector("[data-planche-feuille-apercu]");
    if (!el || !el.complete || el.naturalWidth === 0) return resolve(false);
    const r1 = el.getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const r2 = el.getBoundingClientRect();
      resolve(r2.width > 0 && r1.width === r2.width && r1.height === r2.height && Math.abs(r2.width / r2.height - el.naturalWidth / el.naturalHeight) < 0.01);
    }));
  }));
  return img.boundingBox();
};
const versImage = (ib, x, y) => ({ x: (x / largeur) * ib.width, y: (y / hauteur) * ib.height });
const [lw, hw] = ((await panneau.locator("[data-planche-fenetre-taille]").getAttribute("data-planche-fenetre-taille")) ?? "0x0").split("x").map(Number);
check("mode dessin : l'aperçu attend le premier coin", (await img.getAttribute("data-planche-apercu-dessin")) === "premier");
await img.click({ position: versImage(await boiteStable(), w.x + lw * 0.6, w.y + hw * 0.2) });
await page.waitForFunction(() => document.querySelector("[data-planche-feuille-apercu]")?.getAttribute("data-planche-apercu-dessin") === "second");
await img.click({ position: versImage(await boiteStable(), w.x + lw * 0.9, w.y + hw * 0.6) });
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.zones ?? []).length === 2);
w = await fenetre();
const z2 = w.etage.zones[1].contour;
const zx = z2.map((p) => p.x);
const zy = z2.map((p) => p.y);
check("zone dessinée sur l'aperçu : rectangle dans la boîte (≈ 1,2 × 1,2 m), le mode s'arrête", Math.abs(Math.max(...zx) - Math.min(...zx) - 1.2) < 0.1 && Math.abs(Math.max(...zy) - Math.min(...zy) - 1.2) < 0.1 && Math.min(...zx) > xMin && Math.max(...zx) < xMax && (await img.getAttribute("data-planche-apercu-dessin")) === null, JSON.stringify(z2));
await img.screenshot({ path: `${OUT}/2-hauteurs-locales-apercu.png` });
await panneau.locator(".planche-feuilles-zones").screenshot({ path: `${OUT}/2-hauteurs-locales-zones.png` });
await panneau.locator("[data-planche-etage-zone-retirer='1']").click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.zones ?? []).length === 1);
await panneau.locator("[data-planche-etage-zone-retirer='0']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].etage?.zones === undefined);
check("zones retirées une à une ; sans zone, le réglage disparaît", true);

// --- Section ouverte : une face latérale retirée ----------------------------------------------------------------------------
check("boîte fermée : aucune section ouverte", (await panneau.locator("[data-planche-fenetre-ouvertes]").count()) === 0 && !(await apercu()).includes("data-section-ouverte"));
const m0 = await modele();
const r = m0.racine;
const cote = Object.keys(r.faces).find((id) => {
  const fa = r.faces[id];
  return Math.abs(fa.normale.y + 1) < 1e-6 || Math.abs(fa.normale.y - 1) < 1e-6;
});
await page.evaluate((id) => window.fadiPlanche.choisir([id]), cote);
await vue.focus();
await page.keyboard.press("Delete");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 5);
await page.waitForSelector("[data-planche-fenetre-ouvertes]");
svg = await apercu();
check("face retirée : section ouverte signalée dans la fenêtre, tracée en rouge à l'aperçu, jamais pochée", (await panneau.locator("[data-planche-fenetre-ouvertes]").getAttribute("data-planche-fenetre-ouvertes")) === "1" && svg.includes("data-section-ouverte") && svg.includes("rgb(179,38,30)") && poches(svg) === 0);
await img.screenshot({ path: `${OUT}/3-section-ouverte-apercu.png` });
const porte = async (id, touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(touche);
};
await porte("controler-lisibilite", "t");
const liste = panneau.locator("[data-planche-lisibilite]");
await liste.waitFor();
check("Maj+M, T : la section ouverte est comptée au contrôle de lisibilité", (await liste.locator("[data-planche-defaut='section-ouverte']").count()) === 1);
await liste.screenshot({ path: `${OUT}/4-lisibilite.png` });
await liste.locator("[data-planche-lisibilite-revenir]").click();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
await page.waitForFunction(() => !document.querySelector("[data-planche-fenetre-ouvertes]"));
check("Annuler : la face revient, plus de section ouverte", true);

// --- Selon l'échelle ----------------------------------------------------------------------------------------------------------
await panneau.locator(".planche-feuilles-selon-echelle summary").click();
await panneau.locator("[data-planche-etage-champ='detail-omis']").fill("0,5");
await panneau.locator("[data-planche-etage-champ='detail-omis']").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].detailOmis === 0.5);
check("détail omis sous 0,5 mm papier : réglage de la fenêtre", true);
await panneau.locator(`[data-planche-balise-echelle-max='${mobilier.nom}']`).selectOption("100");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.balises[id]?.echelleMax === 100, mobilier.id);
check("balise « Mobilier » montrée jusqu'à 1:100 : réglage de la balise, le modèle ne change pas", Object.keys((await modele()).racine.faces).length === 6);
await panneau.locator(".planche-feuilles-selon-echelle").screenshot({ path: `${OUT}/5-selon-echelle.png` });

// --- Retour à la scène ----------------------------------------------------------------------------------------------------------
await pastille("scene").check();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].nature === undefined);
w = await fenetre();
check("retour à la Scène : nature et réglages du plan d'étage retirés, champs de scène revenus", w.etage === undefined && (await panneau.locator("[data-planche-fenetre-champ='scene']").count()) === 1);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette « Vues dérivées » (D3a) : tout est vert.");
