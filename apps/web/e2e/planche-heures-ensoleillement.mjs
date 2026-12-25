/**
 * Recette « Heures d'ensoleillement » de la Planche (famille F17 « Analyses », socle 0 et lot 3 ; maquettes
 * `analyses/familles/F17-Analyses/maquettes/f17-lot0-3a-grille-periode.png` et `f17-lot0-3b-carte-heures.png`, validées
 * le 4 décembre 2026, n° 95) :
 * - socle 0 : faces choisies dans la vue (Maj pour en ajouter), grille au pas réglé par Mesures ou la poignée, plafond de
 *   2 000 points annoncé (refus motivé), période, refus sans Emplacement ;
 * - lot 3 : calcul (Ctrl+Maj+Espace, Maj+T, Maj+H) hors du fil principal, annulable sans résultat partiel ; toit plat le
 *   21 juin = durée du jour ; valeurs par face, légende commune, hypothèses, « Conformité : non évaluée » ; comparaison à
 *   un seuil seulement avec sa source ; CSV (Maj+T, Maj+X) ; le modèle n'est pas modifié ;
 * - A11 : lecture d'une face et de sa provenance, zéro calculé, retour du Worker après changement de période et rejet d'une période différente ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-heures-ensoleillement node apps/web/e2e/planche-heures-ensoleillement.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-heures-ensoleillement";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich", acceptDownloads: true }));
await context.addInitScript(() => {
  const WorkerNatif = window.Worker;
  const temoin = { retenir: false, livrer: null, remplacerDates: null };
  window.fadiRecetteRetourF17 = temoin;
  // On retient la réponse d'un calcul réel, même si son Worker est arrêté entre-temps.
  window.Worker = class extends WorkerNatif {
    #travailleurF17;

    constructor(url, options) {
      super(url, options);
      this.#travailleurF17 = options?.name === "fadi-planche-ensoleillement";
      if (!this.#travailleurF17) return;
      let recevoir = null;
      Object.defineProperty(this, "onmessage", {
        get: () => recevoir,
        set: (rappel) => { recevoir = rappel; },
      });
      this.addEventListener("message", (e) => {
        if (temoin.retenir && e.data.genre === "fini" && e.data.issue?.ok && "resultat" in e.data.issue) {
          temoin.retenir = false;
          temoin.livrer = () => {
            temoin.livrer = null;
            recevoir?.call(this, e);
          };
          return;
        }
        recevoir?.call(this, e);
      });
    }

    postMessage(message, ...options) {
      if (this.#travailleurF17 && message.genre === "ensoleillement" && temoin.remplacerDates) {
        const periode = { ...message.demande.periode, ...temoin.remplacerDates };
        temoin.remplacerDates = null;
        super.postMessage({ ...message, demande: { ...message.demande, periode } }, ...options);
        return;
      }
      super.postMessage(message, ...options);
    }
  };
});
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text().slice(0, 300));
});
await inscrireDansLaPage(page, `heures-soleil-${Date.now()}@example.com`, "planche-heures-soleil-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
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
/** Face de la racine dont tous les sommets vérifient le prédicat. */
const faceOu = async (pred) => {
  const c = (await modele()).racine;
  return Object.values(c.faces).find((f) => f.exterieur.every((s) => pred(c.sommets[s].position)))?.id ?? null;
};

// Boîte 4 × 3 × 3 en géométrie libre.
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 2, y: 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 0 });
await saisir("3");
await page.keyboard.press("Escape");
const toit = await faceOu((p) => Math.abs(p.z - 3) < 1e-6);
const sud = await faceOu((p) => Math.abs(p.y) < 1e-6);
const dessous = await faceOu((p) => Math.abs(p.z) < 1e-6);
check("boîte de 4 par 3 par 3 m : toit, sous-face et façade sud trouvés", !!toit && !!sud && !!dessous);

// 1. Faces choisies dans la vue : le toit seul ; refus sans Emplacement.
await choisir([toit]);
await icone("ombres");
const section = racine.locator("[data-planche-heures-ensoleillement]");
await section.waitFor();
check("Socle 0 : une face choisie", (await section.locator("[data-planche-heures-faces] b").innerText()).startsWith("1 ("));
check("Socle 0 : grille au pas de 1 m, 12 points sur 2 000", (await section.locator("[data-planche-heures-points] b").innerText()).replace(/\s/g, "") === "12/2000", await section.locator("[data-planche-heures-points] b").innerText());
check("Socle 0 : sans Emplacement, refus motivé", (await section.locator("[data-planche-heures-refus]").innerText()).includes("Emplacement"));
check("Lot 3 : sans Emplacement, « Calculer » refusé", await section.locator('[data-planche-commande="heures-ensoleillement"]').isDisabled());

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
check("Socle 0 : la face choisie est gardée (sélection inchangée)", (await section.locator("[data-planche-heures-faces] b").innerText()).startsWith("1 ("));
check("Socle 0 : période en heure légale", (await section.innerText()).includes("Période (heure légale)"));
check("Lot 3 : bouton « Calculer » avec son raccourci", (await section.locator('[data-planche-commande="heures-ensoleillement"]').innerText()).includes("Maj+T, Maj+H"));

// 2. Pas de la grille : outil de la poignée, valeur tapée dans Mesures.
await section.locator("[data-planche-heures-pas]").click();
check("Socle 0 : la valeur du pas choisit l'outil de la poignée", (await outil()) === "pointage-pas-grille", await outil());
await vue.focus();
await saisir("0,5");
check("Socle 0 : pas 0,5 m tapé dans Mesures, 48 points", (await section.locator("[data-planche-heures-points] b").innerText()).replace(/\s/g, "") === "48/2000", await section.locator("[data-planche-heures-points] b").innerText());
check("Socle 0 : poignée bleue dans la vue, avec le pas", (await page.locator(".planche-etiquette-diagramme-rayon").allTextContents()).includes("0,5 m"));
await page.screenshot({ path: `${OUT}/1-grille-pas.png` });
// Plafond : toit et façade sud au pas de 0,1 m (2 400 points) : refus motivé.
await saisir("0,1");
await page.keyboard.press("Escape");
await choisir([toit, sud]);
// État observable plutôt qu'un délai fixe : le compte des faces suit la sélection après un rendu.
await attendu(section.locator("[data-planche-heures-faces] b").filter({ hasText: /^2 \(/ }).waitFor({ timeout: 10000 }), "deux faces comptées");
check("Socle 0 : deux faces choisies", (await section.locator("[data-planche-heures-faces] b").innerText()).startsWith("2 ("));
check("Socle 0 : plafond dépassé, refus motivé", (await section.locator("[data-planche-heures-refus]").innerText()).includes("2400"), await section.locator("[data-planche-heures-refus]").innerText());
await section.locator("[data-planche-heures-pas]").click();
await vue.focus();
await saisir("1");
await page.keyboard.press("Escape");
check("Socle 0 : pas 1 m, 24 points", (await section.locator("[data-planche-heures-points] b").innerText()).replace(/\s/g, "") === "24/2000");

// 3. Période : le 21 juin seulement, de 0 h à 24 h, pas de 5 min.
await section.locator("[data-planche-heures-du]").fill("2026-06-21");
await section.locator("[data-planche-heures-au]").fill("2026-06-21");
await section.locator("[data-planche-heures-pas-jours]").selectOption("1");
await section.locator("[data-planche-heures-pas-minutes]").selectOption("5");
await page.waitForTimeout(200);
check("Socle 0 : 1 jour calculé sur 1", (await section.locator("[data-planche-heures-jours] b").innerText()).trim() === "1 sur 1");
await section.screenshot({ path: `${OUT}/2-section-periode.png` });

// 4. Calcul (Maj+T, Maj+H) hors du fil principal ; résultat entier à la fin seulement.
const avantModele = JSON.stringify(await modele());
await commande("Shift+H");
await section.locator("[data-planche-heures-tableau]").waitFor({ timeout: 60000 });
const lignes = section.locator("[data-planche-heures-face]");
check("Lot 3 : une ligne par face", (await lignes.count()) === 2);
const orientation = (face) => section.locator(`[data-planche-heures-face="${face}"] td`).nth(1);
check("A11 : orientations lisibles en toutes lettres",
  (await orientation(toit).innerText()) === "Horizontale" && (await orientation(sud).innerText()).endsWith(" degrés"));
const moyennes = (await section.locator("[data-planche-heures-moyenne]").allTextContents()).map((v) => Number(v.replace(",", ".")));
// Durée du jour au 21 juin par 46,2° N sans réfraction : 2·acos(−tan φ · tan δ)/15 ≈ 15,58 h. Le toit ne voit aucun masque.
const jourLong = Math.max(...moyennes);
check("Lot 3 : toit plat le 21 juin ≈ durée du jour (15,4 à 15,8 h/j)", jourLong > 15.4 && jourLong < 15.8, moyennes.join(" ; "));
check("Lot 3 : façade sud moins ensoleillée que le toit", Math.min(...moyennes) < jourLong && Math.min(...moyennes) > 0, moyennes.join(" ; "));
const hypotheses = section.locator("details").filter({ has: page.locator("[data-planche-heures-hypotheses]") });
check("A11 : les hypothèses sont annoncées par l'icône d'information", (await hypotheses.locator('summary [data-picto="tabler:info-circle"]').count()) === 1);
await hypotheses.locator("summary").click();
check("Lot 3 : hypothèses écrites", (await section.locator("[data-planche-heures-hypotheses]").innerText()).includes("non évalués"));
await hypotheses.locator("summary").click();
check("Lot 3 : conformité non évaluée", (await section.locator("[data-planche-heures-conformite] b").innerText()).trim() === "non évaluée");
const legende = page.locator("[data-superposition]");
check("Lot 3 : légende commune à cinq classes dans la vue", (await legende.locator("[data-superposition-classe]").count()) === 5);
check("A11 : légende, plage avec unité, source et limites du calcul", /^\d+,\d à \d+,\d h\/j$/.test(await legende.locator("[data-superposition-plage]").innerText())
  && (await legende.locator("[data-superposition-source]").innerText()) === "Calcul de la Planche"
  && (await legende.locator("[data-superposition-hors-calcul]").innerText()) === "relief lointain, bâtiments non modélisés, conformité");
check("Lot 3 : affichage seul, le modèle n'est pas modifié", JSON.stringify(await modele()) === avantModele);
await page.screenshot({ path: `${OUT}/3-carte-heures.png` });

// 5. Seuil : comparaison seulement avec sa source, jamais « conforme ».
await section.locator("[data-planche-heures-seuil]").fill("10");
check("Lot 3 : seuil sans source, refus motivé", (await section.locator("[data-planche-heures-refus-seuil]").innerText()).includes("source"));
await section.locator("[data-planche-heures-source]").fill("Seuil d'exemple de la recette");
const comparaison = await section.locator("[data-planche-heures-comparaison]").innerText();
check("Lot 3 : comparaison au seuil saisi, toit atteint, façade non atteinte", comparaison.includes("seuil atteint") && comparaison.includes("seuil non atteint") && !/conforme/i.test(comparaison), comparaison);
await section.screenshot({ path: `${OUT}/4-section-resultat.png` });

// 6. CSV (Maj+T, Maj+X).
const [telechargement] = await Promise.all([page.waitForEvent("download"), commande("Shift+X")]);
const csv = readFileSync(await telechargement.path(), "utf8").replace(/^\ufeff/, "");
check("CSV : nom du fichier", telechargement.suggestedFilename().endsWith("-heures-ensoleillement.csv"), telechargement.suggestedFilename());
check("CSV : conformité non évaluée, hypothèses et unité", csv.includes("# Conformité : non évaluée") && csv.includes("# Hypothèse : ") && csv.includes("heures par jour (h/j)"));
check("CSV : une ligne par face (en-tête + 2)", csv.split("\r\n").filter((l) => l && !l.startsWith("#")).length === 3);

// 6 bis. Entrées modifiées (ici le modèle, par Annuler) : le résultat est retiré, jamais montré sur d'autres entrées.
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
check("Lot 3 : modèle modifié, résultat retiré et légende enlevée", (await section.locator("[data-planche-heures-tableau]").count()) === 0 && (await legende.count()) === 0 && (await section.innerText()).includes("Résultat retiré"));
await page.keyboard.press("Control+y");
await page.waitForTimeout(300);
await commande("Shift+H");
await section.locator("[data-planche-heures-tableau]").waitFor();

// 7. A11 : un résultat arrivé après changement de période ne revient pas dans les vues.
await section.locator("[data-planche-heures-effacer]").click();
check("Lot 3 : carte effacée, légende retirée", (await legende.count()) === 0);
await page.evaluate(() => { window.fadiRecetteRetourF17.retenir = true; });
const boutonCalculHeures = section.locator('[data-planche-commande="heures-ensoleillement"]');
await boutonCalculHeures.click();
await page.waitForFunction(() => typeof window.fadiRecetteRetourF17.livrer === "function");
await section.locator("[data-planche-heures-au]").fill("2026-06-22");
const resultatRetire = section.locator("[data-planche-heures-refus]", { hasText: "Résultat retiré" });
await resultatRetire.waitFor();
await page.evaluate(() => window.fadiRecetteRetourF17.livrer());
await resultatRetire.waitFor();
check("A11 : le résultat tardif ne réinstalle ni tableau ni légende",
  (await section.locator("[data-planche-heures-tableau]").count()) === 0 && (await legende.count()) === 0);

// Le Worker calcule réellement le 21 décembre, pour une demande de Planche qui reste au 21 juin.
await section.locator("[data-planche-heures-au]").fill("2026-06-21");
await page.evaluate(() => {
  const decembre = { mois: 12, jour: 21 };
  window.fadiRecetteRetourF17.remplacerDates = { du: decembre, au: decembre };
});
await boutonCalculHeures.click();
await section.locator("[data-planche-heures-refus]", { hasText: "Résultat indisponible pour les faces et la période actuelles." }).waitFor();
check("A11 : le résultat de décembre est refusé pour la demande de juin",
  (await section.locator("[data-planche-heures-tableau]").count()) === 0 && (await legende.count()) === 0);

const faceEtudiee = section.locator("[data-planche-heures-faces] b", { hasText: /^1 \(/ });
const deuxFacesEtudiees = section.locator("[data-planche-heures-faces] b", { hasText: /^2 \(/ });
await choisir([dessous]);
await faceEtudiee.waitFor();
await choisir([toit, dessous]);
await deuxFacesEtudiees.waitFor();
await section.locator("[data-planche-heures-au]").fill("2026-06-21");
await boutonCalculHeures.click();
const choixFace = section.locator("[data-planche-heures-face-lue]");
await choixFace.selectOption(dessous);
const zero = section.locator('[data-planche-heures-valeur-lue="evalue"]');
check("A11 : sous-face évaluée à zéro", (await zero.innerText()) === "0,0 h/j");
check("A11 : provenance du résultat calculé",
  (await section.locator("[data-planche-heures-provenance]").innerText()).includes("Calcul de la Planche"));
check("A11 : la lecture de la sous-face conserve cinq classes dans la vue",
  (await legende.locator("[data-superposition-classe]").count()) === 5);
await page.screenshot({ path: `${OUT}/5-surcouche-a11-zero.png` });
await section.locator("[data-planche-heures-effacer]").click();
await choisir([sud]);
await faceEtudiee.waitFor();
await choisir([toit, sud]);
await deuxFacesEtudiees.waitFor();

// 8. Calcul long annulé : aucun résultat partiel.
await section.locator("[data-planche-heures-pas]").click();
await vue.focus();
await saisir("0,2");
await page.keyboard.press("Escape");
// Année entière au pas de 1 jour et 15 min : plus d'instants que le plafond, refus de la période (pas celui de la grille).
await section.locator("[data-planche-heures-du]").fill("2026-01-01");
await section.locator("[data-planche-heures-au]").fill("2026-12-31");
await section.locator("[data-planche-heures-pas-minutes]").selectOption("15");
await page.waitForTimeout(200);
check("Lot 3 : période trop fine, refus de la période", (await section.locator("[data-planche-heures-refus]").innerText()).includes("Période trop fine"), await section.locator("[data-planche-heures-refus]").innerText());
// Calcul long mais admis (février à octobre, un jour sur deux, pas de 15 min : 13 152 instants sous le plafond de 20 000 ;
// 600 points) pour laisser le temps d'annuler. Auparavant la période dépassait le plafond : le calcul était refusé aussitôt.
await section.locator("[data-planche-heures-du]").fill("2026-02-01");
await section.locator("[data-planche-heures-au]").fill("2026-10-31");
await section.locator("[data-planche-heures-pas-jours]").selectOption("2");
await section.locator("[data-planche-heures-pas-minutes]").selectOption("15");
await page.waitForTimeout(200);
check("Lot 3 : calcul long admis (aucun refus avant le calcul)", (await section.locator("[data-planche-heures-refus]").count()) === 0 || !(await section.locator("[data-planche-heures-refus]").innerText()).trim(), await section.locator("[data-planche-heures-refus]").count() ? await section.locator("[data-planche-heures-refus]").innerText() : "");
await section.locator('[data-planche-commande="heures-ensoleillement"]').click();
// Le calcul tourne hors du fil principal et peut finir avant le clic sur un runner rapide : la recette attend l'un des deux
// états finals observables (annulé sans résultat, ou résultat complet) au lieu de compter sur la présence du bouton.
const avancement = await section.locator("[data-planche-heures-avancement]").innerText({ timeout: 2000 }).catch(() => null);
const annule = await section.locator("[data-planche-heures-annuler]").click({ timeout: 2000 }).then(() => true, () => false);
const tableau = section.locator("[data-planche-heures-tableau]");
const noteAnnule = section.locator("[data-planche-heures-refus]", { hasText: "annulé" });
const t0 = Date.now();
await tableau.or(noteAnnule).first().waitFor({ timeout: 120000 });
console.log(`i Calcul long : ${annule ? "annulé" : "terminé"} en ${Date.now() - t0} ms après le clic.`);
if (annule && (await noteAnnule.count()) > 0) {
  check("Lot 3 : avancement affiché pendant le calcul", avancement?.includes("points") === true, String(avancement));
  check("Lot 3 : annulé, aucun résultat partiel", (await tableau.count()) === 0);
} else {
  console.log("i Calcul terminé avant le clic sur « Annuler » : contrôle de l'annulation sans objet sur cette exécution.");
  check("Lot 3 : calcul terminé, résultat complet (aucun résultat partiel)", (await section.locator("[data-planche-heures-face]").count()) === 2, String(await section.locator("[data-planche-heures-face]").count()));
}
check("Lot 3 : la Planche reste utilisable (vue répond)", (await outil()) !== null);

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Heures d'ensoleillement : tout est vert.");
process.exit(echecs ? 1 : 0);
