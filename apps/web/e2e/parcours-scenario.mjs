#!/usr/bin/env node
/**
 * Scénario de caractérisation du Parcours — le même que celui rejoué sur le
 * prototype (docs/migration/reference.md, « Écran d'étape réel ») :
 *
 *   1. nouveau projet → vue d'ensemble (0 / 21 terminées) ;
 *   2. étape 02 : retenir la proposition A, remplacer par B, adapter C avec
 *      motif → compteur « choix retenus » ;
 *   3. étape 06 : répartition programmatique (type, fourchette, ratio) ;
 *   4. étape 14 : f1=1000 et f9=400 → « Chiffrage incomplet » ; tous les
 *      postes → Investissement / Financement / Solde ; rechargement →
 *      valeurs conservées ;
 *   5. étape 17 : notes → moyenne ; étape 19 : décision ; « Marquer
 *      terminée » → progression 1 / 21 ;
 *   6. exemple P.118 importé : réponses renseignées et choix retenus ;
 *      Atelier natif de la référence protégée (note, aide de l'outil, premier
 *      mur → copie de travail automatique « P.118 — copie de travail ·
 *      Atelier », original intact), puis sur la copie : annulation,
 *      rechargement ; étape 01 : outil
 *      Parcelle (fichier P.118, modification d'une borne → conflit avec le
 *      bâtiment dessiné, retour → parcelle liée) et propositions de site
 *      Harmonie (schéma, légende, données du site, proposition de départ) ;
 *   3b. bibliothèque des bâtiments : pli des étapes, recherche et filtre,
 *      fiche d'un cas (variantes, rubriques), « Utiliser ce scénario » sur le
 *      projet → répartition du dossier maître, textes générés, adaptation
 *      d'une ligne, décision à réexaminer, programme lié à l'étape 10 ;
 *   6d. sources de l'étape : import d'un fichier, liste, téléchargement en
 *      pièce jointe, suppression avec confirmation ;
 *   6e. péremption : données du site modifiées → étape 02 « à réexaminer »
 *      (encart, chip « choix conservé », vérification refusée), « Actualiser
 *      les propositions », « Confirmer ce choix », « Rapport de cette
 *      étape », « Voir l’origine », synthèse des choix Harmonie ;
 *   6f. archive : « Sauvegarder projet JSON » puis « Importer projet JSON »
 *      → nouveau dossier « · import » ; page Projets ;
 *   6b'. bilan du bâtiment conçu (étape 10) : pli, bilan en ligne (5 onglets,
 *      plan SVG, locaux, audit des transmissions), revue actualisée, rapport
 *      HTML, références directionnelles enregistrées → étape à réexaminer ;
 *   6g. référence protégée de l'exemple (étape 07) : fiches d'espaces, CSV,
 *      « Essayer une autre répartition en copie » ; dans la copie :
 *      « Comparer au modèle dessiné » (délier / relier par identifiant),
 *      « Hypothèses et validation » (confirmation refusée sans preuve),
 *      transfert surfacique à total constant (comparaison, application,
 *      révision, décision à réexaminer) ; référence intacte ;
 *   6h. Analyses métier : contrôles traçables (26, source et version),
 *      quantités dérivées du modèle, structure et circulations déclarées,
 *      variantes de programme ;
 *   6i. Documents : catalogue (34 documents), actualité des productions
 *      antérieures (à jour / périmé), production du tableau des surfaces ;
 *   6j. Collaboration : commentaire depuis une étape, accès et
 *      synchronisation annoncés, journal des révisions filtrable,
 *      suppression par l'auteur ;
 *   6k. hors-ligne : file locale IndexedDB de l'Atelier (dessin hors-ligne,
 *      synchronisation au retour du réseau, rejeu après rechargement),
 *      ouverture depuis le cache local ;
 *   6l. file hors-ligne des saisies : mutation en pause persistée et
 *      restaurée après rechargement, rejouée au retour du réseau — refusée
 *      (409, bandeau de conflit) si le serveur a avancé, enregistrée sinon ;
 *      résolution assistée : versions côte à côte, « Reprendre ma saisie »,
 *      arbitrage réappliqué sur la version courante ; conflit du modèle
 *      (6k) : copie de secours, « Reprendre ma version » ;
 *   6m. partage du projet : invitation d'un compte par son adresse (aperçu de l'accès, acceptation depuis
 *      « Invitations reçues », phase 3 de l'Issue #262 ; courriels lus par MAILPIT_URL ou API_LOG), projet
 *      partagé listé, notifications dans l'application (accès reçu,
 *      commentaire du lecteur chez le propriétaire ; aucun courriel),
 *      lecteur (lecture, commentaires, formulaires et
 *      Atelier inactifs, 403 motivé), réservation d'édition (verrou
 *      optionnel : éditeur en lecture et commentaires, 423 motivé, puis
 *      main rendue), passage éditeur (saisie enregistrée), départ du projet ;
 *   6o. Harmonie, page transversale : état des choix du projet choisi (lu
 *      des étapes servies), 21 lignes, renvoi vers l'étape, synthèse ;
 *   6p. Paramètres : compte, clé MapTiler (clé de session effacée au 401, clé conservée retirée avant 6p ; session / locale / oubliée),
 *      données conservées par le navigateur (compteurs conformes à
 *      IndexedDB, caches vidés sans toucher aux écritures en attente),
 *      version du build ;
 *   6q. bibliothèque, cas P.118 : « Ouvrir le modèle P.118 » → référence du
 *      compte à l'étape 10 ; compte sans l'exemple → import puis ouverture ;
 *   6n. accessibilité (axe-core, WCAG 2.2 AA) : chaque écran, ordinateur et
 *      téléphone, plus les dialogues, le conflit et la lecture seule —
 *      aucune violation critique ou sérieuse ;
 *   7. captures ordinateur (1280) et téléphone (390) dans
 *      docs/migration/captures/webapp/.
 *
 * Prérequis : API sur :3001 (base dédiée) et `vite preview` sur :4173.
 *   node apps/web/e2e/parcours-scenario.mjs
 * Variables : BASE_URL (défaut http://localhost:4173), CHROMIUM_PATH.
 */
import { chromium } from "playwright";
import { allerEnPlan, ouvrirExports, ouvrirFichier } from "./lib-barre.mjs";
import { jetonDuCourriel } from "./lib-invitations.mjs";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ouvrirVoletProjets } from "./lib-projets.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreDansLaPage, attendu } from "./lib-attente.mjs";
import { ouvrirSectionsPliables } from "./lib-sections-pliables.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

/** En-tête de la section Harmonie (hors étape 01 et référence protégée) : titre et résumé d'une ligne. */
const HARMONIE = '[data-section-pliable-bouton="harmonie"]';
const BASE = process.env.BASE_URL ?? "http://localhost:4173";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../../docs/migration/captures/webapp");
mkdirSync(OUT, { recursive: true });
const launch = { executablePath: process.env.CHROMIUM_PATH ?? undefined };
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

let failures = 0;
function check(label, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? " — " + detail : ""}`);
  if (!ok) failures++;
}
/** Mesures indicatives (cible d'acceptation : ouverture, modification, enregistrement) — relevées, jamais des seuils ; elles dépendent de la machine. */
const measures = [];
async function measure(label, fn) {
  const t0 = Date.now();
  const out = await fn();
  const ms = Date.now() - t0;
  measures.push({ label, ms });
  console.log(`⏱ ${label} : ${ms} ms`);
  return out;
}

/**
 * Accessibilité (WCAG 2.2 AA, règles axe-core des balises wcag2a/aa,
 * wcag21a/aa, wcag22aa) sur le document courant, cadres exclus : l'outil
 * Parcelle est le document du prototype, conservé tel quel. Aucune
 * violation critique ni sérieuse n'est tolérée ; les autres sont listées.
 */
async function axeCheck(target, label, zone = null) {
  await target.addScriptTag({ path: AXE_SCRIPT });
  const violations = await target.evaluate(async (zone) => {
    const r = await window.axe.run(zone ?? document, { iframes: false, runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ") }));
  }, zone);
  const blocking = violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  const describe = (v) => `${v.impact} ${v.id} ×${v.nodes} (${v.sample})`;
  check(`accessibilité · ${label} : aucune violation critique ou sérieuse`, blocking.length === 0, violations.map(describe).join(" ; "));
}

const browser = interceptionStable(await chromium.launch(launch));
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ouvrirSectionsPliables(ctx);
const page = await ctx.newPage();
const consoleErrors = [];
page.on("pageerror", (e) => consoleErrors.push(e.message));

const email = `scenario-${Date.now()}@example.com`;
await inscrireDansLaPage(page, email, "scenario-pass-123", BASE);
await page.waitForURL(/\/(projets|accueil)/);

// 1. Nouveau projet
await page.goto(`${BASE}/projets`);
await page.fill("#project-code", "P.TEST");
await page.fill("#project-name", "Étude test migration");
await page.locator('button[type="submit"]:has-text("Créer")').first().click();
await page.locator('.project-list a:has-text("Étude test migration")').first().click();
await page.waitForURL(/\/projets\/proj_/);
const projectUrl = page.url().split("?")[0];
// Le lien de la liste ouvre désormais l'accueil propre au dossier. La
// caractérisation des 21 étapes entre explicitement dans le module Parcours.
await page.goto(`${projectUrl}?module=parcours`);
await page.waitForSelector(".overview-step");
check("vue d'ensemble : 21 cartes", (await page.locator(".overview-step").count()) === 21);
check("progression initiale 0 / 21", (await page.locator(".parcours-steps-summary").textContent()).includes("0 / 21"));
await page.screenshot({ path: `${OUT}/new-00-overview-desktop.png`, fullPage: true });

// 1b. Étape 01 d'un projet vierge : outil Parcelle vide, trois propositions de site sans schéma.
// Le panneau Harmonie vit dans la colonne gauche de l'outil (prototype : `ParcoursSectionsV82.place`) : on l'atteint dans le cadre.
const parcelleHarmonie = async (p = page) => {
  await p.waitForFunction(() => document.querySelector(".parcelle-tool iframe")?.contentWindow?.ParcoursParcel?.ready, null, { timeout: 30000 });
  await p.waitForFunction(() => !!document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("#fadi-harmonie-slot .h7-panel"), null, { timeout: 20000 });
  return p.frameLocator(".parcelle-tool iframe").locator("#fadi-harmonie-slot");
};
await page.goto(`${projectUrl}?module=parcours&etape=1`);
let h01 = await parcelleHarmonie();
check("étape 01 vierge : panneau Harmonie dans la colonne gauche de l'outil Parcelle (après « Construction »), « Harmonie · Site et paysage · 0 choix retenu », 3 propositions de site", (await page.evaluate(() => { const d = document.querySelector(".parcelle-tool iframe").contentDocument; return d.getElementById("fold-construction")?.nextElementSibling?.id; })) === "fadi-harmonie-slot" && (await h01.locator(".h7-panel > summary").textContent()).includes("Site et paysage · 0 choix retenu") && (await h01.locator(".h7-proposal").count()) === 3);
check("étape 01 vierge : aucun schéma sans contour (« Aucune parcelle rectangulaire de remplacement »)", (await h01.locator(".h7-site-hero .h7-callout").textContent()).includes("Aucune parcelle rectangulaire de remplacement"));
check("étape 01 vierge : proposition de départ A (approche non documentée)", (await h01.locator(".h7-group").textContent()).startsWith("A · Proposition de départ"));
await page.screenshot({ path: `${OUT}/new-01-desktop.png`, fullPage: true });
await page.locator(".workflow-back").click();
await page.waitForSelector(".overview-step");

// 2. Étape 02 — Harmonie
await page.locator(".overview-step").nth(1).click();
await page.waitForSelector(".h7-panel");
check("étape 02 : panneau Harmonie « À arbitrer »", (await page.locator(HARMONIE).textContent()).includes("À arbitrer"));
check("étape 02 : 3 propositions", (await page.locator(".h7-proposal").count()) === 3);
check("étape 02 : 12 rubriques du formulaire", (await page.locator(".biz-field").count()) === 12);
await page.locator(".h7-proposal").nth(0).locator('button:has-text("Retenir")').first().click();
await page.waitForFunction((h) => document.querySelector(h)?.textContent?.includes("1 choix retenu"), HARMONIE);
check("retenir A → 1 choix retenu", true);
await page.locator(".h7-proposal").nth(1).locator('button:has-text("Retenir")').first().click();
await page.waitForFunction(() => document.querySelectorAll(".h7-proposal")[0]?.querySelector(".h7-chip")?.textContent === "Écartée avec motif");
check("retenir B → A écartée (« Écartée avec motif »), toujours 1 choix retenu", (await page.locator(HARMONIE).textContent()).includes("1 choix retenu"));
// Adapter C sans motif suffisant → refus serveur affiché
const cardC = page.locator(".h7-proposal").nth(2);
await cardC.locator('button:has-text("Adapter / motiver")').click();
await cardC.locator("textarea").first().fill("court");
await cardC.locator('button:has-text("Retenir l’adaptation")').click();
await cardC.locator(".h7-error").waitFor();
check("adapter C avec 5 caractères → message du prototype", (await cardC.locator(".h7-error").textContent()).includes("8 caractères minimum"));
await cardC.locator("textarea").first().fill("Réduire le programme plutôt que forcer l’implantation");
await cardC.locator('button:has-text("Retenir l’adaptation")').click();
await page.waitForFunction(() => document.querySelectorAll(".h7-proposal")[2]?.querySelector(".h7-chip")?.textContent === "Adaptée et retenue");
check("adapter C avec motif → « Adaptée et retenue », B écartée", (await page.locator(".h7-proposal").nth(1).locator(".h7-chip").textContent()) === "Écartée avec motif");
await page.screenshot({ path: `${OUT}/new-02-desktop-harmonie.png`, fullPage: true });
// Formulaire : une réponse texte
await page.locator("#biz-f1").fill("Zone I — secteur I5");
await page.locator("#biz-f1").blur();
await page.waitForTimeout(400);

// 3. Étape 06 — répartition
await page.goto(`${projectUrl}?module=parcours&etape=6`);
await page.waitForSelector("#programme-type");
check("étape 06 : KPI support 28,0 % par défaut", (await page.locator(".programme-kpi").nth(1).textContent()).includes("28,0 %"));
await page.selectOption("#programme-mode", "max");
await page.waitForFunction(() => document.querySelectorAll(".programme-kpi")[1]?.textContent?.includes("35,0 %"));
check("position haute → 35,0 % (18+7+2+8)", true);
await page.selectOption("#programme-type", "residentiel");
await page.waitForFunction(() => document.querySelectorAll(".programme-kpi")[1]?.textContent?.includes("27,0 %"));
check("type résidentiel haute → 27,0 % (15+7+0+5)", true);
await attendu(page.waitForFunction(() => document.querySelector(".h7-fold-body")?.textContent?.includes("Habitation"), null, { timeout: 10000 }), "avant « étape 06 : profil Harmonie suit le type (Habitation) »");
check("étape 06 : profil Harmonie suit le type (Habitation)", (await page.locator(".h7-fold-body").first().textContent()).includes("Habitation"));
await page.screenshot({ path: `${OUT}/new-06-desktop.png`, fullPage: true });

// 3b. Bibliothèque des bâtiments — depuis le pli de l'étape 06 du projet vierge
await page.goto(`${projectUrl}?module=parcours&etape=6`);
await page.waitForSelector(".library-fold");
check("étape 06 : pli « Bibliothèque d’exemples par type de bâtiment »", (await page.locator(".library-fold .section-pliable-titre").textContent()) === "Bibliothèque d’exemples par type de bâtiment");
await page.locator('.library-fold a:has-text("Ouvrir la bibliothèque")').click();
await page.waitForURL(/bibliotheque\/batiments\?projet=/);
await page.waitForSelector(".bl-case-card");
check("bibliothèque : 10 types, 21 cas", (await page.locator(".bl-type").count()) === 10 && (await page.locator(".bl-case-card").count()) === 21);
await page.fill("#bl-search", "hôtel");
await page.waitForTimeout(300);
check("bibliothèque : recherche « hôtel » → 2 cas", (await page.locator(".bl-case-card").count()) === 2);
await page.locator('.bl-type-links button:has-text("Santé")').first().click();
await page.waitForTimeout(200);
check("bibliothèque : type Santé + « hôtel » → « Aucun cas correspondant »", (await page.locator(".bl-empty").count()) === 1);
await page.fill("#bl-search", "");
await page.locator('.bl-type-links button:has-text("Tous")').click();
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/bibliotheque-batiments-desktop.png`, fullPage: true });
await page.locator('.bl-case-card:has-text("Hôtel urbain") a:has-text("Ouvrir le cas")').first().click();
await page.waitForURL(/bibliotheque\/batiments\/hotel/);
await page.waitForSelector(".bl-scenario");
check("cas Hôtel urbain : 3 variantes, 5 rubriques, totaux calculés", (await page.locator(".bl-scenario").count()) === 3 && (await page.locator(".bl-tabs button").count()) === 5 && /Programme hors parois/.test(await page.locator(".bl-stats").first().textContent()));
await page.locator(".bl-scenario button").nth(1).click();
await page.waitForTimeout(200);
check("cas : variante B affichée", (await page.locator(".bl-scenario.selected b").textContent()).startsWith("B ·"));
await page.locator('.bl-tabs button:has-text("Adjacences & flux")').click();
await page.waitForTimeout(200);
check("cas : schéma d'adjacences SVG", (await page.locator("section[role=tabpanel] svg").count()) === 1);
await page.locator('.bl-tabs button:has-text("Exigences & dessin")').click();
await page.waitForTimeout(200);
check("cas : gabarit d'essai dimensionnel SVG", /GABARIT D’ESSAI/.test(await page.locator("section[role=tabpanel]").innerHTML()));
await page.locator('.bl-tabs button:has-text("Programme & surfaces")').click();
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/bibliotheque-batiments-hotel-desktop.png`, fullPage: true });
// `report(c, s)` : le dossier complet du cas (cinq rubriques, plis ouverts, boutons masqués) en un HTML téléchargeable.
const [caseReport] = await Promise.all([page.waitForEvent("download"), page.locator('.bl-hero button:has-text("Rapport HTML")').click()]);
const caseReportHtml = await (await import("node:fs/promises")).readFile(await caseReport.path(), "utf8");
check("cas : « Rapport HTML » → Programme_hotel_<variante>_V6_1.html (rapport de programmation : cinq rubriques, 21 étapes, plis ouverts, feuille de style)", /^Programme_hotel_[a-z0-9_-]+_V6_1\.html$/.test(caseReport.suggestedFilename()) && caseReportHtml.includes("PARCOURS V6.1 · RAPPORT DE PROGRAMMATION") && ["Espaces principaux", "Adjacences", "Dimensions minimales / recommandées", "Harmonie par étape, adaptée au type", "Références réglementaires", "21 · ", "Fin du dossier"].every((t) => caseReportHtml.includes(t)) && !caseReportHtml.includes("<details>") && caseReportHtml.includes("<details open") && caseReportHtml.includes(".bl-card{"), caseReport.suggestedFilename());
// Un champ texte déjà saisi (étape 04, f1) : l'application du scénario ne l'écrase pas, l'écart est conservé (« Écarts entre import et textes conservés »).
const testPidEarly = projectUrl.split("/").pop();
await page.request.patch(`${BASE}/projects/${testPidEarly}/steps/4`, { data: { fields: { f1: "Positionnement saisi à la main (avant le scénario)" } } });
await page.locator('.bl-hero button:has-text("Utiliser ce scénario")').click();
await page.waitForSelector("dialog.bl-dialog[open]");
check("« Utiliser ce scénario » : destination « Projet actuel » proposée", (await page.locator('dialog select[name="destination"]').inputValue()) === "current");
await axeCheck(page, "boîte de dialogue « Utiliser ce scénario »");
await page.locator('dialog button:has-text("Appliquer le scénario")').click();
await page.waitForURL(/etape=7/);
await page.waitForSelector(".programme-case-editor");
check("programme appliqué : « RÉPARTITION · DOSSIER MAÎTRE · RÉVISION 1 », Hôtellerie & hébergement → Hôtel urbain", /RÉVISION 1/.test(await page.locator(".programme-case-editor .bl-kicker").first().textContent()) && (await page.locator(".programme-case-editor h2").first().textContent()) === "Hôtellerie & hébergement → Hôtel urbain");
await attendu(page.waitForFunction(() => (document.querySelector("#biz-f2")?.value || "").startsWith("[EXEMPLE / HYPOTHÈSE"), null, { timeout: 10000 }), "avant « programme appliqué : textes générés dans l'étape 07 avec l'en-tête du prototype »");
check("programme appliqué : textes générés dans l'étape 07 avec l'en-tête du prototype", (await page.inputValue("#biz-f2")).startsWith("[EXEMPLE / HYPOTHÈSE · Hôtel urbain de 32 chambres"));
check("programme appliqué : bloc « Programme lié » dans l'étape", (await page.locator(".programme-transmission").count()) === 1);
await page.screenshot({ path: `${OUT}/new-07-desktop-programme-applique.png`, fullPage: true });
// « Écarts entre import et textes conservés » : le champ saisi est conservé, la proposition visible ; « Adopter cette proposition » ne remplace que ce champ, l'ancien texte est archivé.
const conflictsText = (await page.locator(".programme-case-editor").textContent()).match(/\d+ champs? déjà saisis? conservés?/)?.[0] ?? "(aucun compteur)";
check("programme appliqué : « N champs déjà saisis conservés » dont l'étape 04 · f1, proposition de programme en face", /^\d+ champ/.test(conflictsText) && (await page.locator('.text-conflicts tr[data-conflict="4:f1"]').count()) === 1 && /Positionnement saisi à la main/.test(await page.locator('.text-conflicts tr[data-conflict="4:f1"] td:nth-child(2)').textContent()) && /^\[EXEMPLE \/ HYPOTHÈSE/.test(await page.locator('.text-conflicts tr[data-conflict="4:f1"] td:nth-child(3)').textContent()), conflictsText);
await page.locator('.programme-case-editor details.bl-fold > summary:has-text("Consulter les différences")').click();
await page.locator('.text-conflicts tr[data-conflict="4:f1"] button:has-text("Adopter cette proposition")').click();
await page.waitForFunction(() => !document.querySelector('.text-conflicts tr[data-conflict="4:f1"]'), null, { timeout: 10000 });
const adoptedStep4 = (await (await page.request.get(`${BASE}/projects/${testPidEarly}/steps/4`)).json()).content.fields.f1;
const adoptedArchive = (await (await page.request.get(`${BASE}/projects/${testPidEarly}/archive`)).json()).project.programmeState.fieldHistory;
check("« Adopter cette proposition » → étape 04 · f1 prend le texte proposé, l'ancien texte archivé (fieldHistory), l'écart disparaît", /^\[EXEMPLE \/ HYPOTHÈSE/.test(adoptedStep4) && adoptedArchive.length === 1 && adoptedArchive[0].current === "Positionnement saisi à la main (avant le scénario)" && (await page.locator('.text-conflicts tr[data-conflict="4:f1"]').count()) === 0, JSON.stringify({ adoptedStep4: adoptedStep4.slice(0, 40), archived: adoptedArchive.length }));
const qtyInput = page.locator('.programme-case-editor input[aria-label^="Quantité"]').first();
const qtyBefore = await qtyInput.inputValue();
await qtyInput.fill(String(Number(qtyBefore) + 1));
await qtyInput.blur();
await page.waitForFunction(() => /RÉVISION 2/.test(document.querySelector(".programme-case-editor .bl-kicker")?.textContent || ""), null, { timeout: 10000 });
check("adaptation d'une ligne → révision 2, « Décision à réexaminer »", (await page.locator('.programme-case-editor h2:has-text("Décision à réexaminer")').count()) === 1);
await page.goto(`${projectUrl}?module=parcours&etape=10`);
await page.waitForSelector("#ah84-open");
await page.locator("#ah84-open").click();
await page.locator("#ah84-programme > summary").click();
await page.waitForSelector(".programme-transmission");
await attendu(page.waitForFunction(() => /révision 2/.test(document.querySelector(".programme-transmission")?.textContent || ""), null, { timeout: 10000 }), "avant « étape 10 : sous-page « Harmonie du bâtiment » → « Programme lié · Hôtel urbain … · … »"); // cache restauré périmé puis relu
check("étape 10 : sous-page « Harmonie du bâtiment » → « Programme lié · Hôtel urbain … · révision 2 »", /Programme lié · Hôtel urbain.*révision 2/.test((await page.locator(".programme-transmission").first().textContent()).replace(/\s+/g, " ")));
await page.goto(`${projectUrl}?module=parcours&etape=2`);
await page.waitForSelector(".library-fold");
check("étape 02 : pli « Exemples · qualités du site par type de bâtiment »", (await page.locator(".library-fold .section-pliable-titre").textContent()) === "Exemples · qualités du site par type de bâtiment");

// 4. Étape 14 — finance
await page.goto(`${projectUrl}?module=parcours&etape=14`);
await page.waitForSelector("#biz-f1");
for (const [k, v] of [["f1", "1000"], ["f9", "400"]]) {
  await page.locator(`#biz-${k}`).fill(v);
  await page.locator(`#biz-${k}`).blur();
  await page.waitForTimeout(300);
}
check("étape 14 : f1 + f9 seuls → « Chiffrage incomplet »", (await page.locator(".v62-alert").count()) === 1);
await page.screenshot({ path: `${OUT}/new-14-desktop-after-input.png`, fullPage: true });
for (const [k, v] of [["f2", "13500000"], ["f3", "1600000"], ["f4", "1200000"], ["f5", "2000000"], ["f6", "2500000"], ["f10", "14000000"]]) {
  await page.locator(`#biz-${k}`).fill(v);
  await page.locator(`#biz-${k}`).blur();
  await page.waitForTimeout(250);
}
await page.locator("#biz-f1").fill("3200000");
await page.locator("#biz-f1").blur();
await page.locator("#biz-f9").fill("10000000");
await page.locator("#biz-f9").blur();
// Deux enregistrements concurrents (f1 puis f9) : l'état final arrive avec le rechargement qui suit la dernière réponse.
await attendu(page.waitForFunction(() => { const t = document.querySelector(".biz-kpis")?.textContent?.replace(/\u202f|\u00a0/g, " ") || ""; return t.includes("Financement24 000 000") && t.includes("Investissement24 000 000"); }, null, { timeout: 15000 }), "avant « étape 14 : KPI investissement 24 000 000 / financement 24 000 000 / solde 0 »");
const kpiText = (await page.locator(".biz-kpis").textContent()).replace(/ | /g, " ");
check("étape 14 : KPI investissement 24 000 000 / financement 24 000 000 / solde 0", /Investissement24 000 000/.test(kpiText) && /Financement24 000 000/.test(kpiText) && /Solde0/.test(kpiText), kpiText);
await page.screenshot({ path: `${OUT}/new-14-desktop-complete.png`, fullPage: true });
await page.reload();
await page.waitForSelector("#biz-f2");
// Le cache persistant réhydrate d'abord la lecture précédente, puis le serveur répond.
await attendu(page.waitForFunction(() => document.querySelector("#biz-f2")?.value === "13500000" && document.querySelectorAll(".biz-kpis").length === 1, null, { timeout: 10000 }), "avant « étape 14 : valeurs conservées après rechargement »");
check("étape 14 : valeurs conservées après rechargement", (await page.inputValue("#biz-f2")) === "13500000" && (await page.locator(".biz-kpis").count()) === 1);

// Lot Design L3 (M27, arbitrage 11) : une saisie numérique invalide n'est ni enregistrée ni effacée en silence ;
// « 12,5 » vaut 12,5 (et non 125) ; « -3 » reste accepté (aucune règle métier nouvelle). Valeurs remises ensuite.
{
  const ecritures = [];
  const suivre = (r) => { if (r.method() === "PATCH" && /\/steps\/14$/.test(new URL(r.url()).pathname)) ecritures.push(r.url()); };
  page.on("request", suivre);
  for (const saisie of ["1e", "abc"]) {
    ecritures.length = 0;
    await page.locator("#biz-f2").fill(saisie);
    await page.locator("#biz-f2").blur();
    await page.waitForTimeout(400);
    const etat = await page.locator("#biz-f2").evaluate((el) => ({ valeur: el.value, invalide: el.getAttribute("aria-invalid"), message: document.getElementById(el.getAttribute("aria-describedby") ?? "")?.textContent ?? "" }));
    check(`DESIGN L3 · étape 14 : « ${saisie} » refusé — texte gardé, message relié au champ, aucune écriture`, etat.valeur === saisie && etat.invalide === "true" && /Nombre attendu/.test(etat.message) && ecritures.length === 0, JSON.stringify({ ...etat, ecritures: ecritures.length }));
  }
  await page.screenshot({ path: `${OUT}/design-l3-saisie-refusee-bureau.png` });
  await page.reload();
  await attendu(page.waitForFunction(() => document.querySelector("#biz-f2")?.value === "13500000", null, { timeout: 10000 }), "avant « DESIGN L3 · étape 14 : après rechargement, la valeur enregistrée est inchangée (13500000) »");
  check("DESIGN L3 · étape 14 : après rechargement, la valeur enregistrée est inchangée (13500000)", (await page.inputValue("#biz-f2")) === "13500000");
  const saisir = async (k, v) => { await page.locator(`#biz-${k}`).fill(v); await page.locator(`#biz-${k}`).blur(); await page.waitForTimeout(500); };
  await saisir("f3", "12,5");
  await saisir("f4", "-3");
  await page.reload();
  await attendu(page.waitForFunction(() => document.querySelector("#biz-f3")?.value === "12.5", null, { timeout: 10000 }), "avant « DESIGN L3 · étape 14 : « 12,5 » enregistré 12,5 (pas 125) ; « -3 » accepté »");
  const relu = { f3: await page.inputValue("#biz-f3"), f4: await page.inputValue("#biz-f4") };
  check("DESIGN L3 · étape 14 : « 12,5 » enregistré 12,5 (pas 125) ; « -3 » accepté", relu.f3 === "12.5" && relu.f4 === "-3", JSON.stringify(relu));
  await saisir("f3", "1600000");
  await saisir("f4", "1200000");
  await page.reload();
  await attendu(page.waitForFunction(() => /Solde0/.test((document.querySelector(".biz-kpis")?.textContent ?? "").replace(/\u202f|\u00a0/g, " ")), null, { timeout: 15000 }), "avant « DESIGN L3 · étape 14 : valeurs remises, solde revenu à 0 »");
  check("DESIGN L3 · étape 14 : valeurs remises, solde revenu à 0", /Solde0/.test((await page.locator(".biz-kpis").textContent()).replace(/\u202f|\u00a0/g, " ")));
  page.off("request", suivre);
}

// 5. Étape 17 et 19, marquer terminée
await page.goto(`${projectUrl}?module=parcours&etape=17`);
await page.waitForSelector("#biz-f1");
for (const [k, v] of [["f1", "4"], ["f2", "2"], ["f3", "4"], ["f4", "2"], ["f5", "3"], ["f6", "4"], ["f7", "2"], ["f8", "2"]]) {
  await page.locator(`#biz-${k}`).fill(v);
  await page.locator(`#biz-${k}`).blur();
  await page.waitForTimeout(200);
}
await page.waitForFunction(() => document.querySelector(".biz-kpi b")?.textContent?.startsWith("2.88"));
check("étape 17 : note provisoire 2.88 / 5 · 8/8 critères", (await page.locator(".biz-kpi").first().textContent()).includes("8/8"));
await page.goto(`${projectUrl}?module=parcours&etape=19`);
await page.locator('.decision-grid button:has-text("GO sous conditions")').click();
await page.waitForFunction(() => document.querySelector('.decision-grid button[aria-pressed="true"]')?.textContent === "GO sous conditions");
check("étape 19 : décision « GO sous conditions » sélectionnée", true);
await page.locator('button:has-text("Marquer terminée")').click();
await page.waitForSelector('button:has-text("Terminée ✓")');
await page.screenshot({ path: `${OUT}/new-19-desktop.png`, fullPage: true });
await page.goto(`${projectUrl}?module=parcours`);
await page.waitForSelector(".parcours-steps-summary");
await attendu(page.waitForFunction(() => /1 \/ 21/.test(document.querySelector(".parcours-steps-summary")?.textContent || ""), null, { timeout: 10000 }), "avant « vue d'ensemble : 1 / 21 étapes terminées »");
check("vue d'ensemble : 1 / 21 étapes terminées", (await page.locator(".parcours-steps-summary").textContent()).includes("1 / 21"));
// Une intention retenue en amont rétrograde le GO (règle du prototype)
await page.goto(`${projectUrl}?module=parcours&etape=12`);
await page.waitForSelector(".h7-proposal");
await page.locator(".h7-proposal").nth(0).locator('button:has-text("Retenir")').first().click();
await page.waitForFunction((h) => document.querySelector(h)?.textContent?.includes("1 choix retenu"), HARMONIE);
await page.goto(`${projectUrl}?module=parcours&etape=19`);
await page.waitForSelector(".decision-grid");
await attendu(page.waitForFunction(() => document.querySelector('.decision-grid button[aria-pressed="true"]')?.textContent === "À reprendre", null, { timeout: 10000 }), "avant « étape 12 retenue → étape 19 repasse « À reprendre » et n'est plus terminée »"); // cache restauré périmé puis relu
check("étape 12 retenue → étape 19 repasse « À reprendre » et n'est plus terminée", (await page.locator('.decision-grid button[aria-pressed="true"]').textContent()) === "À reprendre" && (await page.locator('button:has-text("Marquer terminée")').count()) === 1);

// 6. Exemple P.118 importé
await page.goto(`${BASE}/projets`);
await page.waitForSelector(".project-list");
await page.waitForSelector('[data-projets-volet="exemples"]');
check("page Projets : les projets d'abord, « Nouveau projet » et « Exemples » repliés dessous", (await page.locator("#project-list-heading, [data-projets-volet]:not([open])").evaluateAll((e) => e.map((x) => x.id || x.dataset.projetsVolet).join(","))) === "project-list-heading,nouveau,exemples");
await page.goto(`${BASE}/accueil`);
await page.locator('.workspace-entry-actions a:has-text("Nouveau projet")').click();
// facultatif : le résultat de cette attente est le contrôle lui-même
check("accueil → « Nouveau projet » : le formulaire replié s'ouvre", await page.locator("#project-code").waitFor({ state: "visible", timeout: 10000 }).then(() => true).catch(() => false));
await ouvrirVoletProjets(page, "exemples");
let importProgressSeen = false;
await measure("import de l'exemple P.118 → vue d'ensemble affichée", async () => {
  await page.locator('.example-card button:has-text("Importer")').first().click();
  importProgressSeen = await attendu(page.waitForSelector(".example-card-progress", { timeout: 3000 }).then(() => true), "avant « import de l'exemple : état « Import en cours… » visible sur la carte pendant la copie, … »");
  await page.waitForURL(/\/projets\/proj_/);
  await page.waitForSelector(".parcours-steps-summary");
});
const exampleUrl = page.url().split("?")[0];
const importToastSeen = await attendu(page.waitForFunction(() => /Exemple importé : votre copie/.test(document.querySelector(".h7-toast")?.textContent || ""), null, { timeout: 5000 }).then(() => true), "avant « import de l'exemple : état « Import en cours… » visible sur la carte pendant la copie, … »");
check("import de l'exemple : état « Import en cours… » visible sur la carte pendant la copie, puis message « Exemple importé : votre copie … est prête »", importProgressSeen, importToastSeen ? "toast vu" : "toast non observé (effacé avant la lecture)");
check("exemple : 21 / 21 étapes terminées", (await page.locator(".parcours-steps-summary").textContent()).includes("21 / 21"));
// Les deux accueils partagent la vue d’ensemble du dossier explicitement consulté.
// Le parcours complet et ses phases restent dans le dossier et son module dédié.
await page.goto(`${BASE}/accueil`);
await page.waitForSelector(".dossier-preview-svg svg", { timeout: 30000 });
await page.locator(".dossier-overview .dossier-preview").waitFor({ timeout: 20000 });
const appNav = (await page.locator('.app-nav > a,.app-nav > button,.app-nav > .sidebar-studio > .sidebar-studio-tete > a').allTextContents()).map((t) => t.trim()).join("|");
check("accueil : barre verticale Accueil, Projets, Studio (après Projets, D07), Collaboration (demande du 27-11-2026), GeoData en tête du groupe secondaire, recherche de projet et état de plateforme", appNav === "Accueil|Projets|Studio|Collaboration" && (await page.locator(".app-nav-secondary a").first().getAttribute("aria-label")) === "GeoData" && (await page.getByRole("button", { name: "Rechercher un projet", exact: true }).count()) === 1 && (await page.getByRole("button", { name: "État de la plateforme", exact: true }).count()) === 1 && (await page.locator(".app-sidebar").isVisible()), appNav);
check("accueil : salut dans la barre haute, Importer et Nouveau projet accessibles", /^Bonjour .+,$/.test((await page.locator(".fadi-topbar-title h1").textContent()).trim()) && (await page.locator('.workspace-entry-actions button:has-text("Importer")').count()) === 1 && (await page.locator('.workspace-entry-actions a:has-text("Nouveau projet")').count()) === 1);
const homePreviewCaption = await page.locator(".dossier-preview figcaption").textContent();
check("accueil : dernier dossier P.118 explicite, aperçu réel des 6 niveaux, une seule action utile (Tâche 3, lot Design L4) et aucun pied de carte", (await page.locator(".dossier-section-heading p").textContent()) === "P.118 — Escalier B et mezzanine" && (await page.locator('.dossier-preview-svg svg g[data-level]').count()) === 6 && /Aperçu conceptuel/.test(homePreviewCaption) && (await page.locator('.dossier-section-heading a').getAttribute("href")) === new URL(exampleUrl).pathname && (await page.locator(".dossier-primary-action").count()) === 1 && (await page.locator(".dossier-card-footer").count()) === 0, homePreviewCaption);
await page.waitForFunction(() => /point\(s\) d’attention calculé\(s\)/.test(document.querySelector(".dossier-status-strip")?.textContent ?? ""), null, { timeout: 20000 });
const dossierStates = await page.locator(".dossier-status-strip > div").allTextContents();
check("accueil : 21 étapes terminées, revue technique calculée et envois en attente suivis séparément", dossierStates.length === 3 && /21 \/ 21 étapes terminées/.test(dossierStates[0]) && /Revue technique/.test(dossierStates[1]) && Number(/(\d+) point\(s\) d’attention/.exec(dossierStates[1])?.[1]) >= 7 && /Aucun envoi en attente/.test(dossierStates[2]), dossierStates.join(" | "));
check("accueil : seule la vue d’ensemble est reprise, sans dupliquer phases, modules et documents du projet", (await page.locator(".dossier-overview").count()) === 1 && (await page.locator(".dossier-journey,.dossier-modules,.dossier-resources,.overview-step").count()) === 0);
await page.setViewportSize({ width: 1536, height: 960 });
check("accueil (1536 px) : salut en haut, carte et barre visibles, sans débordement horizontal", await page.evaluate(() => document.querySelector(".fadi-topbar-title").getBoundingClientRect().top < 140 && document.querySelector(".dossier-overview").getBoundingClientRect().width > 0 && document.querySelector(".app-sidebar").getBoundingClientRect().width > 0 && document.documentElement.scrollWidth <= innerWidth + 1));
await page.screenshot({ path: `${OUT}/00-accueil-desktop.png`, fullPage: true });
await page.setViewportSize({ width: 980, height: 2000 });
check("accueil (980 px) : salut en haut et page sans défilement horizontal", await page.evaluate(() => document.querySelector(".fadi-topbar-title").getBoundingClientRect().top < 140 && document.documentElement.scrollWidth <= innerWidth + 1));
// Le réglage du nom reste accessible depuis le salut et persiste dans le compte.
await page.getByRole("button", { name: "Changer le nom affiché", exact: true }).click();
await page.getByRole("dialog").waitFor();
await page.getByLabel("Comment vous appeler ?", { exact: true }).fill("Roch");
await page.locator('.home-name-form button[type="submit"]').click();
await page.waitForFunction(() => document.querySelector(".fadi-topbar-title h1")?.textContent?.includes("Bonjour Roch,"), null, { timeout: 10000 });
check("accueil : nom édité → Bonjour Roch, avatar RO et compte mis à jour", (await page.locator(".fadi-topbar-title h1").textContent()).trim() === "Bonjour Roch," && (await page.locator(".app-user .avatar").textContent()) === "RO" && (await page.locator(".app-user-name").textContent()).startsWith("Roch"));
await page.setViewportSize({ width: 390, height: 844 });
await page.screenshot({ path: `${OUT}/00-accueil-mobile.png`, fullPage: true });
check("accueil (téléphone) : barre du bas affichée, rail masqué (lot Design L6) et aucun défilement horizontal", ((await page.locator("[data-fd-barre-bas]").isVisible()) && !(await page.locator(".app-sidebar").isVisible())) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
await page.setViewportSize({ width: 1280, height: 900 });
// La page du projet conserve les six phases et leurs 21 liens d’origine.
await page.locator(".dossier-section-heading a").click();
await page.locator(".dossier-phases").waitFor();
check("accueil du projet : 6 phases, états réels 3/3, 5/5, 4/4, 4/4, 3/3, 2/2 et lien de revue du même dossier à l’étape 11 (bilan)", (await page.locator(".dossier-phases > li").count()) === 6 && (await page.locator(".dossier-phases summary small").allTextContents()).join(" ") === "3/3 5/5 4/4 4/4 3/3 2/2" && (await page.locator(".dossier-review-link").getAttribute("href")) === `${new URL(exampleUrl).pathname}?module=parcours&etape=11&bilan=1`);
await page.locator(".dossier-phases summary").nth(1).click();
check("accueil du projet : déplier Programmer donne les 5 étapes 04 à 08 avec leur état", (await page.locator(".dossier-phases details[open] li").count()) === 5 && (await page.locator(".dossier-phases details[open] li a > span").allTextContents()).map((text) => text.slice(0, 2)).join(" ") === "04 05 06 07 08");
await page.goto(`${exampleUrl}?module=parcours`);
await page.waitForSelector(".overview-step");
check("action avant l’aperçu : Consulter le Parcours ouvre ses 21 cartes complètes", page.url().startsWith(exampleUrl) && new URL(page.url()).searchParams.get("module") === "parcours" && (await page.locator(".overview-step").count()) === 21);
await attendu(page.waitForFunction(() => /empreinte [0-9a-f]{8}/.test(document.querySelector(".project-header-meta")?.textContent || ""), null, { timeout: 15000 }), "avant « en-tête du projet : « Révision du modèle : 1 · empreinte <hash> » (détail technique … »");
check("en-tête du projet : « Révision du modèle : 1 · empreinte <hash> » (détail technique déplacé hors de l'accueil)", /Révision du modèle : 1 · empreinte [0-9a-f]{8}/.test((await page.locator(".project-header-meta").textContent()).replace(/\s+/g, " ")));
await page.goto(`${exampleUrl}?module=parcours`);
await page.waitForSelector(".parcours-steps-summary");
await page.waitForSelector(".seed888", { timeout: 10000 });
const [kmzDl] = await Promise.all([page.waitForEvent("download"), page.locator('.seed888 a:has-text("118_exemple.kmz")').click()]);
const kmzBytes = await (await import("node:fs/promises")).readFile(await kmzDl.path());
check("exemple : « Documents de base intégrés » (118_exemple.kmz, ZONE-I-5.pdf, scénario étudié) → KMZ téléchargé intact (1 566 octets, archive zip)", (await page.locator(".seed888 a").allTextContents()).join(",") === "118_exemple.kmz,ZONE-I-5.pdf" && /Scénario étudié : P\.118/.test(await page.locator(".seed888 p").textContent()) && kmzBytes.length === 1566 && kmzBytes.subarray(0, 2).toString("latin1") === "PK");
await measure("ouverture de l'étape 02 de l'exemple (réponses renseignées, panneau Harmonie de l'exemple)", async () => {
  await page.goto(`${exampleUrl}?module=parcours&etape=2`);
  await page.waitForSelector(".reference-answers");
  await page.waitForSelector(".h7-panel-reference");
});
check("exemple étape 02 : bandeau « Parcours du projet · ÉTAPE 02 / 21 · Comprendre le site » avec « Harmonie de l’étape », retour, accueil ; « Harmonie · Site constructible · 1 choix retenu »", (await page.locator(".atelier-stage-header .top-stage").textContent()) === "ÉTAPE 02 / 21 · Comprendre le site" && (await page.locator("#h7-shortcut").count()) === 1 && (await page.locator(".h7-panel > summary").textContent()).includes("Site constructible · 1 choix retenu"));
check("exemple étape 02 (référence) : « Réponses renseignées · 02 », 12 rubriques en lecture, f1 nommant sa nature (`bookBlock` du prototype)", (await page.locator(".reference-answers h2").textContent()) === "Réponses renseignées · 02" && (await page.locator(".reference-answers .ex81-answers > div").count()) === 12 && (await page.locator(".reference-answers dd").first().textContent()).startsWith("[DONNÉE / CALCUL DU FICHIER SOURCE]") && (await page.locator("#biz-f1").count()) === 0);
await page.locator("#h7-shortcut").click();
await page.waitForFunction(() => document.querySelector(".h7-panel-reference")?.open, null, { timeout: 5000 });
check("« Harmonie de l’étape » → panneau de l'exemple ouvert : onglets « Choix illustré / Alternatives expliquées / Intentions reçues / transmises »", (await page.locator(".h7-panel-reference .h7-tabs button").allTextContents()).join("|") === "Choix illustré|Alternatives expliquées|Intentions reçues / transmises");
// Récit de l'exemple (`storyHTML` du prototype, en-tête du panneau) : étiquette, titre, décision, trois actions, cadre de démonstration, choix déjà arbitré ; référence : « Étape illustrée ✓ ».
const storyActions = await page.locator(".ex81-story .ex81-actions > *").allTextContents();
check("exemple étape 02 : récit « EXEMPLE RÉSOLU · 02 / 21 », actions « Voir le choix Harmonie et sa transmission » / « Essayer une variante en copie » / « Dossier complet de l’exemple », pli « Cadre de démonstration et hypothèses », « CHOIX A · DÉJÀ ARBITRÉ »", (await page.locator(".ex81-story > .ex81-tag").textContent()) === "EXEMPLE RÉSOLU · 02 / 21" && storyActions.join("|") === "Voir le choix Harmonie et sa transmission|Essayer une variante en copie|Dossier complet de l’exemple" && (await page.locator(".ex81-frame > summary").textContent()) === "Cadre de démonstration et hypothèses" && (await page.locator(".ex81-selected .ex81-tag").textContent()) === "CHOIX A · DÉJÀ ARBITRÉ", storyActions.join("|"));
check("exemple (référence) : « Étape illustrée ✓ », inactif", (await page.locator(".step-detail-nav .step-done").textContent()) === "Étape illustrée ✓" && (await page.locator(".step-detail-nav .step-done").isDisabled()));
await page.screenshot({ path: `${OUT}/02-desktop.png`, fullPage: true });
// « Alternatives expliquées » : le parti illustré « Retenue dans l’exemple », les autres « Écartée pour cet exemple » avec les alternatives pour motif (arbitrages rejoués à l'import).
await page.locator('.h7-panel-reference .h7-tabs button[data-tab="compare"]').click();
const compareRows = await page.locator(".h7-panel-reference .h7-tab-content .ex81-table tbody tr").allTextContents();
check("exemple étape 02 : « Alternatives expliquées » — A « Retenue dans l’exemple », B et C « Écartée pour cet exemple · Alternative non retenue dans ce scénario »", compareRows.length === 3 && /^A.*Retenue dans l’exemple/.test(compareRows[0]) && /Écartée pour cet exemple.*Alternative non retenue dans ce scénario/.test(compareRows[1]) && /Écartée pour cet exemple/.test(compareRows[2]), compareRows.map((r) => r.slice(0, 60)).join(" | "));
await page.locator('.ex81-actions button:has-text("Voir le choix Harmonie et sa transmission")').click();
await attendu(page.waitForFunction(() => document.querySelector(".h7-panel")?.open && document.querySelector('.h7-tabs button[data-tab="transfer"]')?.getAttribute("aria-pressed") === "true" && document.activeElement?.getAttribute("data-tab") === "transfer", null, { timeout: 5000 }), "avant « « Voir le choix Harmonie et sa transmission » → onglet « Intentions reçues / transmises » … »");
check("« Voir le choix Harmonie et sa transmission » → onglet « Intentions reçues / transmises » focalisé : intention de l'étape 01 (texte = décision du récit de 01, bouton d'origine), choix H01-A transmis avec ses destinations", (await page.evaluate(() => document.activeElement?.getAttribute("data-tab"))) === "transfer" && (await page.locator(".h7-panel-reference .h7-tab-content").textContent()).includes("H01-A") && (await page.locator('.h7-panel-reference .h7-tab-content .ex81-goto:has-text("01 · Parcelle / Site existant")').count()) >= 1);
const [dossierDl] = await Promise.all([page.waitForEvent("download"), page.locator('.ex81-actions a:has-text("Dossier complet de l’exemple")').click()]);
const dossierHtml = await (await import("node:fs/promises")).readFile(await dossierDl.path(), "utf8");
check("« Dossier complet de l’exemple » → P118_Exemple_Resolu_V8_19.html : 21 étapes avec réponses et traces, budget, bilan du bâtiment dessiné, registre des hypothèses", dossierDl.suggestedFilename() === "P118_Exemple_Resolu_V8_19.html" && (dossierHtml.match(/<section class="ex81-report-step">/g) || []).length === 21 && /EXEMPLE ENTIÈREMENT RENSEIGNÉ/.test(dossierHtml) && /Scénario défavorable/.test(dossierHtml) && /BILAN HARMONIE · BÂTIMENT DESSINÉ/.test(dossierHtml) && /Registre des hypothèses/.test(dossierHtml), `${dossierDl.suggestedFilename()} · ${dossierHtml.length} caractères`);
await page.goto(`${exampleUrl}?module=parcours&etape=6`);
await page.waitForSelector(".programme-case");
check("exemple étape 06 : répartition liée au modèle (1 366,02 m²)", (await page.locator(".programme-case").textContent()).replace(/ | /g, " ").includes("1 366,02 m²"));
await page.screenshot({ path: `${OUT}/06-desktop.png`, fullPage: true });
await page.goto(`${exampleUrl}?module=parcours&etape=14`);
await page.waitForSelector(".reference-answers .ex81-budget");
// Référence : « Réponses renseignées · 14 » en lecture (pas de formulaire ni de KPI de saisie), avec le budget du scénario (`bookBlock` + `budgetHTML`) :
// référence et scénario défavorable calculés sur les réponses des étapes 14 / 15 — les montants que l'exemple énonce lui-même.
check("exemple étape 14 (référence) : réponses en lecture, montants importés (Foncier / acquisition : 3 200 000), pas de formulaire", (await page.locator(".reference-answers h2").textContent()) === "Réponses renseignées · 14" && (await page.locator(".reference-answers dd").first().textContent()).replace(/[\u202f\u00a0]/g, " ") === "3 200 000" && (await page.locator(".biz-kpis").count()) === 0);
const budgetText = (await page.locator(".reference-answers .ex81-budget").textContent()).replace(/[\u202f\u00a0]/g, " ");
check("exemple étape 14 : budget du scénario — Investissement 24 000 000 → 26 400 000 MAD (scénario défavorable), « Décision du cas : … 2 400 000 MAD de besoin additionnel »", /Investissement24 000 000 MAD26 400 000 MAD/.test(budgetText) && /Décision du cas : le stress de CAPEX crée 2 400 000 MAD de besoin additionnel/.test(budgetText), budgetText.slice(0, 160));
await page.screenshot({ path: `${OUT}/14-desktop-exemple.png`, fullPage: true });
// « Essayer une variante en copie » (`copy()` du prototype, action du récit dans le panneau de l'exemple) : nouveau projet modifiable « P.118 — ma variante de l’exemple résolu », Parcours complet, l'original intact.
await page.locator("#h7-shortcut").click();
await page.waitForFunction(() => document.querySelector(".h7-panel-reference")?.open, null, { timeout: 5000 });
await page.locator('.ex81-actions button:has-text("Essayer une variante en copie")').click();
await page.waitForURL((u) => /\/projets\/proj_/.test(u.toString()) && !u.toString().startsWith(exampleUrl), { timeout: 30000 });
await page.waitForSelector(".parcours-steps-summary");
const variantUrl = page.url().split("?")[0];
const variantToast = await page.locator(".h7-toast").textContent().catch(() => "");
check("« Essayer une variante en copie » → « P.118 — ma variante de l’exemple résolu » ouverte dans le Parcours (21 / 21 étapes terminées), message de copie", new URL(page.url()).searchParams.get("module") === "parcours" && (await page.locator(".fadi-topbar-title h1").textContent()) === "P.118 — ma variante de l’exemple résolu" && (await page.locator(".parcours-steps-summary").textContent()).includes("21 / 21 étapes terminées"), variantToast);
await page.goto(`${variantUrl}?module=parcours&etape=14`);
await page.waitForSelector(".biz-kpis");
check("variante étape 14 : formulaire modifiable, KPI calculés depuis les montants importés (24 000 000)", (await page.locator(".biz-kpis").textContent()).replace(/[\u202f\u00a0]/g, " ").includes("24 000 000") && (await page.locator("#biz-f1").count()) === 1);
await page.goto(`${variantUrl}?module=parcours&etape=2`);
await page.waitForSelector("#biz-f1");
check("variante : « Terminée ✓ » actif (copie modifiable), formulaire et panneau Harmonie générés — pas de récit (présentation du prototype pour une copie) ; l'original reste la référence", (await page.locator(".step-detail-nav .step-done").textContent()) === "Terminée ✓" && !(await page.locator(".step-detail-nav .step-done").isDisabled()) && (await page.locator(".ex81-story").count()) === 0 && (await page.locator(".h7-panel:not(.h7-panel-reference)").count()) === 1 && (await page.evaluate(async (pid) => (await (await fetch(`/projects/${pid}`, { credentials: "include" })).json()).exampleMode, exampleUrl.split("/").pop())) === "reference");

// 6b. Atelier (modèle typé) sur l'exemple : niveaux, référence protégée → copie de travail automatique, dessin d'un mur
// persisté (révision), annuler / rétablir persistés, second appareil à la même révision, rechargement.
const examplePid = exampleUrl.split("/").pop();
/** Le modèle typé tel que le serveur le sert. */
const modelOf = async (pid) => {
  // Une connexion réutilisée peut être coupée (ECONNRESET) : une seconde tentative, jamais plus.
  try {
    return await (await page.request.get(`${BASE}/projects/${pid}/atelier/model`)).json();
  } catch {
    await page.waitForTimeout(300);
    return (await page.request.get(`${BASE}/projects/${pid}/atelier/model`)).json();
  }
};
const wallsOn = async (pid, niveauId) => {
  const r = await modelOf(pid);
  const murs = Object.values(r.modele.objets).filter((o) => o.classe === "mur" && o.niveauId === niveauId);
  return { walls: murs.length, revision: r.revision, heights: murs.map((w) => w.params.hauteur?.value ?? null) };
};
const rdcWallsOf = (pid) => wallsOn(pid, "rdc");
const rdcWalls = () => rdcWallsOf(examplePid);
const atelierPret = (p = page) => p.waitForSelector(".atelier-n .plan2d [data-objet]", { timeout: 30000 });
const choisirNiveau = async (nom, p = page) => {
  await p.locator(".nav-niveaux button", { hasText: nom }).first().click();
  await p.waitForTimeout(250);
};
const atelierEnregistre = (p = page, timeout = 20000) => attendu(p.waitForFunction(() => document.querySelector(".barre-sync")?.dataset.etat === "enregistre", null, { timeout }), "avant « étape suivante »");
/** Attente côté Node (révision du serveur) — sans relecture en boucle depuis l'onglet. */
const waitRevisionAbove = async (pid, n, timeoutMs = 20000) => {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if ((await (await page.request.get(`${BASE}/projects/${pid}`)).json()).modelRevision > n) return true;
    await page.waitForTimeout(300);
  }
  return false;
};
/** Un mur tracé en saisie de précision depuis un point de la zone de travail (fractions de sa largeur / hauteur). */
const tracerMur = async (fx, fy = 0.5, saisie = "3;0") => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("m");
  const b = await page.locator(".plan2d").boundingBox();
  await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy);
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
  await page.keyboard.type(saisie);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
};
const raccourci = async (touches) => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press(touches);
};
await measure("ouverture de l'Atelier (modèle P.118 typé, plan affiché)", async () => {
  await page.goto(`${exampleUrl}?module=atelier`);
  await atelierPret();
});
check("atelier : site P.118 rattaché au cadastre (EPSG:26191 · parcelle 1345,55 m² · origine du repère local)", /EPSG:26191 · parcelle 1345,55 m² · origine locale/.test(await page.locator("#atelier-site-info").textContent()));
check("atelier : 6 niveaux", (await page.locator(".nav-niveaux li").count()) === 6);
check("atelier : cinq repères (barre, outils, navigateur, zone de travail, inspecteur et modifications)", (await page.locator(".atelier-n-barre, .atelier-n-outils, .atelier-n-gauche, .atelier-n-travail, .atelier-n-droite").count()) === 5);
const before = await rdcWalls();
check("atelier : 39 murs au RDC avant dessin, révision 1", before.walls === 39 && before.revision === 1, JSON.stringify(before));
// Référence protégée de l'exemple (`demoP118V81.mode = "reference"`) : la barre l'annonce, et la première modification validée crée la
// copie de travail automatiquement (prototype : `copy('P.118 — copie de travail · Atelier', { stayInAtelier: true, automatic: true })`).
check("atelier de la référence : « Exemple protégé : première modification dans une copie automatique. »", /Exemple protégé : première modification dans une copie automatique\./.test(await page.locator(".atelier-n-reference").textContent()));
await choisirNiveau("RDC");
await tracerMur(0.45);
await page.waitForURL((u) => /\/projets\/proj_/.test(u.toString()) && !u.toString().includes(examplePid) && /module=atelier/.test(u.toString()), { timeout: 30000 });
const atelierUrl = page.url().split("?")[0];
const atelierPid = atelierUrl.split("/").pop();
const copyToastSeen = await attendu(page.waitForFunction(() => /Copie de travail créée automatiquement · exemple original conservé\./.test(document.querySelector(".h7-toast")?.textContent || ""), null, { timeout: 6000 }).then(() => true), "avant « atelier de la référence : un mur dessiné → copie de travail créée automatiquement (« … »"); // s'efface de lui-même après 3,6 s
await atelierPret();
await waitRevisionAbove(atelierPid, 1);
await atelierEnregistre();
const copyProject = await (await page.request.get(`${BASE}/projects/${atelierPid}`)).json();
const afterDraw = await rdcWallsOf(atelierPid);
const referenceAfter = await rdcWalls();
check("atelier de la référence : un mur dessiné → copie de travail créée automatiquement (« P.118 — copie de travail · Atelier », mode modifiable), écran basculé sur la copie, même module", copyProject.code === "P.118" && copyProject.name === "copie de travail · Atelier" && copyProject.exampleMode === "editable" && copyProject.sourceExampleId === "p118-exemple-complet" && page.url().includes("module=atelier") && (await page.locator(".fadi-topbar-title h1").textContent()) === "P.118 — copie de travail · Atelier", JSON.stringify({ name: copyProject.name, mode: copyProject.exampleMode, title: await page.locator(".fadi-topbar-title h1").textContent() }));
check("copie de travail : le mur dessiné y est enregistré → 40 murs, révision 2 ; la référence reste à 39 murs, révision 1", afterDraw.walls === 40 && afterDraw.revision === 2 && referenceAfter.walls === 39 && referenceAfter.revision === 1, JSON.stringify({ afterDraw, referenceAfter }));
check("copie de travail : plus de note « Exemple protégé » (toast de navigation « Copie de travail créée automatiquement… »)", (await page.locator(".atelier-n-reference").count()) === 0, copyToastSeen ? "toast vu" : "toast non observé (effacé avant la lecture)");
await page.screenshot({ path: `${OUT}/atelier-concevoir-wall-desktop.png`, fullPage: true });
await measure("annulation d'un mur → enregistrée sur le serveur (révision avancée)", async () => {
  await raccourci("Control+z");
  await waitRevisionAbove(atelierPid, 2);
});
const afterUndo = await rdcWallsOf(atelierPid);
check("copie de travail : annuler → 39 murs, révision 3 (l'annulation modifie l'état persistant)", afterUndo.walls === 39 && afterUndo.revision === 3, JSON.stringify(afterUndo));
await raccourci("Control+Shift+z");
await waitRevisionAbove(atelierPid, 3);
const afterRedo = await rdcWallsOf(atelierPid);
check("copie de travail : rétablir → 40 murs, révision 4 (le rétablissement est persisté lui aussi)", afterRedo.walls === 40 && afterRedo.revision === 4, JSON.stringify(afterRedo));
// Second appareil (même compte, autre navigateur) : le modèle enregistré est relu à la même révision, avec le mur rétabli.
const ctxDevice2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ouvrirSectionsPliables(ctxDevice2);
const device2 = await ctxDevice2.newPage();
await device2.goto(`${BASE}/connexion`);
await device2.fill('input[name="email"]', email);
await device2.fill('input[name="password"]', "scenario-pass-123");
await device2.click('button[type="submit"]');
await device2.waitForURL(/\/(projets|accueil)/);
await device2.goto(`${atelierUrl}?module=atelier`);
await atelierPret(device2);
const device2Model = await (await device2.request.get(`${BASE}/projects/${atelierPid}/atelier/model`)).json();
const device1Model = await modelOf(atelierPid);
check("second appareil : le modèle est relu à la même révision (objets identiques), 6 niveaux affichés", device2Model.revision === 4 && JSON.stringify(device2Model.modele.objets) === JSON.stringify(device1Model.modele.objets) && (await device2.locator(".nav-niveaux li").count()) === 6 && /Enregistré · r4/.test(await device2.locator(".barre-sync").textContent()), JSON.stringify({ rev: device2Model.revision, barre: await device2.locator(".barre-sync").textContent() }));
await ctxDevice2.close();
await measure("rechargement de la page de l'Atelier → plan affiché", async () => {
  await page.reload();
  await atelierPret();
});
check("copie de travail : rechargement → modèle toujours là", (await page.locator(".nav-niveaux li").count()) === 6);

// 6b'. Acceptation P.118 dans l'Atelier (copie de travail) : chaque niveau × chaque présentation 3D (bâtiment, niveau actif, éclaté)
// et chaque vue technique (plan, coupes N–S / E–O, quatre façades) rendus sans vue vide ni erreur ; la mezzanine modifiée en plan puis
// relue en 3D ; hauteur du mur modifiée (inspecteur) ; Pousser / tirer activable ; annuler / rétablir persistés ; réouverture sur un autre
// appareil à la même révision ; exports DXF / SVG / CSV / PNG enregistrés au catalogue ; tableau des surfaces de la même révision.
const errorsBeforeAcceptance = consoleErrors.length;
const rendus3D = () => page.evaluate(() => window.fadiMesures3D?.rendus?.length ?? 0);
const apresRendu = async (n0) => attendu(page.waitForFunction((n) => (window.fadiMesures3D?.rendus?.length ?? 0) > n, n0, { timeout: 10000 }), "avant « acceptation · 6 niveaux × 3 présentations 3D (bâtiment, niveau actif, éclaté) : chaque … »");
await page.locator('.barre-mode button:has-text("3D")').click();
await page.waitForFunction(() => (window.fadiMesures3D?.triangles ?? 0) > 0, null, { timeout: 30000 });
const niveauxNoms = await page.locator(".nav-niveaux button span:first-child").allTextContents();
const combos = [];
for (const presentation of ["Bâtiment", "Niveau actif", "Éclaté"]) {
  for (const nom of niveauxNoms) {
    const n0 = await rendus3D();
    await choisirNiveau(nom);
    await page.locator('.vue3d-commandes select[aria-label="Présentation"]').selectOption({ label: presentation });
    await apresRendu(n0);
    if (!((await page.evaluate(() => window.fadiMesures3D.triangles)) > 0)) combos.push(`${nom}/${presentation}:vide`);
  }
}
check("acceptation · 6 niveaux × 3 présentations 3D (bâtiment, niveau actif, éclaté) : chaque combinaison rendue (image non vide), aucune erreur JavaScript", niveauxNoms.length === 6 && combos.length === 0 && consoleErrors.length === errorsBeforeAcceptance, combos.join(" ") || `${niveauxNoms.length} niveaux`);
await page.locator('.vue3d-commandes select[aria-label="Présentation"]').selectOption({ label: "Bâtiment" });
const techViews = [];
for (const vue of ["Plan (dessus)", "Coupe nord–sud", "Coupe est–ouest", "Façade nord", "Façade sud", "Façade est", "Façade ouest"]) {
  const n0 = await rendus3D();
  await page.locator('.vue3d-commandes select[aria-label="Vue"]').selectOption({ label: vue });
  await apresRendu(n0);
  if (!((await page.evaluate(() => window.fadiMesures3D.triangles)) > 0)) techViews.push(`${vue}:vide`);
}
check("acceptation · vues techniques (plan, coupes N–S / E–O, 4 façades) : chacune rendue, aucune erreur JavaScript", techViews.length === 0 && consoleErrors.length === errorsBeforeAcceptance, techViews.join(" "));
await page.locator('.vue3d-commandes select[aria-label="Vue"]').selectOption({ label: "Perspective" });
// Mezzanine modifiée en plan : un mur dessiné, enregistré sur le serveur, relu en 3D (niveau actif) et en vue éclatée.
await allerEnPlan(page);
await choisirNiveau("Mezzanine");
const mezzBefore = await wallsOn(atelierPid, "mezz");
await tracerMur(0.4, 0.45, "2,5;0");
await waitRevisionAbove(atelierPid, mezzBefore.revision);
const mezzAfter = await wallsOn(atelierPid, "mezz");
check("acceptation · mezzanine (plan) : un mur dessiné → enregistré sur le serveur (murs +1, révision avancée)", mezzAfter.walls === mezzBefore.walls + 1 && mezzAfter.revision > mezzBefore.revision, `${mezzBefore.walls} → ${mezzAfter.walls}, révision ${mezzBefore.revision} → ${mezzAfter.revision} · ${await page.locator(".atelier-n-etat").textContent()}`);
await page.locator('.barre-mode button:has-text("3D")').click();
for (const presentation of ["Niveau actif", "Éclaté"]) {
  const n0 = await rendus3D();
  await page.locator('.vue3d-commandes select[aria-label="Présentation"]').selectOption({ label: presentation });
  await apresRendu(n0);
}
check("acceptation · mezzanine relue en 3D (niveau actif) puis en vue éclatée : images non vides, aucune erreur JavaScript", (await page.evaluate(() => window.fadiMesures3D.triangles)) > 0 && consoleErrors.length === errorsBeforeAcceptance);
await page.locator('.vue3d-commandes select[aria-label="Présentation"]').selectOption({ label: "Bâtiment" });
await allerEnPlan(page);
// Hauteur du mur dessiné (encore sélectionné) : 2,40 m dans l'inspecteur, persistée.
const heightField = page.locator('.inspecteur input[id$="-hauteur"]');
let heightChanged = false;
if (await heightField.count()) {
  await heightField.fill("2,4");
  await heightField.press("Enter");
  await waitRevisionAbove(atelierPid, mezzAfter.revision);
  const afterHeight = await wallsOn(atelierPid, "mezz");
  heightChanged = afterHeight.heights.some((h) => Math.abs(Number(h) - 2.4) < 1e-6) && afterHeight.revision > mezzAfter.revision;
}
check("acceptation · hauteur du mur (2,40 m, inspecteur) : appliquée et persistée (révision avancée)", heightChanged, `inspecteur « ${await page.locator(".inspecteur h3").first().textContent().catch(() => "-")} »`);
await page.keyboard.press("Escape");
await page.keyboard.press("u");
await page.waitForTimeout(300);
check("acceptation · Pousser / tirer : outil activé en vue 3D, aide affichée", (await page.locator('.barre-mode button[aria-pressed="true"]').textContent()) === "3D" && /cliquez un mur, un poteau, un solide, une dalle ou une toiture et glissez/.test(await page.locator(".atelier-n-etat").textContent()));
await allerEnPlan(page);
// Annuler / rétablir persistés sur la mezzanine (la hauteur), puis relecture sur un autre appareil à la même révision.
const beforeUndoMezz = await wallsOn(atelierPid, "mezz");
await raccourci("Control+z");
await waitRevisionAbove(atelierPid, beforeUndoMezz.revision);
const afterUndoMezz = await wallsOn(atelierPid, "mezz");
await raccourci("Control+Shift+z");
await waitRevisionAbove(atelierPid, afterUndoMezz.revision);
const afterRedoMezz = await wallsOn(atelierPid, "mezz");
check("acceptation · annuler (hauteur) puis rétablir : chaque pas persisté (révisions successives), état final = hauteur 2,40 m", afterUndoMezz.revision > beforeUndoMezz.revision && !afterUndoMezz.heights.some((h) => Math.abs(Number(h) - 2.4) < 1e-6) && afterRedoMezz.revision > afterUndoMezz.revision && afterRedoMezz.heights.some((h) => Math.abs(Number(h) - 2.4) < 1e-6), `${beforeUndoMezz.revision} → ${afterUndoMezz.revision} → ${afterRedoMezz.revision}`);
await atelierEnregistre();
const ctxDevice3 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ouvrirSectionsPliables(ctxDevice3);
const device3 = await ctxDevice3.newPage();
await device3.goto(`${BASE}/connexion`);
await device3.fill('input[name="email"]', email);
await device3.fill('input[name="password"]', "scenario-pass-123");
await device3.click('button[type="submit"]');
await device3.waitForURL(/\/(projets|accueil)/);
await device3.goto(`${atelierUrl}?module=atelier`);
await atelierPret(device3);
await choisirNiveau("Mezzanine", device3);
const device3Model = await (await device3.request.get(`${BASE}/projects/${atelierPid}/atelier/model`)).json();
const device3Murs = await device3.locator(".plan2d [data-objet]").count();
check("acceptation · autre appareil : la copie se rouvre à la même révision, mezzanine en plan avec son mur (dessin non vide)", device3Model.revision === afterRedoMezz.revision && device3Murs > 10, `révision ${device3Model.revision} vs ${afterRedoMezz.revision} · ${device3Murs} objets`);
await ctxDevice3.close();
// Exports de la même révision : DXF, SVG, CSV (plan) et PNG (vue 3D), chacun téléchargé ET enregistré au catalogue avec niveau, vue et révision.
const exported = [];
for (const kind of ["dxf", "svg", "csv"]) {
  await ouvrirExports(page);
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), page.locator(`[data-export="${kind}"]`).click()]);
  const registered = await attendu(page.waitForFunction((k) => window.__fadiExports?.some((e) => e.kind === k), kind, { timeout: 15000 }).then(() => true), "avant « acceptation · exports DXF, SVG et CSV : téléchargés et enregistrés au catalogue (niveau … »");
  exported.push(`${kind}:${download.suggestedFilename()}:${registered ? "catalogue" : "non enregistré"}`);
}
check("acceptation · exports DXF, SVG et CSV : téléchargés et enregistrés au catalogue (niveau mezzanine, dessin plan, révision courante)", exported.length === 3 && exported.every((e) => /:catalogue$/.test(e)), exported.join(" "));
await page.locator('.barre-mode button:has-text("3D")').click();
await page.waitForFunction(() => (window.fadiMesures3D?.triangles ?? 0) > 0, null, { timeout: 30000 });
await ouvrirExports(page);
const [pngDownload] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), page.locator('[data-export="png"]').click()]);
const pngRegistered = await attendu(page.waitForFunction(() => window.__fadiExports?.some((e) => e.kind === "png"), null, { timeout: 15000 }).then(() => true), "avant « acceptation · export PNG de la vue 3D : téléchargé et enregistré au catalogue »");
check("acceptation · export PNG de la vue 3D : téléchargé et enregistré au catalogue", /\.png$/.test(pngDownload.suggestedFilename()) && pngRegistered, pngDownload.suggestedFilename());
await allerEnPlan(page);
const catalogueDocs = (await (await page.request.get(`${BASE}/projects/${atelierPid}/documents`)).json()).documents;
const drawingDocs = catalogueDocs.filter((d) => d.group === "dessins");
const surfacesDoc = catalogueDocs.find((d) => d.kind === "tableau-surfaces");
check("acceptation · catalogue : 4 dessins / exports « à jour » à la révision courante (DXF · Mezzanine · dessin plan…), tableau des surfaces productible à la même révision", drawingDocs.length === 4 && drawingDocs.every((d) => d.freshness === "a-jour" && d.produced.modelRevision === afterRedoMezz.revision) && drawingDocs.some((d) => /Dessin technique DXF · Mezzanine · dessin plan/.test(d.label)) && surfacesDoc.current.modelRevision === afterRedoMezz.revision, drawingDocs.map((d) => d.label).join(" | "));
const acceptanceSurfaces = await page.request.get(`${BASE}/projects/${atelierPid}/documents/surfaces`);
check("acceptation · tableau des surfaces (CSV) produit depuis cette révision, mezzanine incluse", acceptanceSurfaces.status() === 200 && /Mezzanine/.test(await acceptanceSurfaces.text()) && ((await (await page.request.get(`${BASE}/projects/${atelierPid}/documents`)).json()).documents.find((d) => d.kind === "tableau-surfaces").freshness === "a-jour"));
check("acceptation · aucune erreur JavaScript pendant l'acceptation", consoleErrors.length === errorsBeforeAcceptance, consoleErrors.slice(errorsBeforeAcceptance).join(" | "));
// Référence, étape 10 : Atelier Architectural dans le gabarit commun (navigation conservée) ; « Harmonie » ouvre la sous-page avec le panneau de l'exemple
// (récit, « Lire le bilan du bâtiment conçu » / « Voir les capacités et ambiances » / « Exporter le bilan »).
await page.goto(`${exampleUrl}?module=parcours&etape=10`);
await atelierPret();
check("étape 10 (référence) : page « Atelier Architectural · ÉTAPE 10 / 21 · Concevoir / Tester », enveloppe de Fadi et barre des modules conservées, titre de l'étape replié sous le dessin", (await page.locator(".atelier-stage-title").textContent()) === "Atelier Architectural" && (await page.locator(".top-stage").textContent()) === "ÉTAPE 10 / 21 · Concevoir / Tester" && (await page.evaluate(() => document.body.classList.contains("atelier-workspace") && !document.body.classList.contains("atelier-immersive"))) && (await page.locator(".app-sidebar").isVisible()) && (await page.locator(".fadi-topbar").isVisible()) && (await page.locator(".module-nav").isVisible()) && (await page.locator(".stage10-fold > summary").textContent()) === "Étude de capacité architecturale");
await ouvrirFichier(page);
await page.locator("#atelier-harmonie-button").click();
await page.waitForFunction(() => !document.getElementById("atelier-harmonie-page")?.hidden);
await page.evaluate(() => { document.querySelector(".h7-panel-reference").open = true; });
await page.locator('.h7-panel-reference button:has-text("Lire le bilan du bâtiment conçu")').click();
await page.waitForSelector(".design-review-fold[open] .v62-tabs, .v62-tabs", { timeout: 15000 }).catch(async (err) => {
  await page.screenshot({ path: `${OUT}/echec-bilan-etape10.png`, fullPage: true }).catch(() => {});
  console.log(await page.evaluate(() => [...document.querySelectorAll(".v62-tabs")].map((t) => { const l = []; for (let e = t; e; e = e.parentElement) l.push(`${e.tagName}.${e.className}#${e.id} d=${getComputedStyle(e).display} h=${Math.round(e.getBoundingClientRect().height)}${e.hidden ? " hidden" : ""}`); return l.join(" < "); }).join("\n")));
  throw err;
});
check("étape 10 (référence) : panneau de l'exemple dans la sous-page, « Lire le bilan du bâtiment conçu » ouvre le bilan en ligne ; « Voir les capacités et ambiances des N zones », « Exporter le bilan »", (await page.locator(".h7-panel-reference .ex81-story").count()) === 1 && (await page.locator(".v62-tabs").count()) >= 1 && /Voir les capacités et ambiances des \d+ zones/.test(await page.locator(".h7-panel-reference .ex81-actions").last().textContent()) && (await page.locator('.h7-panel-reference a:has-text("Exporter le bilan")').getAttribute("href")) === `/projects/${examplePid}/design-review/rapport`);
await page.keyboard.press("Escape");
await page.locator(".workflow-back").click();
await page.waitForSelector(".overview-step");
check("étape 10 : « ← » du bandeau → vue d'ensemble, enveloppe de Fadi de retour", !(await page.evaluate(() => document.body.classList.contains("atelier-immersive"))) && (await page.locator(".module-nav").isVisible()));
// Variante (copie modifiable), étape 10 : propositions localisées sur les locaux du modèle (flow-v62 / h7-app), panneau Harmonie généré.
await page.goto(`${variantUrl}?module=parcours&etape=10`);
await atelierPret();
check("étape 10 : l'Atelier est monté dans l'étape (même Atelier que le module)", (await page.locator(".atelier-n .plan2d").count()) === 1);
// Sous-page « Harmonie du bâtiment » (V8.4) : depuis le bouton « Harmonie » de la barre de l'Atelier
await ouvrirFichier(page);
await page.locator("#atelier-harmonie-button").click();
await page.waitForFunction(() => !document.getElementById("atelier-harmonie-page")?.hidden);
check("étape 10 : « Harmonie » (menu Fichier) ouvre la sous-page « Harmonie du bâtiment » (en-tête, 3 rubriques, Atelier masqué)", (await page.locator("#ah84-title").textContent()) === "Harmonie du bâtiment" && (await page.locator(".ah84-links button").count()) === 3 && !(await page.locator(".atelier-n").isVisible()));
// Propositions localisées sur les locaux du modèle (flow-v62 / h7-app)
await page.waitForSelector(".h7-locals");
const localsSummary = `${await page.locator('[data-section-pliable-bouton="harmonie-locales"] .section-pliable-titre').textContent()} | ${await page.locator('[data-section-pliable-resume="harmonie-locales"]').textContent()}`;
check("étape 10 : sous-pli « Propositions localisées sur les usages du modèle », résumé « N propositions »", /^Propositions localisées sur les usages du modèle \| \d+ propositions$/.test(localsSummary), localsSummary);
const localCard = page.locator(".h7-locals .h7-proposal").first();
check("étape 10 : carte locale « H10 · LOCAL », pourquoi calculé sur le polygone, source « Modèle … · objet … »", (await localCard.locator(".h7-kicker").textContent()) === "H10 · LOCAL" && /m² calculés sur le polygone/.test(await localCard.locator("dd").first().textContent()) && /^Modèle [0-9a-f]{8} · objet /.test(await localCard.locator(".h7-source").textContent()));
check("étape 10 : données mobilisées « Modèle courant : 6 niveaux · … zones · empreinte … »", /Modèle courant : 6 niveaux · \d+ zones · empreinte [0-9a-f]{8}\./.test(await page.locator(".h7-panel .h7-fold-body").first().textContent()));
// L'exemple (`makeProject` du prototype) a adapté chaque local avec sa réponse retenue et le parti C : compteur = parti + locaux.
const localCount = await page.locator(".h7-locals .h7-proposal").count();
const localChip = await localCard.locator(".h7-chip").first().textContent();
check("étape 10 : chaque local porte la réponse adaptée par l'exemple (« Adaptée et retenue »), compteur « 1 + N choix retenus »", /Adaptée et retenue/.test(localChip) && (await page.locator(HARMONIE).textContent()).includes(`${1 + localCount} choix retenus`), `${localChip} · ${localCount} locaux`);
await localCard.locator('button:has-text("Confirmer ce choix")').first().click();
await page.waitForFunction(() => /^Retenue/.test(document.querySelector(".h7-locals .h7-proposal .h7-chip")?.textContent || ""), null, { timeout: 10000 });
check("étape 10 : local confirmé (« Retenue »), indépendant du parti retenu → compteur inchangé", (await page.locator(HARMONIE).textContent()).includes(`${1 + localCount} choix retenus`));
await page.screenshot({ path: `${OUT}/10-desktop.png`, fullPage: true });

// 6b'. Bilan Harmonie du bâtiment conçu (flow-v62) : pli, bilan en ligne, plans, transmission, revue, rapport, références directionnelles
// Service MapTiler simulé pour tout le scénario (descripteur de tuiles, tuiles 1 × 1, altimétrie = 40 m + rang) ; clé de session posée pour le bilan.
const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const maptilerLog = [];
await page.route(/^https:\/\/api\.maptiler\.com\//, (route) => {
  const url = new URL(route.request().url());
  maptilerLog.push(url.pathname);
  if (url.pathname === "/maps/satellite/256/tiles.json") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tiles: ["https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg"], maxzoom: 19, attribution: "© MapTiler © OpenStreetMap contributors" }) });
  if (url.pathname.startsWith("/tiles/")) return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1X1 });
  const m = url.pathname.match(/^\/elevation\/(.+)\.json$/);
  if (m) {
    const points = m[1].split(";").map((p) => p.split(",").map(Number));
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(points.map(([lon, lat], i) => [lon, lat, 40 + i])) });
  }
  return route.fulfill({ status: 404, body: "" });
});
await page.evaluate(() => sessionStorage.setItem("fadi.maptiler.session-key", "cle-de-test-scenario"));
await page.locator(".ah84-links button:has-text('Bilan & espaces')").click();
check("sous-page : « Bilan & espaces » ouvre le pli « Bilan du bâtiment, plans et ambiances » avec « Capacités & ambiances des espaces »", (await page.locator("#ah84-bilan").evaluate((d) => d.open)) === true && (await page.locator('button:has-text("Capacités & ambiances des espaces")').count()) === 1);
await page.locator(".design-review-fold > summary").click();
check("étape 10 : pli « Bilan Harmonie du bâtiment conçu · modèle … », 6 niveaux et 74 zones", /^Bilan Harmonie du bâtiment conçu · modèle [0-9a-f]{8}$/.test((await page.locator(".design-review-fold > summary").textContent()).trim()) && /6 niveaux et 74 zones analysables/.test(await page.locator(".design-review-fold .h7-fold-body").textContent()));
await page.locator('.design-review-fold button:has-text("Lire le bilan du bâtiment")').click();
await page.waitForSelector("#v62-report");
check("bilan : « Bilan Harmony du bâtiment conçu », 5 onglets, intentions transmises, actions prioritaires (7 réserves)", (await page.locator("#v62-report h1").textContent()) === "Bilan Harmony du bâtiment conçu" && (await page.locator(".v62-tabs button").count()) === 5 && (await page.locator("#v62-report h2").first().textContent()) === "Intentions transmises et propositions de conception" && (await page.locator("#v62-report .v62-issue").count()) === 7);
await page.locator('.v62-tabs button:has-text("Plans & niveaux")').click();
check("bilan : plan de lecture SVG du RDC (parcelle, emprise, zones, entrée H-ENTREE, nord H-GEO) et tableau des niveaux", (await page.locator(".v62-plan svg").count()) === 1 && /Entrée H-ENTREE/.test(await page.locator(".v62-plan").innerHTML()) && /Nord géographique calculé \(H-GEO\)/.test(await page.locator(".v62-plan").innerHTML()) && (await page.locator(".v62-tab-content .v62-table tbody tr").count()) === 6);
await page.locator("#v62-report-host").screenshot({ path: `${OUT}/10-desktop-bilan.png` });
const [planDl] = await Promise.all([page.waitForEvent("download"), page.locator('a:has-text("Plan de lecture SVG")').click()]);
check("bilan : « Plan de lecture SVG » → Plan_lecture_rdc_V7.svg", planDl.suggestedFilename() === "Plan_lecture_rdc_V7.svg");
await page.locator('.v62-tabs button:has-text("Locaux & Répartition")').click();
check("bilan : tableau des 74 locaux (mesure, cible / écart, lecture)", (await page.locator(".v62-tab-content .v62-table tbody tr").count()) === 74);
await page.locator('.v62-tabs button:has-text("Transmission")').click();
check("bilan : audit des transmissions, 14 contrôles, « Revue de conception » à actualiser", (await page.locator(".v62-tab-content .v62-table:not(.v62-events) tbody tr").count()) === 14 && /revue à actualiser/.test(await page.locator(".v62-tab-content .v62-table:not(.v62-events)").textContent()));
const eventsBefore = (await page.locator(".v62-events tbody tr").allTextContents()).map((t) => t.replace(/\s+/g, " "));
check("bilan · Transmission : « Derniers événements » (10 au plus) relus du journal daté : modèle importé, programme", eventsBefore.length > 0 && eventsBefore.length <= 10 && eventsBefore.some((t) => /modèle/.test(t)) && eventsBefore.some((t) => /programme/.test(t)), eventsBefore.slice(0, 3).join(" | "));
await page.locator('button:has-text("Actualiser la revue de conception")').click();
await page.waitForFunction(() => /Lecture documentaire courante/.test(document.querySelector("#v62-report header p")?.textContent || ""), null, { timeout: 10000 });
await attendu(page.waitForFunction(() => /Revue rattachée aux entrées actuelles/.test(document.querySelector(".v62-tab-content .v62-table:not(.v62-events)")?.textContent || ""), null, { timeout: 10000 }), "avant « bilan : « Actualiser la revue de conception » → revue rattachée aux entrées courantes (le … »");
check("bilan : « Actualiser la revue de conception » → revue rattachée aux entrées courantes (le toast « Bilan de conception actualisé sans lever les réserves. » s'efface de lui-même)", /Revue rattachée aux entrées actuelles/.test(await page.locator(".v62-tab-content .v62-table:not(.v62-events)").textContent()), `toast : ${await page.locator(".h7-toast").textContent().catch(() => "(déjà effacé)")}`);
// Observation déclarée du contexte extérieur (site-note) : refus en dessous de 20 caractères, puis réserve « Contexte extérieur non observé » levée.
await page.locator('.v62-tabs button:has-text("Hypothèses & MapTiler")').click();
await page.waitForSelector("#v62-site-note");
await page.locator('.v62-actions button:has-text("Afficher le satellite")').click();
await page.waitForFunction(() => /9 \/ 9 tuiles reçues/.test(document.querySelector("#v62-map-status")?.textContent || ""), null, { timeout: 10000 });
check("bilan · Hypothèses & MapTiler : « Afficher le satellite » → 9 tuiles autour du centre (zoom 18), marqueur « Centre H-GEO », crédit « repérage calculé, non bornage », « 9 / 9 tuiles reçues ; 0 erreur »", (await page.locator("#v62-map-preview .v62-tiles img").count()) === 9 && (await page.locator("#v62-map-preview .v62-marker").textContent()) === "Centre H-GEO" && /© MapTiler.*repérage calculé, non bornage/.test(await page.locator("#v62-map-preview .v62-map-credit").textContent()) && maptilerLog.some((p) => /^\/tiles\/satellite-v2\/18\//.test(p)) && /9 \/ 9 tuiles reçues ; 0 erreur\. Une observation datée doit être consignée séparément\./.test(await page.locator("#v62-map-status").textContent()), await page.locator("#v62-map-status").textContent());
await page.locator("#v62-map-preview").screenshot({ path: `${OUT}/10-desktop-bilan-satellite.png` });
await page.locator('button:has-text("Collecter l’altitude indicative du centre")').click();
await page.waitForFunction(() => /Altitude de service : 40 m/.test(document.querySelector("#v62-map-status")?.textContent || ""), null, { timeout: 10000 });
check("bilan · Hypothèses & MapTiler : « Collecter l’altitude indicative du centre » → « Altitude de service : 40 m · … · précision topographique non garantie »", /précision topographique non garantie/.test(await page.locator("#v62-map-status").textContent()));
await page.fill("#v62-site-note", "trop court");
await page.locator('button:has-text("Enregistrer comme observation déclarée")').click();
await page.waitForSelector(".site-observation .h7-error", { timeout: 10000 });
check("bilan · Hypothèses & MapTiler : observation trop courte refusée par le serveur (« 20 caractères minimum »)", /20 caractères minimum/.test(await page.locator(".site-observation .h7-error").textContent()));
await page.fill("#v62-site-note", "Voie en T au nord-est, masse voisine R+3 à l'ouest ; relevé sur place le 12/09/2026.");
await page.locator('button:has-text("Enregistrer comme observation déclarée")').click();
await page.waitForFunction(() => /Déclaration utilisateur/.test(document.querySelector(".site-observation-status")?.textContent || ""), null, { timeout: 10000 });
check("bilan : « Enregistrer comme observation déclarée » → statut « Déclaration utilisateur, non contrôle indépendant », daté", /^Déclaration utilisateur, non contrôle indépendant · \d{2}\/\d{2}\/\d{4}/.test(await page.locator(".site-observation-status").textContent()));
await page.locator('.v62-tabs button:has-text("Bilan du bâtiment")').click();
await attendu(page.waitForFunction(() => document.querySelectorAll("#v62-report .v62-issue").length === 6, null, { timeout: 10000 }), "avant « bilan : la réserve « Contexte extérieur non observé » est levée (6 réserves au lieu de … »");
check("bilan : la réserve « Contexte extérieur non observé » est levée (6 réserves au lieu de 7), la revue archivée devient à actualiser", (await page.locator("#v62-report .v62-issue").count()) === 6 && !/Contexte extérieur non observé/.test(await page.locator("#v62-report").textContent()));
await page.locator('.v62-tabs button:has-text("Transmission")').click();
check("bilan · Transmission : « Preuves de contexte extérieur » OK (observation consignée par utilisateur)", /Preuves de contexte extérieur.{0,80}OK/.test((await page.locator(".v62-tab-content").textContent()).replace(/\s+/g, " ")));
const eventsAfter = (await page.locator(".v62-events tbody tr").allTextContents()).map((t) => t.replace(/\s+/g, " "));
check("bilan · Transmission : les événements datés du bilan y figurent (revue conservée, altitude MapTiler du centre, observation déclarée)", eventsAfter.some((t) => /Revue de conception conservée/.test(t)) && eventsAfter.some((t) => /MapTiler.*Altitude indicative du centre/.test(t)) && eventsAfter.some((t) => /Observation déclarée du contexte extérieur/.test(t)), eventsAfter.slice(0, 4).join(" | "));
await page.locator('button:has-text("Actualiser la revue de conception")').click();
await page.waitForFunction(() => /Lecture documentaire courante/.test(document.querySelector("#v62-report header p")?.textContent || ""), null, { timeout: 10000 });
const [bilanDl] = await Promise.all([page.waitForEvent("download"), page.locator('#v62-report a:has-text("Rapport HTML")').click()]);
const bilanHtml = await (await import("node:fs/promises")).readFile(await bilanDl.path(), "utf8");
check("bilan : « Rapport HTML » → Bilan_Harmonie_Batiment_V7.html (synthèse, plan, 74 zones, transmission)", bilanDl.suggestedFilename() === "Bilan_Harmonie_Batiment_V7.html" && bilanHtml.includes("<title>P.118 — Bilan Harmonie du bâtiment conçu · V7</title>") && bilanHtml.includes("Lecture des 74 zones") && bilanHtml.includes("<svg"));
await page.locator('.design-review-fold button:has-text("Outils directionnels documentés")').click();
await page.waitForSelector(".design-compass");
check("références directionnelles : azimut 123,87° hérité de H-GEO + H-ENTREE, statut non prêt (références manquantes)", /^123\.866/.test(await page.locator('.design-compass input[type="number"]').first().inputValue()) && /"ready": false/.test(await page.locator(".design-compass .h7-json").textContent()));
await page.locator('.design-compass input[type="date"]').fill("2026-10-02");
await page.locator('.design-compass input[type="number"]').nth(1).fill("2");
await page.locator('.design-compass input[type="number"]').nth(2).fill("1.5");
await page.locator('.design-compass input[type="text"]').nth(2).fill("Modèle IGRF 2026 — hypothèse");
await page.locator('.design-compass input[type="checkbox"]').check();
await page.locator('button:has-text("Enregistrer les références")').click();
await page.waitForFunction(() => /"ready": true/.test(document.querySelector(".design-compass .h7-json")?.textContent || ""), null, { timeout: 10000 });
check("références directionnelles : « Enregistrer les références » → prêtes (Gua calculé sous hypothèse), étape 10 à réexaminer", /"name": "Qian"/.test(await page.locator(".design-compass .h7-json").textContent()));
await attendu(page.waitForFunction((h) => /À réexaminer/.test(document.querySelector(h)?.textContent || ""), HARMONIE, { timeout: 10000 }), "avant « références directionnelles : l'empreinte de l'étape 10 change → « … · À réexaminer » »");
check("références directionnelles : l'empreinte de l'étape 10 change → « … · À réexaminer »", /À réexaminer/.test(await page.locator(HARMONIE).textContent()));
await page.keyboard.press("Escape");
await page.waitForFunction(() => document.getElementById("atelier-harmonie-page")?.hidden === true);
check("sous-page : Échap → « Retour à l’Atelier », le dessin réapparaît", await page.locator(".atelier-n").isVisible());

// 6c. Étape 01 de l'exemple : outil Parcelle (fichier P.118 servi par Fadi), panneau de l'exemple dans sa colonne gauche (lecture) ;
//     puis, sur la variante (copie modifiable), transmission au modèle et propositions de site modifiables.
await page.goto(`${exampleUrl}?module=parcours&etape=1`);
let h01ref = await parcelleHarmonie();
await page.waitForTimeout(800);
const parcelFrame = page.frameLocator(".parcelle-tool iframe");
check("étape 01 : l'outil Parcelle ouvre le fichier P.118 du projet (« Fichier enregistré », 4 bornes)", (await parcelFrame.locator("#file-status").textContent()) === "Fichier enregistré" && (await parcelFrame.locator("#points-body tr").count()) === 4);
check("étape 01 : « Mes parcelles » liste 118_exemple.kmz · P.118 · El Mansouria · 1 345,55 m²", (await parcelFrame.locator("#parcel-list-body").textContent()).replace(/[\u202f\u00a0]/g, " ").includes("1 345,55 m²"));
check("étape 01 : parcelle liée au modèle", (await page.locator(".parcelle-status").textContent()).includes("Parcelle liée au modèle"));
await h01ref.locator(".h7-panel > summary").click();
await page.waitForTimeout(500);
check("étape 01 (référence) : panneau de l'exemple dans la colonne de l'outil — « Harmonie · Site et paysage · 1 choix retenu », schéma A, légende 15 / 50 / 25 / 10 %, tableau des zones, « Données de site déjà renseignées » (H-CONTEXTE…), carte MapTiler facultative", (await h01ref.locator(".h7-panel > summary").textContent()).includes("Site et paysage · 1 choix retenu") && (await h01ref.locator(".h7-site-svg svg").count()) === 1 && /15 %.*50 %.*25 %.*10 %/s.test((await h01ref.locator(".h7-zones").textContent()).replace(/[\u202f\u00a0]/g, " ")) && (await h01ref.locator(".ex81-table").first().locator("tbody tr").count()) === 4 && /H-CONTEXTE/.test(await h01ref.locator(".ex81-fold").first().textContent()) && (await h01ref.locator('.h7-maptiler button:has-text("Afficher le fond MapTiler")').count()) === 1);
await page.screenshot({ path: `${OUT}/01-desktop.png`, fullPage: true });
// La variante (copie modifiable) : mêmes outils, panneau Harmonie généré (données du site, « Voir le schéma », MapTiler, arbitrages).
const variantPid = variantUrl.split("/").pop();
await page.goto(`${variantUrl}?module=parcours&etape=1`);
h01 = await parcelleHarmonie();
await page.waitForTimeout(800);
await h01.locator(".h7-panel").evaluate((d) => { d.open = true; });
check("variante étape 01 : « Harmonie · Site et paysage · 1 choix retenu », schéma A, « Pourquoi ici » calculé sur la parcelle (approche B.265 → B.266, contexte arrière végétation)", (await h01.locator(".h7-panel > summary").textContent()).includes("Site et paysage · 1 choix retenu") && (await h01.locator(".h7-site-svg svg").count()) === 1 && (await h01.locator(".h7-proposal").nth(0).locator("dd").nth(0).textContent()).includes("Approche étudiée depuis B.265 → B.266, hypothétique."));
// Modifier une borne dans l'outil : l'outil enregistre, Fadi transmet → conflit (bâtiment déjà dessiné), modèle non déplacé
await page.evaluate(() => document.querySelector(".parcelle-tool iframe").contentWindow.ParcelPanels.reveal("fold-vertices"));
const borneX = parcelFrame.locator("#points-body tr").nth(0).locator('input[data-field="x"]');
const borneBefore = await borneX.inputValue();
await borneX.fill(String(Number(borneBefore) + 2));
await borneX.dispatchEvent("change");
await attendu(page.waitForFunction(() => /Conflit avec le bâtiment dessiné/.test(document.querySelector(".parcelle-status")?.textContent || ""), null, { timeout: 15000 }), "avant « variante étape 01 : borne déplacée → « Conflit avec le bâtiment dessiné » (motif du … »");
check("variante étape 01 : borne déplacée → « Conflit avec le bâtiment dessiné » (motif du prototype)", (await page.locator(".v62-alert").textContent().catch(() => "")).includes("Les bornes diffèrent et un bâtiment est déjà dessiné"));
const npAfterConflict = await page.evaluate(async (pid) => {
  const parcels = await (await fetch(`/projects/${pid}/parcels`, { credentials: "include" })).json();
  const m = await (await fetch(`/projects/${pid}/atelier/model`, { credentials: "include" })).json();
  void parcels;
  return m.modele.site.parcelle?.sommets?.[0]?.cadastral?.x;
}, variantPid);
check("variante étape 01 : le modèle n'est pas déplacé par le conflit (B.266 inchangée)", Math.abs(npAfterConflict - 321946.82) < 1e-6, String(npAfterConflict));
await borneX.fill(borneBefore);
await borneX.dispatchEvent("change");
await attendu(page.waitForFunction(() => /Parcelle liée au modèle/.test(document.querySelector(".parcelle-status")?.textContent || ""), null, { timeout: 15000 }), "avant « variante étape 01 : borne rétablie → parcelle de nouveau liée »");
check("variante étape 01 : borne rétablie → parcelle de nouveau liée", (await page.locator(".parcelle-status").textContent()).includes("Parcelle liée au modèle") && (await page.locator(".v62-alert").count()) === 0);
// Données du site : priorité « Séparation des mouvements » → proposition de départ C ; approche documentée sans source → refus
await h01.locator(".h7-panel details.h7-fold").first().locator("> summary").click();
await h01.locator(".h7-panel .h7-form select").nth(2).selectOption("service");
await h01.locator('.h7-panel button:has-text("Enregistrer ces données")').click();
await attendu(page.waitForFunction(() => /^C · Proposition de départ/.test(document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector(".h7-group")?.textContent || ""), null, { timeout: 10000 }), "avant « variante étape 01 : priorité « Séparation des mouvements » → proposition de départ C »");
check("variante étape 01 : priorité « Séparation des mouvements » → proposition de départ C", (await h01.locator(".h7-group").textContent()).startsWith("C · Proposition de départ — Votre priorité déclarée est la séparation des mouvements."));
await h01.locator(".h7-panel .h7-form select").nth(1).selectOption("documented");
await h01.locator(".h7-panel .h7-form input").nth(0).fill("");
await h01.locator('.h7-panel button:has-text("Enregistrer ces données")').click();
await attendu(h01.locator(".h7-panel .h7-error").first().waitFor({ timeout: 10000 }), "avant « variante étape 01 : approche documentée sans source → refus du prototype affiché »");
check("variante étape 01 : approche documentée sans source → refus du prototype affiché", (await h01.locator(".h7-panel .h7-error").first().textContent().catch(() => "")) === "Pour une approche documentée, choisissez son côté et indiquez sa source.");
await h01.locator('.h7-proposal:nth-child(3) button:has-text("Voir le schéma")').click();
await page.waitForTimeout(300);
check("variante étape 01 : « Voir le schéma » affiche la variante C", (await h01.locator(".h7-site-hero h3").textContent()) === "Arrivées et desserte dissociées");
// MapTiler à l'étape 01 : sans clé, puis clé de session saisie, fond satellite avec le contour source, altimétrie du centre et des sommets conservée comme donnée déclarée.
await page.evaluate(() => sessionStorage.removeItem("fadi.maptiler.session-key"));
const mapStatus = () => page.evaluate(() => document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("#h7-map-status")?.textContent || "");
await h01.locator('.h7-maptiler button:has-text("Afficher le fond MapTiler")').click();
await page.waitForFunction(() => /Clé MapTiler absente/.test(document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("#h7-map-status")?.textContent || ""), null, { timeout: 5000 });
check("variante étape 01 : sans clé, « Afficher le fond MapTiler » → « Clé MapTiler absente … aucune image de contexte n’est inventée »", true);
await h01.locator('.h7-maptiler button:has-text("Connexion MapTiler")').click();
await h01.locator("#h7-map-key").fill("cle-de-test-scenario");
await h01.locator('.h7-dialog-inline button:has-text("Utiliser cette clé")').click();
await page.waitForFunction(() => /Clé disponible/.test(document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("#h7-map-status")?.textContent || ""), null, { timeout: 5000 });
await h01.locator('.h7-maptiler button:has-text("Afficher le fond MapTiler")').click();
await h01.locator("#h7-map-host .h7-map-tiles img").first().waitFor({ timeout: 10000 });
check("variante étape 01 : « Afficher le fond MapTiler » → mosaïque de tuiles demandée au service (clé de l'utilisateur), contour source B.265… et variante de site C (4 zones, hypothèse) en superposition, crédit MapTiler", (await h01.locator("#h7-map-host .h7-map-tiles img").count()) > 0 && (await h01.locator("#h7-map-host polygon").count()) >= 5 && /B\.26/.test(await h01.locator("#h7-map-host svg").textContent()) && /Hypothèse C · /.test(await h01.locator("#h7-map-host svg").textContent()) && /© MapTiler.*Superposition : variante C hypothétique/.test(await h01.locator(".h7-map-credit").textContent()) && maptilerLog.includes("/maps/satellite/256/tiles.json"), (await h01.locator(".h7-map-credit").textContent()).slice(0, 160));
await h01.locator(".h7-maptiler").screenshot({ path: `${OUT}/01-desktop-maptiler.png` });
await h01.locator('.h7-maptiler button:has-text("Collecter centre + sommets")').click();
await page.waitForFunction(() => /points reçus · amplitude/.test(document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("#h7-map-status")?.textContent || ""), null, { timeout: 10000 });
const siteAfterCollect = (await (await page.request.get(`${BASE}/projects/${variantPid}/steps/1`)).json()).site;
check("variante étape 01 : « Collecter centre + sommets » → 5 positions (centre + 4 bornes) conservées comme altimétrie de service (amplitude 4 m, non relevé topographique), « Pourquoi ici » cite l'amplitude", /^5 points reçus · amplitude 4 m/.test(await mapStatus()) && siteAfterCollect.observations.elevation.points.length === 5 && siteAfterCollect.observations.elevation.status === "Modèle de terrain · non relevé topographique" && /Altimétrie de service : amplitude 4 m/.test(await h01.locator(".h7-proposal").nth(0).locator("dd").nth(0).textContent()), await mapStatus());

// 6e. Péremption (« À réexaminer ») et rapports : les données du site de la variante viennent de changer → son étape 02, arbitrée à l'import, est à réexaminer
await page.goto(`${variantUrl}?module=parcours&etape=2`);
await page.waitForSelector(".h7-panel");
await attendu(page.waitForFunction((h) => /À réexaminer/.test(document.querySelector(h)?.textContent || ""), HARMONIE, { timeout: 10000 }), "avant « variante étape 02 : « 1 choix retenu · … · À réexaminer » après modification des données … »");
check("variante étape 02 : « 1 choix retenu · … · À réexaminer » après modification des données du site", /1 choix retenu · .* · À réexaminer$/.test(await page.locator(`${HARMONIE} .section-pliable-resume`).textContent()));
check("variante étape 02 : encart « Données pertinentes modifiées. »", /Données pertinentes modifiées\. Les choix sont conservés, mais doivent être réexaminés\./.test(await page.locator(".h7-stale").textContent()));
const staleCard = page.locator(".h7-proposal.stale").first();
check("variante étape 02 : chip « À réexaminer · choix conservé » sur le choix de l'exemple", (await staleCard.locator(".h7-chip").first().textContent()) === "À réexaminer · choix conservé");
await staleCard.locator('button:has-text("Adapter / motiver")').click();
await staleCard.locator('input').nth(0).fill("Chef de projet");
await staleCard.locator("textarea").nth(1).fill("Compte rendu de revue n° 4");
await staleCard.locator('button:has-text("Consigner une vérification")').click();
await staleCard.locator(".h7-error").waitFor({ timeout: 10000 });
check("variante étape 02 : vérification refusée tant que les propositions ne sont pas actualisées (message du prototype)", (await staleCard.locator(".h7-error").textContent()) === "Actualisez d’abord les propositions sur les données courantes.");
await page.screenshot({ path: `${OUT}/02-desktop-reexaminer.png`, fullPage: true });
await page.locator('.h7-head button:has-text("Actualiser les propositions")').click();
await page.waitForFunction(() => !document.querySelector(".h7-stale"), null, { timeout: 10000 });
check("variante étape 02 : « Actualiser les propositions » → encart retiré, toast du prototype, choix toujours à réexaminer", (await page.locator(".h7-toast").textContent().catch(() => "")) === "Propositions actualisées ; les choix antérieurs sont conservés pour réexamen." && (await page.locator(".h7-proposal.stale").count()) === 1);
await page.locator(".h7-proposal.stale").first().locator('button:has-text("Confirmer ce choix")').click();
await page.waitForFunction(() => document.querySelectorAll(".h7-proposal.stale").length === 0, null, { timeout: 10000 });
check("variante étape 02 : « Confirmer ce choix » → « Retenue », plus rien à réexaminer", (await page.locator(HARMONIE).textContent()).includes("1 choix retenu") && !(await page.locator(HARMONIE).textContent()).includes("À réexaminer"));
const [stageReport] = await Promise.all([page.waitForEvent("download"), page.locator('.h7-head a:has-text("Rapport de cette étape")').click()]);
const stageReportHtml = await (await import("node:fs/promises")).readFile(await stageReport.path(), "utf8");
check("variante étape 02 : « Rapport de cette étape » → Harmonie_Etape_02_V7.html, cartes et choix à transmettre", stageReport.suggestedFilename() === "Harmonie_Etape_02_V7.html" && stageReportHtml.includes("PARCOURS V7 · DIMENSION HARMONIE PAR ÉTAPE") && stageReportHtml.includes("<h3>Choix à transmettre</h3>") && /<title>Harmonie · ma variante de l’exemple résolu · 02 · /.test(stageReportHtml));
await page.locator('.h7-tabs button:has-text("Choix & transmission")').click();
check("étape 02 : onglet « Choix & transmission » — intentions reçues de l'étape 01, destinations", (await page.locator(".h7-transfer .h7-received").count()) === 1 && (await page.locator(".h7-transfer button.h7-goto").count()) >= 1);
await page.locator(".h7-transfer .h7-received button:has-text('Voir l’origine')").first().click();
await page.waitForURL(/etape=1/);
check("étape 02 : « Voir l’origine » ouvre l'étape 01", /etape=1/.test(page.url()));
await page.goto(`${exampleUrl}?module=parcours`);
await page.waitForSelector("#parcours-project-tools");
await page.locator("#parcours-project-tools > summary").click();
const [synthesis] = await Promise.all([page.waitForEvent("download"), page.locator('#parcours-project-tools a:has-text("Exporter la synthèse des choix Harmonie")').click()]);
check("outils du projet : « Exporter la synthèse des choix Harmonie » → Harmonie_Choix_Parcours_V7.html", synthesis.suggestedFilename() === "Harmonie_Choix_Parcours_V7.html");

// 6f. Archive de projet : « Sauvegarder projet JSON » puis « Importer projet JSON » → nouveau dossier « · import »
const [archiveDl] = await Promise.all([page.waitForEvent("download"), page.locator('#parcours-project-tools a:has-text("Sauvegarder projet JSON")').click()]);
const archivePath = await archiveDl.path();
const archiveJson = JSON.parse(await (await import("node:fs/promises")).readFile(archivePath, "utf8"));
check("outils du projet : « Sauvegarder projet JSON » → Parcours_V7_Escalier_B_et_mezzanine.json (archive v2 : 21 étapes, modèle typé de l'Atelier, cas de programme)", archiveDl.suggestedFilename() === "Parcours_V7_Escalier_B_et_mezzanine.json" && archiveJson.kind === "fadi-project-archive" && archiveJson.version === 2 && archiveJson.steps.length === 21 && Object.keys(archiveJson.modele?.etat?.objets ?? {}).length > 1000 && archiveJson.programmeCases.length === 1, `version ${archiveJson.version} · ${Object.keys(archiveJson.modele?.etat?.objets ?? {}).length} objets`);
await page.locator('#parcours-project-tools input[type="file"]').setInputFiles({ name: "Parcours_V7_Escalier_B_et_mezzanine.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(archiveJson)) });
await page.waitForURL((u) => /\/projets\/proj_/.test(u.toString()) && !u.toString().includes(examplePid), { timeout: 20000 });
await page.waitForSelector(".overview-step");
check("outils du projet : « Importer projet JSON » → nouveau dossier ouvert, toast du prototype", !page.url().includes(examplePid) && /Import créé dans un nouveau dossier/.test(await page.locator(".h7-toast").textContent().catch(() => "")));
check("import : « Escalier B et mezzanine · import », 21 cartes", /Escalier B et mezzanine · import/.test(await page.locator(".fadi-topbar-title h1").textContent()) && (await page.locator(".overview-step").count()) === 21);
await page.goto(`${BASE}/projets`);
await page.waitForSelector(".project-list");
check("page Projets : « Importer projet JSON » et « Bibliothèque des bâtiments » dans l'en-tête", (await page.locator('.projects-heading button:has-text("Importer projet JSON")').count()) === 1 && (await page.locator('.projects-heading a:has-text("Bibliothèque des bâtiments")').count()) === 1);

// 6g. Référence protégée de l'exemple (étape 07) : fiches d'espaces, CSV, « Essayer une autre répartition en copie » ;
//     dans la copie : « Comparer au modèle dessiné » (liaisons par identifiant), « Hypothèses et validation » (règle du
//     prototype), transfert surfacique à total constant depuis le panneau Harmonie de l'étape 07.
await page.goto(`${exampleUrl}?module=parcours&etape=7`);
await page.waitForSelector(".programme-case");
check("exemple étape 07 : présentation protégée « Répartition renseignée et liée au modèle », pli « 74 fiches d’espaces — capacités, dimensions et ambiances choisies »", (await page.locator(".programme-rooms-fold > summary").textContent()) === "74 fiches d’espaces — capacités, dimensions et ambiances choisies");
await page.locator(".programme-case").screenshot({ path: `${OUT}/07-desktop.png` });
await page.locator(".programme-rooms-fold > summary").click();
await page.waitForSelector(".programme-rooms-fold .v62-table tbody tr", { timeout: 20000 });
const roomsBox = await page.locator(".programme-rooms-fold").evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }; });
await page.screenshot({ path: `${OUT}/07-desktop-fiches.png`, fullPage: true, clip: { x: roomsBox.x, y: roomsBox.y, width: roomsBox.width, height: Math.min(900, roomsBox.height) } });
const roomsRow = (await page.locator(".programme-rooms-fold .v62-table tbody tr").first().textContent()).replace(/[  ]/g, " ");
check("exemple étape 07 : 74 fiches (niveau / zone, gabarit calculé, capacité cible, réponse et ambiance retenues)", (await page.locator(".programme-rooms-fold .v62-table tbody tr").count()) === 74 && /Sous-sol technique · S01 · Archives sèches.*230,61 m².*9,26 × 27,35 m : enveloppe, non dimension libre.*2 personnes.*Ambiance choisie/s.test(roomsRow), roomsRow.slice(0, 160));
const [csvDl] = await Promise.all([page.waitForEvent("download"), page.locator('a:has-text("Exporter les fiches CSV")').click()]);
const csvText = await (await import("node:fs/promises")).readFile(await csvDl.path(), "utf8");
check("exemple étape 07 : « Exporter les fiches CSV » → P118_Programme_Resolu_V8_19.csv (BOM, « ; », 74 lignes)", csvDl.suggestedFilename() === "P118_Programme_Resolu_V8_19.csv" && csvText.startsWith('﻿"ID";"Niveau";"Espace";"Surface m2";"Capacité cible";"Source capacité";"Statut"') && csvText.split("\r\n").length === 75);
await page.evaluate(() => { document.querySelector(".h7-panel").open = true; });
check("exemple étape 07 : la référence n'a pas de pli de transfert (panneau du prototype)", (await page.locator(".h7-transfer-fold").count()) === 0);
// La copie reflète l'état courant de la référence (étapes remises « en cours » par les arbitrages précédents du scénario).
const referenceDone = await page.evaluate(async (pid) => (await (await fetch(`/projects/${pid}/steps`, { credentials: "include" })).json()).filter((s) => s.status === "termine").length, examplePid);
await page.locator('button:has-text("Essayer une autre répartition en copie")').click();
await page.waitForURL((u) => /\/projets\/proj_/.test(u.toString()) && !u.toString().includes(examplePid), { timeout: 30000 });
await page.waitForSelector(".overview-step");
const copyUrl = page.url().split("?")[0];
const copyToast = await page.locator(".h7-toast").textContent().catch(() => "");
const copyTitle = await page.locator(".fadi-topbar-title h1").textContent();
const copySummary = await page.locator(".parcours-steps-summary").textContent();
check("« Essayer une autre répartition en copie » → nouveau dossier « P.118 — ma variante de l’exemple résolu », mêmes étapes terminées que la référence, toast", copyTitle === "P.118 — ma variante de l’exemple résolu" && copySummary.includes(`${referenceDone} / 21`) && /Copie modifiable créée/.test(copyToast), `${copyTitle} | ${copySummary} (référence ${referenceDone}) | ${copyToast}`);
await page.goto(`${copyUrl}?module=parcours&etape=7`);
await page.waitForSelector(".programme-case-editor");
check("copie étape 07 : répartition du dossier maître modifiable (« RÉVISION 6 »), 4 actions du prototype", /RÉVISION 6/.test(await page.locator(".programme-case-editor .bl-kicker").textContent()) && (await page.locator('.programme-case-editor a:has-text("Comparer au modèle dessiné")').count()) === 1 && (await page.locator('.programme-case-editor a:has-text("Hypothèses et validation")').count()) === 1);
await page.locator('.programme-case-editor a:has-text("Comparer au modèle dessiné")').click();
await page.waitForSelector("#bl-model-links");
check("« Comparer au modèle dessiné » → module Programmation, vue « Programme ↔ modèle dessiné », 74 lignes liées à 74 zones", /module=programmation&vue=modele/.test(page.url()) && (await page.locator('.module-nav button[aria-current="page"]').textContent()) === "Programmation" && (await page.locator("#bl-model-links tbody tr").count()) === 74 && /74 zones du modèle/.test(await page.locator("#bl-model-links .bl-small").textContent()));
const linkRow = page.locator("#bl-model-links tbody tr").first();
const linkSpace = await linkRow.getAttribute("data-space");
check("liaison : S01 · 230,614 m² programmés ↔ Sous-sol technique · S01 (230,614 m² calculés, écart 0 m²)", /S01 · Archives sèches230,614 m² programmésSous-sol technique · S01 · Archives sèches ×230,614 m² calculés0 m²/.test((await linkRow.textContent()).replace(/[  ]/g, " ")));
await page.screenshot({ path: `${OUT}/07-desktop-modele.png`, fullPage: false });
await linkRow.locator("button.bl-unlink").first().click();
await page.waitForFunction((id) => document.querySelector(`#bl-model-links tr[data-space="${id}"] button.bl-unlink`) === null, linkSpace, { timeout: 10000 });
const unlinkedRow = page.locator(`#bl-model-links tr[data-space="${linkSpace}"]`);
check("délier → « Non lié », « Non calculable », la zone redevient disponible dans « Choisir une zone… »", /Non lié—Non calculable/.test(await unlinkedRow.textContent()) && (await unlinkedRow.locator("select option").count()) === 2);
const freeRoom = await unlinkedRow.locator("select option").nth(1).getAttribute("value");
await unlinkedRow.locator("select").selectOption(freeRoom);
await page.waitForFunction((id) => document.querySelector(`#bl-model-links tr[data-space="${id}"] button.bl-unlink`) !== null, linkSpace, { timeout: 10000 });
check("relier par identifiant → zone liée, surface calculée, écart recalculé", /230,614 m² calculés0 m²/.test((await unlinkedRow.textContent()).replace(/[  ]/g, " ")));
await page.locator('#bl-model-links a:has-text("← Répartition")').click();
await page.waitForSelector(".programme-case-editor");
await attendu(page.waitForFunction(() => /RÉVISION 8/.test(document.querySelector(".programme-case-editor .bl-kicker")?.textContent || ""), null, { timeout: 10000 }), "avant « « ← Répartition » → étape 07, révision 8 (délier + relier) »");
check("« ← Répartition » → étape 07, révision 8 (délier + relier)", /etape=7/.test(page.url()) && /RÉVISION 8/.test(await page.locator(".programme-case-editor .bl-kicker").textContent()), await page.locator(".programme-case-editor .bl-kicker").textContent());
await page.locator('.programme-case-editor a:has-text("Hypothèses et validation")').click();
await page.waitForSelector("#bl-hypotheses");
const hypStatus = page.locator('#bl-hypotheses select[aria-label="Statut H-USAGE"]');
check("« Hypothèses et validation » → « Registre des hypothèses », 2 hypothèses du cas, statut d'origine « hypothesis » et 6 statuts", /vue=hypotheses/.test(page.url()) && (await page.locator("#bl-hypotheses tbody tr").count()) === 2 && (await hypStatus.inputValue()) === "hypothesis" && (await hypStatus.locator("option").count()) === 7);
const hypProof = page.locator('#bl-hypotheses textarea[aria-label="Preuve ou motif H-USAGE"]');
await hypProof.fill("");
await hypProof.blur();
await page.waitForTimeout(500);
await hypStatus.selectOption("Confirmée par preuve");
await page.waitForSelector("#bl-hypotheses .bl-note.danger", { timeout: 10000 });
check("hypothèse sans preuve → confirmation refusée (message du prototype), statut rétabli", (await page.locator("#bl-hypotheses .bl-note.danger").textContent()) === "Renseignez d’abord responsable et preuve / motif." && (await hypStatus.inputValue()) === "hypothesis");
await hypProof.fill("Note de renseignements du 12/03");
await hypProof.blur();
await page.waitForTimeout(500);
await hypStatus.selectOption("Confirmée par preuve");
await page.waitForFunction(() => !document.querySelector("#bl-hypotheses .bl-note.danger") && document.querySelector('#bl-hypotheses select[aria-label="Statut H-USAGE"]')?.value === "Confirmée par preuve" && !document.querySelector('#bl-hypotheses select[aria-label="Statut H-USAGE"]')?.disabled, null, { timeout: 10000 });
await page.screenshot({ path: `${OUT}/07-desktop-hypotheses.png`, fullPage: false });
await page.reload();
await page.waitForSelector("#bl-hypotheses");
await attendu(page.waitForFunction(() => document.querySelector('#bl-hypotheses select[aria-label="Statut H-USAGE"]')?.value === "Confirmée par preuve", null, { timeout: 10000 }), "avant « preuve renseignée → « Confirmée par preuve », conservée après rechargement »");
check("preuve renseignée → « Confirmée par preuve », conservée après rechargement", (await page.locator('#bl-hypotheses select[aria-label="Statut H-USAGE"]').inputValue()) === "Confirmée par preuve" && (await page.locator('#bl-hypotheses textarea[aria-label="Preuve ou motif H-USAGE"]').inputValue()) === "Note de renseignements du 12/03");
await page.locator('#bl-hypotheses a:has-text("Harmony")').click();
await page.waitForSelector(".h7-transfer-fold");
check("« Harmony » → étape 07, panneau Harmonie ouvert, pli « Proposer un transfert surfacique à total constant »", /etape=7&harmonie=1/.test(page.url()) && (await page.locator(".h7-panel").getAttribute("data-ouverte")) === "oui");
await page.locator(".h7-transfer-fold > summary").click();
check("transfert : 74 fiches donneuses « nom · m² », bénéficiaire « Choisir »", (await page.locator("#h7-from option").count()) === 74 && (await page.locator("#h7-from option").first().textContent()).replace(/[  ]/g, " ") === "S01 · Archives sèches · 230,61 m²" && (await page.locator("#h7-to option").first().textContent()) === "Choisir");
await page.locator("#h7-to").selectOption(await page.locator("#h7-to option").nth(2).getAttribute("value"));
await page.fill("#h7-transfer-area", "5");
await page.fill("#h7-transfer-reason", "court");
await page.locator('.h7-transfer-fold button:has-text("Comparer avant / après")').click();
await page.waitForSelector(".h7-transfer-fold .h7-error");
check("transfert : justification trop courte → refus du prototype", (await page.locator(".h7-transfer-fold .h7-error").textContent()) === "Justifiez le transfert et ses conséquences.");
await page.fill("#h7-transfer-reason", "Besoin de place pour la formation ; capacité inchangée.");
await page.locator('.h7-transfer-fold button:has-text("Comparer avant / après")').click();
await page.waitForSelector("#h7-transfer-preview table");
const previewText = (await page.locator("#h7-transfer-preview").textContent()).replace(/[  ]/g, " ");
check("transfert : « Comparer avant / après » → Donneur 230,61 → 225,61 m², Bénéficiaire +5 m², total programme 2 932,26 m² inchangé", /Donneur230,61 m²225,61 m²/.test(previewText) && /Total programme2 932,26 m²2 932,26 m²/.test(previewText) && /L’application modifie deux cibles programmatiques, pas le dessin\./.test(previewText));
await page.locator(".h7-transfer-fold").screenshot({ path: `${OUT}/07-desktop-transfert.png` });
await page.locator('button:has-text("Appliquer ce transfert au programme")').click();
await page.waitForFunction(() => /Transfert appliqué/.test(document.querySelector(".h7-toast")?.textContent || ""), null, { timeout: 10000 });
await page.waitForFunction(() => /RÉVISION 10/.test(document.querySelector(".programme-case-editor .bl-kicker")?.textContent || ""), null, { timeout: 10000 });
check("transfert : « Appliquer » → toast du prototype, révision 10 (deux cibles modifiées), décision à réexaminer, comparaison effacée", (await page.locator(".h7-toast").textContent()) === "Transfert appliqué au programme à total constant. Géométrie conservée." && (await page.locator('.programme-case-editor h2:has-text("Décision à réexaminer")').count()) === 1 && (await page.locator("#h7-transfer-preview table").count()) === 0);
await page.goto(`${exampleUrl}?module=parcours&etape=7`);
await page.waitForSelector(".programme-case");
check("la référence est intacte après la copie (révision 6, présentation protégée)", /révision 6/.test(await page.locator(".programme-case .step-card-meta").textContent()) && (await page.locator(".programme-case-editor").count()) === 0);

// 6h. Analyses métier : contrôles traçables (domaine, source, version, résultat), quantités dérivées, dossier déclaré, variantes de programme
await page.goto(`${exampleUrl}?module=analyses`);
await page.waitForSelector(".analyses-checks tbody tr", { timeout: 30000 });
const analysesSub = await page.locator(".analyses-module .biz-sub").first().textContent();
check("analyses : en-tête tagué de la révision du modèle, des empreintes et du profil", /^Révision du modèle \d+ · empreinte [0-9a-f]{8} · entrées [0-9a-f]{8} · calculé le .* · profil Mixte \/ multi-usages$/.test(analysesSub), analysesSub);
check("analyses : 26 contrôles traçables (10 règles de conception, 14 transmissions, chiffrage, structure), chacun avec sa source et sa version", (await page.locator(".analyses-checks tbody tr").count()) === 26 && (await page.locator(".analyses-checks tbody tr td:nth-child(5)").allTextContents()).every((t) => /· v\d/.test(t)));
const checkStatus = async (id) => page.locator(`.analyses-checks tr[data-check="${id}"]`).getAttribute("data-status");
check("analyses : HEIGHT « à vérifier » (réserve du dossier), IMPLANTATION « conforme », structure « non évalué » (non calculée), chiffrage « conforme »", (await checkStatus("design:HEIGHT")) === "a-verifier" && (await checkStatus("design:IMPLANTATION")) === "conforme" && (await checkStatus("structure:dimensionnement")) === "non-evalue" && (await checkStatus("finance:complet")) === "conforme");
check("analyses : quantités dérivées — 6 niveaux, 74 zones, parcelle 1 345,55 m² (1 346 m² déclarés), 671,91 m² d'emprise dans le contour (DALLES-P118)", (await page.locator(".analyses-levels tbody tr").count()) === 6 && /1 345,55 m²1 346 m² déclarés/.test((await page.locator(".biz-kpis").first().textContent()).replace(/[\u202f\u00a0]/g, " ")) && /671,91 m²dans le contour/.test((await page.locator(".biz-kpis").first().textContent()).replace(/[\u202f\u00a0]/g, " ")) && /74 zone\(s\)/.test(await page.locator(".biz-kpis").first().textContent()));
check("analyses : structure déclarée (3 exigences, 1 hypothèse, 2 représentations, 1 état), 12 circulations mesurées, variante courante révision 6", (await page.locator('.analyses-structure tr[data-kind="exigence"]').count()) === 3 && (await page.locator('.analyses-structure tr[data-kind="hypothese"]').count()) === 1 && (await page.locator(".analyses-circulation tbody tr").count()) === 12 && /^6EXEMPLE COMPLET/.test(await page.locator(".analyses-scenarios tbody tr").first().textContent()));
await page.locator(".analyses-module .biz-card").first().screenshot({ path: `${OUT}/analyses-desktop.png` });

// 6i. Documents : catalogue des documents productibles, productions enregistrées et actualité (à jour / périmé)
// L'accueil a déjà mis ce catalogue en cache avant les productions : sa présence dans le DOM ne confirme pas sa relecture.
const referenceCatalogueRead = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/projects/${examplePid}/documents`, { timeout: 30000 });
await page.goto(`${exampleUrl}?module=documents`);
const referenceCatalogueResponse = await referenceCatalogueRead;
const referenceCatalogue = await referenceCatalogueResponse.json();
await page.waitForSelector(".documents-table tbody tr", { timeout: 30000 });
const referenceCatalogueRows = (referenceCatalogue.documents ?? []).map((d) => ({ kind: d.kind, freshness: d.freshness ?? "aucune", hash: d.produced?.inputHash ?? d.current.inputHash }));
const referenceCatalogueRendered = await page.waitForFunction((expected) => {
  const rows = Array.from(document.querySelectorAll(".documents-table tbody tr"));
  return expected.length > 0 && rows.length === expected.length && expected.every((d) => {
    const row = rows.find((r) => r.getAttribute("data-document") === d.kind);
    return row?.getAttribute("data-freshness") === d.freshness && row.textContent.includes(d.hash);
  });
}, referenceCatalogueRows, { timeout: 15000 }).then(() => true).catch((error) => { console.log(`diagnostic catalogue référence : rendu non aligné sur la réponse ${referenceCatalogueResponse.status()} · ${String(error.message).split("\n")[0]}`); return false; });
const docFreshness = async (kind) => page.locator(`tr[data-document="${kind}"]`).getAttribute("data-freshness");
const referenceDocumentState = {
  rows: await page.locator(".documents-table tbody tr").count(),
  atelierTables: await page.locator('tr[data-document^="atelier-tableau-"]').count(),
  ifc: await page.locator('tr[data-document="atelier-ifc"]').count(),
  summary: await page.locator(".documents-module .biz-sub").first().textContent(),
  dossier: await page.locator('tr[data-document="dossier-exemple"]').count(),
  fiches: await page.locator('tr[data-document="fiches-espaces-csv"]').count(),
  archive: await docFreshness("archive-projet"), dossierFreshness: await docFreshness("dossier-exemple"), synthese: await docFreshness("harmonie-synthese"),
};
const referenceProductionEvidence = (referenceCatalogue.documents ?? []).filter((d) => ["archive-projet", "dossier-exemple", "harmonie-synthese"].includes(d.kind)).map((d) => ({ kind: d.kind, freshness: d.freshness, current: d.current, produced: d.produced }));
check("documents (référence) : 55 documents productibles (synthèse, 21 rapports d'étape, bilan, 6 plans, tableau des surfaces, programme, fiches, dossier complet de l'exemple, archive ; et les 19 tableaux et quantités de l'Atelier, le schéma P&ID, la maquette IFC) ; synthèse, archive et dossier complet produits par le scénario, à jour", referenceCatalogueResponse.ok() && referenceCatalogueRendered && referenceDocumentState.rows === 55 && referenceDocumentState.atelierTables === 18 && referenceDocumentState.ifc === 1 && /55 documents productibles/.test(referenceDocumentState.summary) && referenceDocumentState.dossier === 1 && referenceDocumentState.fiches === 1 && referenceDocumentState.archive === "a-jour" && referenceDocumentState.dossierFreshness === "a-jour" && referenceDocumentState.synthese === "a-jour", JSON.stringify({ ui: referenceDocumentState, server: { status: referenceCatalogueResponse.status(), rendered: referenceCatalogueRendered, readAt: referenceCatalogue.computedAt, rows: referenceCatalogueRows.length, productions: referenceProductionEvidence } }));
// Les productions du scénario (rapport de l'étape 02, synthèse, archive, bilan puis références directionnelles) ont eu lieu sur la variante : son catalogue (47 documents, sans les fiches de la référence) les reconnaît.
await page.goto(`${variantUrl}?module=documents`);
await page.waitForSelector(".documents-table tbody tr", { timeout: 30000 });
check("documents (variante) : 54 documents productibles — pas de fiches de l'exemple résolu hors référence, dossier complet présent", (await page.locator(".documents-table tbody tr").count()) === 54 && (await page.locator('tr[data-document="fiches-espaces-csv"]').count()) === 0 && (await page.locator('tr[data-document="dossier-exemple"]').count()) === 1);
const variantFreshness = { etape02: await docFreshness("harmonie-etape-02"), synthese: await docFreshness("harmonie-synthese"), archive: await docFreshness("archive-projet"), bilan: await docFreshness("bilan-batiment"), surfaces: await docFreshness("tableau-surfaces") };
check("documents (variante) : productions antérieures reconnues — rapport de l'étape 02 à jour ; bilan périmé (références directionnelles enregistrées après sa production) ; synthèse, archive et tableau jamais produits ici", variantFreshness.etape02 === "a-jour" && variantFreshness.synthese === "aucune" && variantFreshness.archive === "aucune" && variantFreshness.bilan === "perime" && variantFreshness.surfaces === "aucune", JSON.stringify(variantFreshness));
const [surfacesDl] = await Promise.all([page.waitForEvent("download"), page.locator('tr[data-document="tableau-surfaces"] a:has-text("Produire")').click()]);
const surfacesCsv = await (await import("node:fs/promises")).readFile(await surfacesDl.path(), "utf8");
await page.waitForFunction(() => document.querySelector('tr[data-document="tableau-surfaces"]')?.getAttribute("data-freshness") === "a-jour", null, { timeout: 10000 });
check("documents : « Produire » le tableau des surfaces → Tableau_surfaces_V7.csv (74 zones + 6 totaux de niveau), production enregistrée « À jour · révision N »", surfacesDl.suggestedFilename() === "Tableau_surfaces_V7.csv" && surfacesCsv.split("\r\n").length === 82 && /^À jour · révision \d+$/.test(await page.locator('tr[data-document="tableau-surfaces"] .h7-chip').textContent()));
await page.locator(".documents-module .biz-card").nth(2).screenshot({ path: `${OUT}/documents-desktop.png` });

// 6j. Collaboration : commentaire depuis une étape, accès et synchronisation annoncés tels quels, journal des révisions, suppression par l'auteur
await page.goto(`${exampleUrl}?module=parcours&etape=8`);
await page.waitForSelector(".step-comments");
await page.waitForFunction(() => document.querySelector('[data-section-pliable-resume="commentaires"]')?.textContent, null, { timeout: 10000 });
check("étape 08 : pli « Commentaires », « Aucun commentaire »", (await page.locator('[data-section-pliable-resume="commentaires"]').textContent()) === "Aucun commentaire" && /Aucun commentaire sur cette étape/.test(await page.locator(".step-comments").textContent()));
const texteCommentaire = "Vérifier la hauteur sous plafond avec le BET.";
await page.locator(".step-comments textarea").fill(texteCommentaire);
// Vérifier séparément l'écriture serveur et le rafraîchissement visible :
// un clic seul ne prouve pas que le commentaire est enregistré.
const publication = page.waitForResponse(
  (r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/projects/${examplePid}/collaboration/comments`,
  { timeout: 15000 },
);
await page.locator('.step-comments button:has-text("Publier le commentaire")').click();
const reponsePublication = await publication;
const commentaireCree = await reponsePublication.json().catch(() => null);
check("étape 08 : commentaire accepté et enregistré par le serveur", reponsePublication.ok() && commentaireCree?.id && commentaireCree.stepNumber === 8 && commentaireCree.body === texteCommentaire, `${reponsePublication.status()} · ${JSON.stringify(commentaireCree).slice(0, 240)}`);
const commentaireVisible = await page.waitForFunction(
  () => document.querySelector('[data-section-pliable-resume="commentaires"]')?.textContent === "1 commentaire",
  null, { timeout: 10000 },
).then(() => true, () => false);
if (!commentaireVisible) {
  const enBase = await page.request.get(`${BASE}/projects/${examplePid}/collaboration/comments?step=8`);
  const erreurUi = await page.locator(".step-comments .h7-error").textContent().catch(() => "");
  throw new Error(`Étape 08 : commentaire accepté mais non affiché : API ${enBase.status()} · ${(await enBase.text()).slice(0, 300)} · interface ${erreurUi}`);
}
check("étape 08 : « Publier le commentaire » → « 1 commentaire », auteur et date", (await page.locator(".step-comments .comment-meta").first().textContent()).includes(email) && (await page.locator(".step-comments .comment > p").first().textContent()) === texteCommentaire);
// Réponse en fil : rattachée au commentaire d'origine, comptée, affichée en retrait.
await page.locator('.step-comments button:has-text("Répondre")').first().click();
await page.locator(".step-comments .comment-reply-form textarea").fill("Vu avec le BET : 3,20 m confirmés.");
await page.locator('.step-comments button:has-text("Publier la réponse")').click();
await page.waitForFunction(() => document.querySelectorAll(".step-comments .comment-reply").length === 1, null, { timeout: 10000 });
check("étape 08 : « Répondre » → réponse en fil sous le commentaire d'origine, « 2 commentaires »", (await page.locator('[data-section-pliable-resume="commentaires"]').textContent()) === "2 commentaires" && (await page.locator(".step-comments .comment-reply p").textContent()) === "Vu avec le BET : 3,20 m confirmés." && (await page.locator(".step-comments .comment-reply").getAttribute("data-parent")) === (await page.locator(".step-comments li.comment").first().getAttribute("data-comment")));
await page.goto(`${exampleUrl}?module=collaboration`);
await page.waitForSelector(".journal-table tbody tr", { timeout: 30000 });
const collabKpis = (await page.locator(".collaboration-module .biz-kpis").textContent()).replace(/\s+/g, " ");
check("collaboration : propriétaire = vous, « Votre rôle · propriétaire », partage « 0 membre », hors-ligne « Atelier, saisies, lecture », révision du modèle et dernière écriture", collabKpis.includes(email) && collabKpis.includes("c'est vous") && /Votre rôlepropriétaire/.test(collabKpis) && /Partage0 membre(?!s)/.test(collabKpis) && /Hors-ligneAtelier, saisies, lecture/.test(collabKpis) && /Révision \d+dernière écriture/.test(collabKpis), collabKpis);
check("collaboration : le commentaire de l'étape 08 et sa réponse apparaissent, avec le lien « étape 08 »", (await page.locator("li.comment").count()) === 2 && (await page.locator(".comment-reply").count()) === 1 && (await page.locator('.comment a:has-text("étape 08")').count()) === 1);
const journalKinds = new Set(await page.locator(".journal-table tbody tr").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-kind"))));
check("collaboration : journal des révisions relu des données (projet, Harmonie, programme, modèle, parcelle, revue, documents, commentaire), du plus récent au plus ancien", ["projet", "harmonie", "programme", "modele", "parcelle", "revue", "document", "commentaire"].every((k) => journalKinds.has(k)) && (await page.locator(".journal-table tbody tr").first().getAttribute("data-kind")) === "commentaire");
await page.locator('.collaboration-module .h7-tabs button:has-text("Document")').click();
check("collaboration : filtre « Document » → les productions enregistrées sur la référence (archive, dossier complet de l'exemple, KMZ…)", (await page.locator(".journal-table tbody tr").count()) >= 2 && (await page.locator(".journal-table tbody tr").evaluateAll((rows) => rows.every((r) => r.getAttribute("data-kind") === "document"))));
await page.locator(".collaboration-module .biz-card").first().screenshot({ path: `${OUT}/collaboration-desktop.png` });
await page.locator(".comment-delete").first().click();
await page.waitForFunction(() => document.querySelectorAll(".comment").length === 0, null, { timeout: 10000 });
check("collaboration : « Supprimer » (auteur) le commentaire d'origine → sa réponse part avec lui, plus de commentaire", (await page.locator(".comment").count()) === 0);

// 6k. Hors-ligne (sur la copie de travail) : file locale des lots de commandes (IndexedDB), états visibles, rejeu au retour du réseau et après
// rechargement, conflit explicite (jamais de fusion), ouverture depuis le cache local du modèle.
await page.goto(`${atelierUrl}?module=atelier`);
await atelierPret();
await attendu(page.waitForFunction(() => document.querySelector('.sync-indicator[data-pending="0"]')?.textContent?.trim() === "Aucune écriture en attente sur cet appareil", null, { timeout: 15000 }), "avant « hors-ligne : l'en-tête du projet passe « Hors-ligne » »");
await choisirNiveau("RDC");
await allerEnPlan(page);
const drawWall = (fx) => tracerMur(fx, 0.62, "2;0");
const lotsLocaux = () => page.evaluate(() => new Promise((resolve) => { const req = indexedDB.open("fadi-local"); req.onsuccess = () => { const tx = req.result.transaction("lots"); const all = tx.objectStore("lots").getAll(); all.onsuccess = () => resolve(all.result.map((e) => `${e.label} · ${e.etat}`)); }; }));
const wallsBeforeOffline = await rdcWallsOf(atelierPid);
await ctx.setOffline(true);
await attendu(page.waitForFunction(() => /Hors-ligne/.test(document.querySelector(".sync-indicator")?.textContent || ""), null, { timeout: 5000 }), "avant « hors-ligne : l'en-tête du projet passe « Hors-ligne » »");
check("hors-ligne : l'en-tête du projet passe « Hors-ligne »", /^Hors-ligne/.test(await page.locator(".sync-indicator").textContent()));
await drawWall(0.45);
await attendu(page.waitForFunction(() => document.querySelector(".barre-sync")?.dataset.etat === "hors-ligne" && /1 modification enregistrée localement/.test(document.querySelector(".barre-sync").textContent), null, { timeout: 10000 }), "avant « hors-ligne : mur enregistré localement dans l’Atelier et IndexedDB, en-tête « Hors-ligne … »");
const fileHorsLigne = await lotsLocaux();
check("hors-ligne : mur enregistré localement dans l’Atelier et IndexedDB, en-tête « Hors-ligne · 1 modification en attente »", /Hors-ligne · 1 modification enregistrée localement/.test(await page.locator(".barre-sync").textContent()) && fileHorsLigne.some((l) => /^Mur 2,00 m · local$/.test(l)) && (await page.locator('.sync-indicator[data-pending="1"]').textContent()).trim() === "Hors-ligne · 1 modification en attente", JSON.stringify(fileHorsLigne));
await ctx.setOffline(false);
await attendu(page.waitForFunction(() => document.querySelector(".barre-sync")?.dataset.etat === "enregistre", null, { timeout: 20000 }), "avant « retour du réseau : synchronisation automatique → « Enregistré », +1 mur et +1 révision … »");
await waitRevisionAbove(atelierPid, wallsBeforeOffline.revision);
const wallsAfterOnline = await rdcWallsOf(atelierPid);
await attendu(page.waitForFunction(() => document.querySelector('.sync-indicator[data-pending="0"]')?.textContent?.trim() === "Aucune écriture en attente sur cet appareil", null, { timeout: 15000 }), "avant « retour du réseau : synchronisation automatique → « Enregistré », +1 mur et +1 révision … »");
check("retour du réseau : synchronisation automatique → « Enregistré », +1 mur et +1 révision sur le serveur, file vide", wallsAfterOnline.walls === wallsBeforeOffline.walls + 1 && wallsAfterOnline.revision === wallsBeforeOffline.revision + 1 && (await page.locator('.sync-indicator[data-pending="0"]').textContent()).trim() === "Aucune écriture en attente sur cet appareil" && (await lotsLocaux()).length === 0, JSON.stringify({ wallsBeforeOffline, wallsAfterOnline }));
// Conflit du modèle : hors ligne, la hauteur d'un mur est modifiée ; pendant la coupure, un autre appareil supprime ce mur. Au retour, le
// lot ne s'applique plus sur la version du serveur : il reste « conflit » sur l'appareil, listé dans le bandeau, jamais fusionné.
const modeleAvantConflit = await modelOf(atelierPid);
const murConflit = Object.values(modeleAvantConflit.modele.objets).filter((o) => o.classe === "mur" && o.niveauId === "rdc" && o.id.startsWith("mur-")).map((o) => o.id).sort().pop();
await page.locator(`.nav-objets button[data-objet="${murConflit}"]`).click();
await ctx.setOffline(true);
await page.locator('.inspecteur input[id$="-hauteur"]').fill("2,7");
await page.locator('.inspecteur input[id$="-hauteur"]').press("Enter");
await page.waitForTimeout(400);
const autreAppareil = await page.request.post(`${BASE}/projects/${atelierPid}/atelier/commands`, { data: { requestId: `autre-appareil-${Date.now()}`, baseRevision: modeleAvantConflit.revision, contract: "atelier-commands/1", label: "Suppression par un autre appareil", commands: [{ type: "objet.supprimer", params: { id: murConflit, avecHeberges: true } }] } });
check("autre appareil : suppression du même mur pendant la coupure (200)", autreAppareil.status() === 200, String(autreAppareil.status()));
await ctx.setOffline(false);
await page.waitForSelector('.conflict-banner li[data-kind="modele"]', { timeout: 20000 });
const modelConflictText = (await page.locator('.conflict-banner li[data-kind="modele"]').textContent()).replace(/\s+/g, " ");
check("retour du réseau : le lot ne s'applique plus → conflit du modèle listé (« Atelier · Mur : Hauteur … ne s’applique plus »), compté dans l'en-tête et dans l'Atelier", /Atelier · Mur : Hauteur/.test(modelConflictText) && /ne s’applique plus sur la version du serveur/.test(modelConflictText) && /1 conflit à examiner/.test(await page.locator(".sync-indicator").textContent()) && /1 lot\(s\) à traiter/.test(await page.locator(".barre-sync").textContent()), modelConflictText.slice(0, 200));
await page.locator('.conflict-banner li[data-kind="modele"] button:has-text("Garder le serveur")').click();
await attendu(page.waitForFunction(() => !document.querySelector(".conflict-banner") && document.querySelector('.sync-indicator[data-pending="0"]')?.textContent?.trim() === "Aucune écriture en attente sur cet appareil", null, { timeout: 20000 }), "avant « « Garder le serveur » : le lot est abandonné, le mur supprimé par l'autre appareil reste … »");
// La file IndexedDB se vide de façon asynchrone après l'abandon du lot : attendre qu'elle le soit.
for (let k = 0; k < 40 && (await lotsLocaux()).length; k++) await page.waitForTimeout(250);
const apresConflit = await modelOf(atelierPid);
check("« Garder le serveur » : le lot est abandonné, le mur supprimé par l'autre appareil reste supprimé, en-tête sans écriture en attente sur cet appareil, file vide", !apresConflit.modele.objets[murConflit] && !(await page.locator(".conflict-banner").count()) && (await page.locator('.sync-indicator[data-pending="0"]').textContent()).trim() === "Aucune écriture en attente sur cet appareil" && (await lotsLocaux()).length === 0, await page.locator(".sync-indicator").textContent());
const wallsResolved = await rdcWallsOf(atelierPid);
// Serveur injoignable (route bloquée) puis rechargement de la page : la file locale est rejouée à l'ouverture.
await page.route(/\/atelier\/commands/, (route) => route.abort());
await drawWall(0.6);
await attendu(page.waitForFunction(() => ["injoignable", "attente"].includes(document.querySelector(".barre-sync")?.dataset.etat || ""), null, { timeout: 15000 }), "avant « serveur injoignable : le lot reste sur l'appareil (« … enregistrées localement » ou « en … »");
for (let k = 0; k < 40 && (await lotsLocaux()).length !== 1; k++) await page.waitForTimeout(250);
check("serveur injoignable : le lot reste sur l'appareil (« … enregistrées localement » ou « en attente »)", /enregistrées localement|en attente/.test(await page.locator(".barre-sync").textContent()) && (await lotsLocaux()).length === 1, await page.locator(".barre-sync").textContent());
await page.unroute(/\/atelier\/commands/);
await page.reload();
await atelierPret();
await waitRevisionAbove(atelierPid, wallsResolved.revision);
const wallsAfterReload = await rdcWallsOf(atelierPid);
check("rechargement : la file locale est rejouée à l'ouverture → +1 mur et +1 révision sur le serveur", wallsAfterReload.walls === wallsResolved.walls + 1 && wallsAfterReload.revision === wallsResolved.revision + 1, JSON.stringify({ wallsResolved, wallsAfterReload }));
// Rechargement complet hors-ligne : l'enveloppe (service worker) sert l'application, le cache persistant (IndexedDB) relit
// les étapes déjà lues, l'Atelier s'ouvre depuis le cache local du modèle.
await page.goto(`${exampleUrl}?module=parcours&etape=2`);
await page.waitForSelector(".reference-answers");
await page.waitForTimeout(2500); // le cache des requêtes s'écrit avec un délai de regroupement
check("hors-ligne : service worker actif et contrôlant la page", await page.evaluate(async () => !!navigator.serviceWorker.controller && !!(await navigator.serviceWorker.getRegistration())?.active));
await ctx.setOffline(true);
await page.reload();
await page.waitForSelector(".reference-answers", { timeout: 20000 });
check("rechargement hors-ligne : l'étape 02 se relit depuis le cache persistant, bandeau « Lecture hors-ligne : données lues le … »", (await page.locator(".step-detail-title").textContent()) === "Réglementation & constructibilité" && /^Lecture hors-ligne : données lues le/.test(await page.locator(".offline-banner").textContent()) && /^Hors-ligne/.test(await page.locator(".sync-indicator").textContent()));
await page.locator('.module-nav button:has-text("Atelier architectural")').click();
await attendu(page.waitForSelector(".atelier-n .plan2d [data-objet]", { timeout: 30000 }), "avant « rechargement hors-ligne : l'Atelier s'ouvre depuis le cache local du modèle, 6 niveaux, … »");
check("rechargement hors-ligne : l'Atelier s'ouvre depuis le cache local du modèle, 6 niveaux, plan dessiné", (await page.locator(".nav-niveaux li").count()) === 6 && (await page.locator(".atelier-n .plan2d [data-objet]").count()) > 10 && /^Hors-ligne/.test(await page.locator(".barre-sync").textContent()), await page.locator(".barre-sync").textContent().catch(() => "absent"));
await ctx.setOffline(false);
await page.goto(`${exampleUrl}?module=parcours`);
await page.waitForSelector(".overview-step");

// 6l. File hors-ligne des saisies : mutation en pause, persistée et rejouée après rechargement ; refus 409 quand le serveur a avancé (jamais écrasé)
const testPid = projectUrl.split("/").pop();
const patchLog = [];
const logPatch = (r) => { if (r.request().method() === "PATCH") patchLog.push(`${r.status()} ${r.request().postData()?.slice(0, 80)}`); };
page.on("response", logPatch);
await page.goto(`${projectUrl}?module=parcours&etape=3`);
await page.waitForSelector("#biz-f1");
await page.waitForTimeout(2500); // cache des requêtes persisté
await ctx.setOffline(true);
await page.locator("#biz-f1").fill("Demande locale (saisie hors-ligne)");
await page.locator("#biz-f1").blur();
await page.waitForSelector(".offline-banner-inline", { timeout: 10000 });
check("hors-ligne : une saisie d'étape est mise en attente (« 1 envoi de cette étape en attente du réseau »), comptée dans l'en-tête", /^1 envoi de cette étape en attente du réseau/.test(await page.locator(".offline-banner-inline").textContent()) && (await page.locator('.sync-indicator[data-pending="1"]').textContent()).trim() === "Hors-ligne · 1 modification en attente");
await page.waitForTimeout(2500); // la mutation en pause est persistée avec le cache
await page.reload();
await page.waitForSelector("#biz-f1", { timeout: 20000 });
await attendu(page.waitForSelector(".offline-banner-inline", { timeout: 10000 }), "avant « rechargement hors-ligne : la saisie en attente est restaurée (toujours en pause) »");
check("rechargement hors-ligne : la saisie en attente est restaurée (toujours en pause)", (await page.locator(".offline-banner-inline").count()) === 1);
// Un autre appareil écrit le même champ pendant la coupure.
const otherDevice = await page.request.patch(`${BASE}/projects/${testPid}/steps/3`, { data: { fields: { f1: "Demande locale (autre appareil)" } } });
check("autre appareil : écriture du même champ pendant la coupure (200)", otherDevice.status() === 200);
await ctx.setOffline(false);
await page.waitForSelector(".conflict-banner", { timeout: 20000 });
await attendu(page.waitForFunction(() => document.querySelector("#biz-f1")?.value === "Demande locale (autre appareil)", null, { timeout: 10000 }), "avant « retour du réseau : la saisie rejouée est refusée (409) — bandeau « écriture à examiner », … »");
const conflictText = (await page.locator(".conflict-banner").textContent()).replace(/\s+/g, " ");
check("retour du réseau : la saisie rejouée est refusée (409) — bandeau « écriture à examiner », valeur courante du serveur affichée, rien d'écrasé", /1 écriture à examiner/.test(conflictText) && /Étape 03 · saisie/.test(conflictText) && /modifié depuis votre lecture/.test(conflictText) && (await page.inputValue("#biz-f1")) === "Demande locale (autre appareil)" && /1 conflit à examiner/.test(await page.locator(".sync-indicator").textContent()), conflictText.slice(0, 200));
const conflictRow = (await page.locator(".conflict-table tbody tr").first().allTextContents()).join(" ").replace(/\s+/g, " ");
check("résolution assistée : les deux versions côte à côte (champ, valeur du serveur, votre saisie)", /Demande locale \(autre appareil\)/.test(conflictRow) && /Demande locale \(saisie hors-ligne\)/.test(conflictRow) && (await page.locator(".conflict-table tbody tr td").first().textContent()) !== "f1", conflictRow);
await page.locator(".conflict-banner").screenshot({ path: `${OUT}/conflit-saisie-desktop.png` });
await axeCheck(page, "bandeau de conflit avec versions côte à côte");
await page.locator('.conflict-banner button:has-text("Reprendre ma saisie")').first().click();
await page.waitForFunction(() => document.querySelectorAll(".conflict-banner").length === 0, null, { timeout: 10000 });
await attendu(page.waitForFunction(() => document.querySelector("#biz-f1")?.value === "Demande locale (saisie hors-ligne)", null, { timeout: 10000 }), "avant « « Reprendre ma saisie » : renvoyée fondée sur la valeur courante → acceptée, bandeau … »");
check("« Reprendre ma saisie » : renvoyée fondée sur la valeur courante → acceptée, bandeau retiré, en-tête sans écriture en attente sur cet appareil", (await page.inputValue("#biz-f1")) === "Demande locale (saisie hors-ligne)" && (await page.locator('.sync-indicator[data-pending="0"]').textContent()).trim() === "Aucune écriture en attente sur cet appareil");
// Arbitrage fondé sur une version périmée : un autre appareil arbitre pendant que l'écran garde l'ancienne version.
await page.goto(`${projectUrl}?module=parcours&etape=3&harmonie=1`);
await page.waitForSelector(".h7-proposal");
// L'autre appareil arbitre la proposition B (version 1) ; l'écran, resté sur la version 0, retient B à son tour → refus.
const otherDecision = await page.request.post(`${BASE}/projects/${testPid}/steps/3/harmonie/H02-B`, { data: { status: "adapted", notes: "Adaptation prise sur un autre appareil", owner: "Autre appareil" } });
check("autre appareil : arbitrage de la proposition B de l'étape 03 (200)", otherDecision.status() === 200, String(otherDecision.status()));
await page.locator(".h7-proposal").nth(1).locator('button:has-text("Retenir")').first().click();
await page.waitForSelector('.conflict-banner li[data-kind="arbitrage"]', { timeout: 15000 });
const decisionConflict = (await page.locator('.conflict-banner li[data-kind="arbitrage"]').textContent()).replace(/\s+/g, " ");
check("arbitrage refusé (409) : votre arbitrage (retenue, version 0) face à la version courante du serveur (1), « Réappliquer sur la version courante » proposé", /Étape 03 · arbitrage H02-B/.test(decisionConflict) && /Votre arbitrage : retenue/.test(decisionConflict) && /fondé sur la version 0, le serveur est à la version 1/.test(decisionConflict), decisionConflict.slice(0, 220));
await page.locator('.conflict-banner button:has-text("Réappliquer sur la version courante")').click();
await page.waitForFunction(() => document.querySelectorAll(".conflict-banner").length === 0, null, { timeout: 10000 });
await attendreDansLaPage(page, async (pid) => (await (await fetch(`/projects/${pid}/steps/3`, { credentials: "include" })).json()).content.harmonie.proposals["H02-B"]?.decisionVersion === 2, testPid, { timeout: 10000 }).catch(() => {});
const bDecision = (await (await page.request.get(`${BASE}/projects/${testPid}/steps/3`)).json()).content.harmonie.proposals["H02-B"];
check("« Réappliquer » : B retenue sur la version courante (version 2, historique conservé), en-tête sans écriture en attente sur cet appareil", bDecision.status === "retained" && bDecision.decisionVersion === 2 && bDecision.history.some((h) => h.status === "adapted") && (await page.locator('.sync-indicator[data-pending="0"]').textContent()).trim() === "Aucune écriture en attente sur cet appareil", JSON.stringify({ status: bDecision.status, version: bDecision.decisionVersion, history: bDecision.history.length }));
await page.goto(`${projectUrl}?module=parcours&etape=3`);
await page.waitForSelector("#biz-f1");
// Sans concurrence, la saisie rejouée passe : même scénario, personne n'a écrit entre-temps.
await ctx.setOffline(true);
await page.locator("#biz-f2").fill("Offre concurrente (hors-ligne)");
await page.locator("#biz-f2").blur();
await page.waitForSelector(".offline-banner-inline", { timeout: 10000 });
await ctx.setOffline(false);
await page.waitForFunction(() => !document.querySelector(".offline-banner-inline") && document.querySelector('.sync-indicator[data-pending="0"]')?.textContent?.trim() === "Aucune écriture en attente sur cet appareil", null, { timeout: 20000 }).catch(async (err) => {
  console.log(`diagnostic f2 : indicateur « ${await page.locator(".sync-indicator").textContent()} » · bandeau inline « ${(await page.locator(".offline-banner-inline").allTextContents()).join(" | ")} » · conflits « ${(await page.locator(".conflict-banner").allTextContents()).join(" | ").replace(/\s+/g, " ").slice(0, 400)} » · PATCH : ${patchLog.join(" ; ")} · erreurs : ${consoleErrors.join(" | ")}`);
  throw err;
});
const readF2 = () => page.evaluate(async (pid) => (await (await fetch(`/projects/${pid}/steps/3`, { credentials: "include" })).json()).content.fields.f2, testPid);
await attendreDansLaPage(page, async (pid) => (await (await fetch(`/projects/${pid}/steps/3`, { credentials: "include" })).json()).content.fields.f2 === "Offre concurrente (hors-ligne)", testPid, { timeout: 10000 }).catch(() => {});
const replayed = await readF2();
page.off("response", logPatch);
check("retour du réseau sans concurrence : la saisie en attente est enregistrée sur le serveur", replayed === "Offre concurrente (hors-ligne)", `${String(replayed).slice(0, 60)} | PATCH : ${patchLog.join(" ; ")}`);

// Serveur injoignable alors que le navigateur se croit en ligne (tunnel fermé, API arrêtée, relais en 503) : la saisie
// attend au lieu d'échouer — « Serveur injoignable » dans l'en-tête, « en attente du serveur » sous l'étape —, puis repart
// d'elle-même dès que la sonde /health répond (`lib/reachability.ts`).
const API_PATH = /\/(projects|auth|health|examples|library|notifications)(\/|\?|$)/;
// Journal de cette phase (diagnostic) : écritures et sondes, avec leur issue.
const journalInjoignable = [];
const noterRequete = (issue) => (r) => { const q = issue === "ok" ? r.request() : r; if (q.method() === "PATCH" || /\/health/.test(q.url())) journalInjoignable.push(`${issue === "ok" ? r.status() : "échec"} ${q.method()} ${new URL(q.url()).pathname} ${q.postData()?.slice(0, 60) ?? ""}`); };
const surReponse = noterRequete("ok");
const surEchec = noterRequete("echec");
page.on("response", surReponse);
page.on("requestfailed", surEchec);
await page.route(API_PATH, (route) => route.abort("connectionrefused"));
await page.locator("#biz-f1").fill("Demande locale (serveur injoignable)");
await page.locator("#biz-f1").blur();
await page.waitForSelector(".offline-banner-inline", { timeout: 15000 });
await page.waitForFunction(() => /Serveur injoignable/.test(document.querySelector(".sync-indicator")?.textContent || ""), null, { timeout: 15000 });
check("serveur injoignable (navigateur en ligne) : la saisie est mise en attente (« en attente du serveur (injoignable pour l’instant) »), en-tête « Serveur injoignable · 1 modification en attente » avec « Réessayer »", /en attente du serveur \(injoignable pour l’instant\)/.test(await page.locator(".offline-banner-inline").textContent()) && (await page.locator('.sync-indicator[data-pending="1"][data-reachable="0"]').textContent()).replace(/Réessayer\s*$/, "").trim() === "Serveur injoignable · 1 modification en attente" && (await page.locator('.sync-indicator button:has-text("Réessayer")').count()) === 1);
await page.unroute(API_PATH);
// La sonde /health s'espace de 3 s à 30 s (`lib/reachability.ts`) : la reprise peut attendre jusqu'à la sonde suivante ;
// sur un banc de CI chargé, deux ou trois sondes peuvent être nécessaires.
await attendu(page.waitForFunction(() => !document.querySelector(".offline-banner-inline") && document.querySelector('.sync-indicator[data-pending="0"]')?.textContent?.trim() === "Aucune écriture en attente sur cet appareil", null, { timeout: 95000 }), "avant « serveur de nouveau joignable : reprise automatique (sonde /health), saisie enregistrée … »");
// Lecture côté serveur par le contexte de requêtes de Playwright (jamais par la page : un service worker pourrait
// répondre depuis son cache).
const f1DuServeur = async () => (await (await page.request.get(`${BASE}/projects/${testPid}/steps/3`)).json()).content.fields.f1;
for (let k = 0; k < 30 && (await f1DuServeur()) !== "Demande locale (serveur injoignable)"; k++) await page.waitForTimeout(500);
{
  const f1Serveur = await f1DuServeur();
  const entete = (await page.locator(".sync-indicator").textContent()) ?? "";
  page.off("response", surReponse);
  page.off("requestfailed", surEchec);
  check("serveur de nouveau joignable : reprise automatique (sonde /health), saisie enregistrée sur le serveur, en-tête sans écriture en attente sur cet appareil", f1Serveur === "Demande locale (serveur injoignable)" && entete.trim() === "Aucune écriture en attente sur cet appareil" && (await page.locator(".sync-indicator").getAttribute("data-pending")) === "0", `serveur : ${String(f1Serveur).slice(0, 60)} · en-tête : ${entete.slice(0, 120)} · requêtes : ${journalInjoignable.slice(-12).join(" ; ")}`);
}

// Session au démarrage : un serveur en erreur (503) ou limité n'efface pas l'utilisateur mémorisé — l'écran se relit du cache ;
// seule une réponse 401 ramène à la connexion.
await page.route(/\/auth\/me(\?|$)/, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "unavailable" }) }));
await page.reload();
await page.waitForSelector("#biz-f1, .overview-step", { timeout: 20000 });
check("démarrage avec /auth/me en 503 : l'utilisateur mémorisé est conservé, l'étape se relit (pas de renvoi à la connexion)", !page.url().includes("/connexion") && (await page.locator("#biz-f1").count()) === 1);
await page.unroute(/\/auth\/me(\?|$)/);
// Clé MapTiler que l'utilisateur a demandé de conserver : mise de côté pour son compte, rendue à son retour.
await page.evaluate(() => localStorage.setItem("parcelle-maptiler-key-v1", "cle-conservee-test"));
await page.route(/\/auth\/me(\?|$)/, (route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "authentication_required" }) }));
await page.reload();
await page.waitForURL(/\/connexion/, { timeout: 20000 });
check("démarrage avec /auth/me en 401 : renvoi à la connexion (session réellement absente)", page.url().includes("/connexion"));
// Gestion des comptes (#253, phase 2, tâche 7) : un 401 réel purge l'appareil — cache des requêtes, modèles et files
// de l'Atelier, utilisateur mémorisé — pour qu'un autre compte ne relise rien du précédent.
{
  const purge = await page.evaluate(() => new Promise((resolve) => {
    const req = indexedDB.open("fadi-local");
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(["lots", "modelCache"], "readonly");
      const out = { lots: -1, modelCache: -1, lastUser: localStorage.getItem("fadi.lastUser"), cleMapTiler: sessionStorage.getItem("fadi.maptiler.session-key") };
      tx.objectStore("lots").count().onsuccess = (e) => (out.lots = e.target.result);
      tx.objectStore("modelCache").count().onsuccess = (e) => (out.modelCache = e.target.result);
      tx.oncomplete = () => { db.close(); resolve(out); };
    };
    req.onerror = () => resolve(null);
  }));
  // BD-1.7 (chantier base-donnees) : la clé MapTiler saisie (un secret) est oubliée avec la session.
  check("démarrage avec /auth/me en 401 : appareil purgé (modèles et files de l'Atelier, utilisateur mémorisé, clé MapTiler de session)", purge?.lots === 0 && purge?.modelCache === 0 && purge?.lastUser === null && purge?.cleMapTiler === null, JSON.stringify(purge));
  const conservee = await page.evaluate(() => ({ cle: localStorage.getItem("parcelle-maptiler-key-v1"), deCote: Object.keys(localStorage).filter((k) => k.startsWith("fadi.maptiler.conservee.")).map((k) => localStorage.getItem(k)) }));
  check("démarrage avec /auth/me en 401 : la clé MapTiler conservée n'est plus active, mise de côté pour le compte expiré", conservee.cle === null && conservee.deCote.length === 1 && conservee.deCote[0] === "cle-conservee-test", `${conservee.deCote.length} clé(s) mise(s) de côté`);
}
await page.unroute(/\/auth\/me(\?|$)/);
// La session serveur est intacte (seule la réponse était simulée) : l'Atelier rouvert remet le modèle en cache local.
await page.goto(`${atelierUrl}?module=atelier`);
await atelierPret();
{
  const rendue = await page.evaluate(() => ({ cle: localStorage.getItem("parcelle-maptiler-key-v1"), deCote: Object.keys(localStorage).filter((k) => k.startsWith("fadi.maptiler.conservee.")).map((k) => localStorage.getItem(k)) }));
  check("session du même compte retrouvée : la clé MapTiler conservée lui est rendue", rendue.cle === "cle-conservee-test" && rendue.deCote.length === 0);
  // La suite du scénario (étape 6p) part d'un appareil sans clé.
  await page.evaluate(() => localStorage.removeItem("parcelle-maptiler-key-v1"));
}
await page.goto(`${projectUrl}?module=parcours&etape=3`);
await page.waitForSelector("#biz-f1", { timeout: 20000 });

// 6d. Sources de l'étape (étape 03 de l'exemple) : import, liste, téléchargement, suppression
await page.goto(`${exampleUrl}?module=parcours&etape=3`);
await page.waitForSelector(".step-sources");
await page.waitForFunction(() => /Aucune source importée/.test(document.querySelector(".sources-list")?.textContent || ""));
check("sources : « Aucune source importée pour cette étape. » au départ", true);
await page.locator('.step-sources input[type="file"]').setInputFiles({ name: "ZONE-I-5 règlement.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n% pièce de démonstration\n") });
await page.waitForFunction(() => /ZONE-I-5 règlement\.pdf/.test(document.querySelector(".sources-list")?.textContent || ""), null, { timeout: 10000 });
const sourceRow = (await page.locator(".source-row").first().textContent()).replace(/\s+/g, " ");
check("sources : fichier listé avec taille · type · date", /ZONE-I-5 règlement\.pdf.*36 o · application\/pdf · ajouté le/.test(sourceRow), sourceRow);
const dlHref = await page.locator(".source-row a").first().getAttribute("href");
const dlResponse = await page.request.get(`${BASE}${dlHref}`);
check("sources : téléchargement servi en pièce jointe (attachment, nosniff)", dlResponse.status() === 200 && /^attachment/.test(dlResponse.headers()["content-disposition"] || "") && dlResponse.headers()["x-content-type-options"] === "nosniff");
await page.screenshot({ path: `${OUT}/03-desktop-sources.png`, fullPage: true });
await page.goto(`${exampleUrl}?module=projets-sources`);
await attendu(page.waitForFunction(() => /ZONE-I-5 règlement\.pdf/.test(document.querySelector(".project-sources")?.textContent || ""), null, { timeout: 15000 }), "avant « module Projets et sources : la pièce apparaît sous « Étape 03 » »");
check("module Projets et sources : la pièce apparaît sous « Étape 03 »", /Étape 03 · .*ZONE-I-5 règlement\.pdf/s.test((await page.locator(".project-sources").textContent()).replace(/\s+/g, " ")));
await page.goto(`${exampleUrl}?module=parcours&etape=3`);
await page.waitForSelector(".step-sources");
await page.waitForFunction(() => /ZONE-I-5 règlement\.pdf/.test(document.querySelector(".sources-list")?.textContent || ""), null, { timeout: 10000 });
page.once("dialog", (d) => d.accept());
await page.locator('.source-row button:has-text("Supprimer")').first().click();
await page.waitForFunction(() => /Aucune source importée/.test(document.querySelector(".sources-list")?.textContent || ""), null, { timeout: 10000 });
check("sources : suppression confirmée → liste vide", true);

// 6m. Partage du projet : invitation par adresse, rôle vérifié côté serveur (lecteur : lecture et commentaires ; éditeur : modifications), départ
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ouvrirSectionsPliables(ctx2);
const page2 = await ctx2.newPage();
page2.on("pageerror", (e) => consoleErrors.push(e.message));
const readerEmail = `lecteur-${Date.now()}@example.com`;
await inscrireDansLaPage(page2, readerEmail, "scenario-pass-123", BASE);
await page2.waitForURL(/\/(projets|accueil)/);
await page2.goto(`${BASE}/projets`);
await page2.waitForSelector("#project-list-heading");
check("partage : avant l'invitation, le second compte ne voit aucun projet partagé", (await page2.locator(".shared-projects").count()) === 0);
check("partage : le second compte n'a pas accès au projet (404)", (await page2.request.get(`${BASE}/projects/${testPid}`)).status() === 404);
// Le propriétaire invite depuis le module Collaboration.
await page.goto(`${projectUrl}?module=collaboration`);
await page.waitForSelector(".members-panel");
check("collaboration : « Votre rôle · propriétaire », aucun membre invité", (await page.locator(".collab-role").textContent()) === "propriétaire" && /Aucun membre invité/.test(await page.locator(".members-table").textContent()));
// Issue #262, phase 3 (OP-D2 a) : l'aperçu de l'accès précède l'envoi ; toute adresse, compte existant compris, reçoit une
// invitation à accepter — plus aucun ajout direct.
const inviterDepuisLeFormulaire = async (adresse) => {
  await page.fill('.members-invite input[type="email"]', adresse);
  await page.selectOption('.members-invite label:has-text("Rôle au projet") select', "lecteur");
  check(`collaboration : « Envoyer l'invitation » inactif avant l'aperçu (${adresse})`, await page.locator('.members-invite button:has-text("Envoyer l’invitation")').isDisabled());
  await page.locator('.members-invite button:has-text("Aperçu de l’accès")').click();
  await page.waitForSelector("[data-invitation-apercu]", { timeout: 10000 });
  const apercu = await page.locator("[data-invitation-apercu]").textContent();
  await page.locator('.members-invite button:has-text("Envoyer l’invitation")').click();
  await page.waitForSelector(`[data-project-invitations] li[data-invitation="${adresse}"]`, { timeout: 10000 });
  return apercu;
};
const apercuSansCompte = await inviterDepuisLeFormulaire("personne@example.com");
// Gestion des comptes (#253, UM-3) : une adresse sans compte reçoit une invitation nominative en attente — aucun compte
// n'est créé et la personne n'est pas membre tant qu'elle n'a pas accepté.
check("collaboration : aperçu d'une adresse sans compte (création du compte, nouvelle fiche, lecteur)", /aucun compte/.test(apercuSansCompte) && /nouvelle fiche/.test(apercuSansCompte) && /lecteur · export et position du terrain non/.test(apercuSansCompte), apercuSansCompte);
check("collaboration : inviter une adresse sans compte → invitation en attente de création du compte, aucun membre ajouté", (await page.locator('[data-project-invitations] li[data-invitation="personne@example.com"]').getAttribute("data-invitation-etat")) === "creation-compte" && /Aucun membre invité/.test(await page.locator(".members-table").textContent()));
const apercuCompte = await inviterDepuisLeFormulaire(readerEmail);
check("collaboration : aperçu d'un compte existant (acceptation requise)", /compte existant/.test(apercuCompte), apercuCompte);
check("collaboration : compte existant → invitation en attente d'acceptation, toujours aucun membre", (await page.locator(`[data-project-invitations] li[data-invitation="${readerEmail}"]`).getAttribute("data-invitation-etat")) === "acceptation" && /Aucun membre invité/.test(await page.locator(".members-table").textContent()));
check("partage : avant l'acceptation, le second compte n'a toujours pas accès (404)", (await page2.request.get(`${BASE}/projects/${testPid}`)).status() === 404);
// Le second compte a prouvé son adresse en créant son compte par le lien reçu (Issue #425) : il accepte depuis
// « Invitations reçues » de Mes projets.
check("partage : adresse du second compte vérifiée à la création", (await (await page2.request.get(`${BASE}/auth/me`)).json()).emailVerified === true);
await page2.goto(`${BASE}/projets`);
await page2.waitForSelector(`[data-invitations-recues] li[data-invitation-recue="P.TEST"]`, { timeout: 15000 });
check("partage : « Invitations reçues » — P.TEST, accès proposé lecteur", /lecteur/.test(await page2.locator('[data-invitation-recue="P.TEST"]').textContent()));
await page2.locator('[data-invitation-recue="P.TEST"] button:has-text("Accepter l’invitation")').click();
await page2.waitForURL(new RegExp(`/projets/${testPid}`), { timeout: 15000 });
check("partage : après acceptation, entrée dans le projet", page2.url().includes(`/projets/${testPid}`));
await page.reload();
await page.waitForSelector(`.members-table tr[data-member="${readerEmail}"]`, { timeout: 10000 });
check("collaboration : membre invité listé comme lecteur, invité par le propriétaire", (await page.locator(`.members-table tr[data-member="${readerEmail}"] select`).inputValue()) === "lecteur" && new RegExp(`invité par ${email}`).test(await page.locator(`.members-table tr[data-member="${readerEmail}"]`).textContent()));
await page.waitForFunction(() => /1 membre(?!s)/.test(document.querySelector(".biz-kpis")?.textContent || ""), null, { timeout: 10000 });
await page.screenshot({ path: `${OUT}/collaboration-partage-desktop.png`, fullPage: true });
// Le lecteur : projet partagé listé, bandeau de lecture seule, formulaires et arbitrages inactifs, commentaire possible, Atelier en lecture seule.
await page2.goto(`${BASE}/projets`);
await page2.waitForSelector(".shared-projects", { timeout: 10000 });
await page2.waitForSelector('[data-projets-volet="exemples"]');
check("page Projets du membre : les projets partagés d'abord, sans rubrique « Vos projets » vide, création et exemples repliés dessous", (await page2.locator("#project-list-heading, #shared-list-heading, [data-projets-volet]:not([open])").evaluateAll((e) => e.map((x) => x.id || x.dataset.projetsVolet).join(","))) === "shared-list-heading,nouveau,exemples");
check("partage : « Projets partagés avec vous » — P.TEST, lecteur, partagé par le propriétaire", new RegExp(`P\\.TEST.*lecteur · partagé par ${email}`).test((await page2.locator(".shared-projects").textContent()).replace(/\s+/g, " ")));
// Notifications dans l'application : l'accès reçu est signalé au second compte (cloche, compteur), consulté à l'ouverture ; aucun courriel.
await page2.waitForSelector(".notification-count", { timeout: 15000 });
check("notifications : la cloche du second compte compte 1 non lue (accès reçu)", (await page2.locator(".notification-bell > button").getAttribute("data-unread-count")) === "1" && /1 non lue/.test(await page2.locator(".notification-bell > button").getAttribute("aria-label")));
await page2.locator(".notification-bell > button").click();
await page2.waitForSelector(".notification-incoming .notification-list li", { timeout: 10000 });
check("notifications : « X vous a donné accès à P.TEST — Étude test migration (lecteur) », mention « aucun courriel n’est envoyé »", new RegExp(`${email} vous a donné accès à P\\.TEST — Étude test migration \\(lecteur\\)\\.`).test(await page2.locator('.notification-incoming .notification-list li[data-kind="acces"]').textContent()) && /aucun courriel n’est envoyé/i.test(await page2.locator(".notification-popover").textContent()), await page2.locator(".notification-incoming .notification-list").textContent());
await page2.waitForFunction(() => document.querySelector(".notification-bell > button")?.getAttribute("data-unread-count") === "0", null, { timeout: 10000 });
const popoverBox = await page2.locator(".notification-popover").boundingBox();
if (popoverBox) await page2.screenshot({ path: `${OUT}/notifications-desktop.png`, clip: { x: Math.max(0, popoverBox.x - 60), y: 0, width: Math.min(1280 - Math.max(0, popoverBox.x - 60), popoverBox.width + 120), height: popoverBox.y + popoverBox.height + 16 } });
check("notifications : consultées → plus de compteur (date de consultation conservée par compte)", (await page2.locator(".notification-bell > button").getAttribute("data-unread-count")) === "0");
await page2.keyboard.press("Escape");
await page2.locator('.shared-projects a:has-text("Étude test migration")').click();
await page2.waitForSelector(`.fadi-home[data-home="project"] .dossier-overview[data-project-id="${testPid}"]`, { timeout: 15000 });
// Le lien du projet ouvre son accueil ; les rôles et les protections du formulaire sont vérifiés dans le Parcours.
await page2.goto(`${projectUrl}?module=parcours&etape=2`);
await page2.waitForSelector("#biz-f1");
check("lecteur : en-tête « lecteur · partagé par … » et bandeau « Projet partagé en lecture »", new RegExp(`lecteur · partagé par ${email}`).test(await page2.locator(".project-role").textContent()) && /Projet partagé en lecture/.test(await page2.locator(".access-banner").textContent()));
check("lecteur : saisies désactivées (fieldset), « Retenir » inactif, « Marquer terminée » inactif, pas d'import de sources", (await page2.locator("fieldset.biz-grid[disabled]").count()) === 1 && (await page2.locator("#biz-f1").isDisabled()) && (await page2.locator('.h7-proposal button:has-text("Retenir")').first().isDisabled()) && (await page2.locator('button:has-text("Marquer terminée")').isDisabled()) && (await page2.locator('.step-sources button:has-text("Importer des fichiers")').count()) === 0);
check("lecteur : la valeur saisie par le propriétaire reste lisible", (await page2.inputValue("#biz-f1")).length > 0);
await axeCheck(page2, "étape 02 en lecture seule (lecteur)");
await page2.fill(".step-comments textarea", "Lecture faite : à confirmer avec le BET.");
await page2.locator('.step-comments button:has-text("Publier le commentaire")').click();
await page2.waitForFunction(() => /Lecture faite : à confirmer avec le BET\./.test(document.querySelector(".step-comments")?.textContent || ""), null, { timeout: 10000 });
check("lecteur : commentaire publié sur l'étape", true);
// … et signalé au propriétaire dans sa cloche (relue à la navigation).
await page.goto(`${projectUrl}?module=collaboration`);
await page.waitForSelector(".notification-count", { timeout: 15000 });
await page.locator(".notification-bell > button").click();
await page.waitForSelector(".notification-incoming .notification-list li", { timeout: 10000 });
check("notifications : le propriétaire voit le commentaire du lecteur (« … a commenté P.TEST · étape 02 : « Lecture faite … » »), lien vers l'étape", new RegExp(`${readerEmail} a commenté P\\.TEST · étape 02 : « Lecture faite : à confirmer avec le BET\\. »`).test(await page.locator('.notification-incoming .notification-list li[data-kind="commentaire"]').first().textContent()) && /etape=2$/.test((await page.locator('.notification-incoming .notification-list li[data-kind="commentaire"] a').first().getAttribute("href")) || ""), await page.locator(".notification-incoming .notification-list").textContent());
await page.keyboard.press("Escape");
const readerPatch = await page2.request.patch(`${BASE}/projects/${testPid}/steps/2`, { data: { fields: { f1: "tentative lecteur" } } });
check("lecteur : une écriture forcée est refusée par le serveur (403 avec motif)", readerPatch.status() === 403 && /partagé en lecture/.test(((await readerPatch.json()).message) || ""));
await page2.screenshot({ path: `${OUT}/partage-lecteur-02-desktop.png`, fullPage: true });
await page2.goto(`${projectUrl}?module=atelier`);
// P.TEST n'a pas de modèle dessiné : le lecteur voit l'accueil vide de l'Atelier, en lecture seule, sans « Créer le niveau ».
await page2.waitForSelector('.barre-sync[data-etat="lecture"], .atelier-n-lecture-vide', { timeout: 30000 });
const readerAtelierEmpty = (await page2.locator(".atelier-n-lecture-vide").count()) === 1;
check("lecteur : Atelier en lecture seule (rien n'est enregistré, outils de tracé indisponibles)", readerAtelierEmpty ? /Lecture seule/.test(await page2.locator(".atelier-n-lecture-vide").textContent()) && (await page2.locator(".atelier-n form, .atelier-n-accueil button").count()) === 0 : /^Lecture seule/.test(await page2.locator(".barre-sync").textContent()) && (await page2.locator('.atelier-n-outils .outil[aria-disabled="true"]').count()) > 0, readerAtelierEmpty ? "projet sans modèle : accueil en lecture seule" : "modèle affiché en lecture seule");
// Le propriétaire passe le lecteur éditeur : la saisie devient possible et visible par le propriétaire.
await page.selectOption(`.members-table tr[data-member="${readerEmail}"] select`, "editeur");
await page.waitForFunction((e) => /est maintenant éditeur/.test(document.querySelector(".members-notice")?.textContent || ""), null, { timeout: 10000 });
// Réservation d'édition (verrou optionnel) : le propriétaire réserve, l'éditeur lit et commente seulement (423 côté serveur) ; rendue, l'éditeur écrit.
await page.goto(`${projectUrl}?module=parcours&etape=2`);
await page.waitForSelector(".editing-lock-free");
await page.locator('.editing-lock button:has-text("Réserver l’édition")').click();
await page.waitForSelector(".editing-lock-mine", { timeout: 10000 });
check("propriétaire : « Réserver l’édition » → « Édition réservée par vous jusqu’à HH:MM », Prolonger / Rendre la main", /Édition réservée par vous jusqu’à \d{2}:\d{2}/.test(await page.locator(".editing-lock-mine").textContent()) && (await page.locator('.editing-lock button:has-text("Rendre la main")').count()) === 1);
await page2.goto(`${projectUrl}?module=parcours&etape=2`);
await page2.waitForSelector(".editing-lock-other", { timeout: 15000 });
await attendu(page2.waitForFunction(() => document.querySelector("#biz-f1")?.matches(":disabled"), null, { timeout: 10000 }), "avant « éditeur pendant la réservation : « Édition réservée par … », bandeau, saisies et … »");
check("éditeur pendant la réservation : « Édition réservée par … », bandeau, saisies et arbitrages inactifs", new RegExp(`Édition réservée par ${email} jusqu’à`).test(await page2.locator(".editing-lock-other").textContent()) && /Édition réservée par .* lecture et commentaires seulement/.test(await page2.locator(".access-banner").textContent()) && (await page2.locator("#biz-f1").isDisabled()) && (await page2.locator('.h7-proposal button:has-text("Retenir")').first().isDisabled()));
const lockedPatch = await page2.request.patch(`${BASE}/projects/${testPid}/steps/2`, { data: { fields: { f1: "tentative pendant la réservation" } } });
check("éditeur pendant la réservation : une écriture forcée est refusée (423, motif et échéance)", lockedPatch.status() === 423 && /^Édition réservée par .* jusqu'à \d{2}:\d{2}/.test(((await lockedPatch.json()).message) || ""), String(lockedPatch.status()));
await page2.fill(".step-comments textarea", "Je relis pendant la réservation.");
await page2.locator('.step-comments button:has-text("Publier le commentaire")').click();
await page2.waitForFunction(() => /Je relis pendant la réservation\./.test(document.querySelector(".step-comments")?.textContent || ""), null, { timeout: 10000 });
check("éditeur pendant la réservation : commentaire toujours possible", true);
await page2.evaluate(() => window.scrollTo(0, 0));
await page2.waitForTimeout(300);
await page2.screenshot({ path: `${OUT}/partage-edition-reservee-desktop.png`, fullPage: false });
await page.locator('.editing-lock button:has-text("Rendre la main")').click();
await page.waitForSelector(".editing-lock-free", { timeout: 10000 });
check("propriétaire : « Rendre la main » → édition libre", true);
await page2.goto(`${projectUrl}?module=parcours&etape=2`);
await page2.waitForFunction(() => document.querySelector(".project-role")?.textContent?.startsWith("éditeur") && document.querySelector("#biz-f1:enabled") !== null, null, { timeout: 15000 });
await attendu(page2.waitForFunction(() => document.querySelector('.sync-indicator[data-pending="0"]')?.textContent?.trim() === "Aucune écriture en attente sur cet appareil", null, { timeout: 15000 }), "avant « éditeur : la saisie est enregistrée sur le projet partagé et lue par le propriétaire »");
await page2.waitForTimeout(600); // relectures (verrou, étapes) terminées avant la saisie
// facultatif : réponse nulle jugée par le contrôle de la saisie, plus bas
const editorPatch = page2.waitForResponse((r) => r.request().method() === "PATCH" && /\/steps\/2$/.test(r.url()), { timeout: 15000 }).catch(() => null);
await page2.fill("#biz-f1", "Zone UA (saisie de l'éditeur)");
await page2.locator("#biz-f1").blur();
const editorPatchResponse = await editorPatch;
await attendreDansLaPage(page, async (pid) => (await (await fetch(`/projects/${pid}/steps/2`, { credentials: "include" })).json()).content.fields.f1 === "Zone UA (saisie de l'éditeur)", testPid, { timeout: 10000 }).catch(() => {});
check("éditeur : la saisie est enregistrée sur le projet partagé et lue par le propriétaire", (await (await page.request.get(`${BASE}/projects/${testPid}/steps/2`)).json()).content.fields.f1 === "Zone UA (saisie de l'éditeur)", `PATCH ${editorPatchResponse ? editorPatchResponse.status() : "non vu"} · indicateur « ${await page2.locator(".sync-indicator").textContent()} » · conflits ${await page2.locator(".conflict-banner").count()} · valeur du champ « ${await page2.inputValue("#biz-f1")} »`);
await page.goto(`${projectUrl}?module=collaboration`);
await attendu(page.waitForFunction((e) => new RegExp(`Commentaire · ${e}`).test(document.querySelector(".journal-table")?.textContent || ""), readerEmail, { timeout: 15000 }), "avant « journal : le commentaire du lecteur est daté et attribué »");
check("journal : le commentaire du lecteur est daté et attribué", new RegExp(`Commentaire · ${readerEmail}`).test(await page.locator(".journal-table").textContent()));
// L'éditeur quitte le projet : il disparaît de sa liste, le propriétaire ne voit plus de membre.
await page2.goto(`${projectUrl}?module=collaboration`);
await page2.waitForSelector(".members-panel");
check("éditeur : « Votre rôle · éditeur », pas de formulaire d'invitation", (await page2.locator(".collab-role").textContent()) === "éditeur" && (await page2.locator(".members-invite").count()) === 0);
// Transfert de propriété puis retour : l'éditeur devient propriétaire (il voit le formulaire d'invitation), l'ancien reste éditeur, et inversement.
await page.goto(`${projectUrl}?module=collaboration`);
await page.waitForSelector(`.members-table tr[data-member="${readerEmail}"]`);
page.once("dialog", (d) => d.accept());
await page.locator(`.members-table tr[data-member="${readerEmail}"] button:has-text("Transférer la propriété")`).click();
await page.waitForFunction(() => /est maintenant propriétaire/.test(document.querySelector(".members-notice")?.textContent || ""), null, { timeout: 10000 });
await attendu(page.waitForFunction(() => document.querySelector(".collab-role")?.textContent === "éditeur", null, { timeout: 10000 }), "avant « transfert de propriété : l'ancien propriétaire devient éditeur (plus de formulaire … »");
check("transfert de propriété : l'ancien propriétaire devient éditeur (plus de formulaire d'invitation), le membre devient propriétaire", (await page.locator(".collab-role").textContent()) === "éditeur" && (await page.locator(".members-invite").count()) === 0 && new RegExp(readerEmail).test(await page.locator('.members-table tr[data-member="owner"]').textContent()));
await page2.goto(`${projectUrl}?module=collaboration`);
await page2.waitForSelector(".members-invite", { timeout: 15000 });
await attendu(page2.waitForFunction(() => document.querySelector(".collab-role")?.textContent === "propriétaire", null, { timeout: 10000 }), "avant « nouveau propriétaire : « Votre rôle · propriétaire », formulaire d'invitation, ancien … »"); // cache persistant relu
check("nouveau propriétaire : « Votre rôle · propriétaire », formulaire d'invitation, ancien propriétaire listé éditeur", (await page2.locator(".collab-role").textContent()) === "propriétaire" && (await page2.locator(`.members-table tr[data-member="${email}"] select`).inputValue()) === "editeur");
page2.once("dialog", (d) => d.accept());
await page2.locator(`.members-table tr[data-member="${email}"] button:has-text("Transférer la propriété")`).click();
await page2.waitForFunction(() => /est maintenant propriétaire/.test(document.querySelector(".members-notice")?.textContent || ""), null, { timeout: 10000 });
await attendu(page2.waitForFunction(() => document.querySelector(".collab-role")?.textContent === "éditeur", null, { timeout: 10000 }), "avant « transfert retour : la propriété revient au premier compte, le second redevient éditeur »");
check("transfert retour : la propriété revient au premier compte, le second redevient éditeur", (await page2.locator(".collab-role").textContent()) === "éditeur");
await page2.goto(`${projectUrl}?module=collaboration`);
await page2.waitForSelector('.members-table button:has-text("Quitter le projet")', { timeout: 15000 });
await page2.locator('.members-table button:has-text("Quitter le projet")').click();
await page2.waitForURL(/\/projets$/, { timeout: 10000 });
await page2.waitForSelector("#project-list-heading");
await attendu(page2.waitForFunction(() => !document.querySelector(".shared-projects"), null, { timeout: 10000 }), "avant « quitter le projet : retour à « Mes projets » sans projet partagé, accès retiré (404) »"); // liste restaurée du cache puis relue
check("quitter le projet : retour à « Mes projets » sans projet partagé, accès retiré (404)", (await page2.locator(".shared-projects").count()) === 0 && (await page2.request.get(`${BASE}/projects/${testPid}`)).status() === 404);
await page.reload();
await attendu(page.waitForFunction(() => /Aucun membre invité/.test(document.querySelector(".members-table")?.textContent || ""), null, { timeout: 15000 }), "avant « propriétaire : plus aucun membre invité »");
check("propriétaire : plus aucun membre invité", /Aucun membre invité/.test(await page.locator(".members-table").textContent()));
await ctx2.close();

// 6o. Harmonie, page transversale : l'état des choix du projet choisi, lu des étapes déjà servies, et le renvoi vers l'étape.
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${BASE}/harmonie?projet=${examplePid}`);
await page.waitForSelector(".harmonie-table tbody tr", { timeout: 30000 });
await page.waitForFunction(() => document.querySelectorAll(".harmonie-table tbody tr").length === 21, null, { timeout: 15000 });
const harmonieKpis = (await page.locator(".harmonie-project .biz-kpis").textContent()).replace(/\s+/g, " ");
check("Harmonie : projet choisi dans la liste, 21 lignes, choix retenus de l'exemple comptés, « Étapes avec un choix N / 21 »", (await page.locator(".harmonie-project-pick select").inputValue()) === examplePid && /Choix retenus\s*\d+/.test(harmonieKpis) && Number(harmonieKpis.match(/Choix retenus\s*(\d+)/)?.[1]) > 0 && /Étapes avec un choix\s*\d+ \/ 21/.test(harmonieKpis), harmonieKpis);
check("Harmonie : étape 02 de l'exemple « Choix retenu » (ou conservé à réexaminer) avec la proposition retenue et son état", /Choix retenu|choix conservé/.test(await page.locator('.harmonie-table tr[data-step="2"] .h7-chip').textContent()) && (await page.locator('.harmonie-table tr[data-step="2"] .harmonie-chosen li').count()) >= 1);
check("Harmonie : « Exporter la synthèse des choix Harmonie » pointe vers le rapport du projet", (await page.locator('.harmonie-project a:has-text("Exporter la synthèse")').getAttribute("href")) === `/projects/${examplePid}/steps/harmonie/rapport`);
await page.locator('.harmonie-table tr[data-step="2"] a:has-text("Ouvrir l’étape")').click();
await page.waitForURL(/etape=2/);
await page.waitForSelector(".h7-panel");
check("Harmonie : « Ouvrir l’étape » → étape 02 du projet, panneau Harmonie en place", true);
await page.goto(`${BASE}/harmonie`);
await page.waitForSelector(".harmonie-table tbody tr", { timeout: 30000 });
await page.selectOption(".harmonie-project-pick select", testPid);
await page.waitForFunction((pid) => new URLSearchParams(location.search).get("projet") === pid, testPid, { timeout: 10000 });
await page.waitForFunction(() => /Étapes à réexaminer/.test(document.querySelector(".harmonie-project .biz-kpis")?.textContent || ""), null, { timeout: 15000 });
check("Harmonie : changement de projet par la liste → adresse ?projet=… et état du projet test", (await page.locator(".harmonie-project h2").textContent()).includes("P.TEST"));
await page.screenshot({ path: `${OUT}/harmonie-desktop.png`, fullPage: true });

// 6p. Paramètres : compte, clé MapTiler (de session depuis 6c), données locales, version.
await page.goto(`${BASE}/parametres`);
await page.waitForSelector(".settings-page", { timeout: 30000 });
// Nom affiché : saisi ici seulement (jamais déduit) ; l'accueil et la barre latérale le reprennent, initiales de l'avatar comprises.
await page.fill("#display-name", "Roch Démo");
await page.locator('.settings-name-form button[type="submit"]').click();
await page.waitForFunction(() => /Nom enregistré/.test(document.querySelector(".settings-name-form small")?.textContent || ""), null, { timeout: 10000 });
await page.goto(`${BASE}/accueil`);
await page.waitForSelector(".fadi-topbar-title h1");
check("Paramètres · nom affiché « Roch Démo » → accueil « Bonjour Roch Démo, », avatar « RD », barre latérale au nom", (await page.locator(".fadi-topbar-title h1").textContent()).trim() === "Bonjour Roch Démo," && (await page.locator(".app-user .avatar").textContent()) === "RD" && (await page.locator(".app-user-name").textContent()).startsWith("Roch Démo"));
await page.goto(`${BASE}/parametres`);
await page.waitForSelector(".settings-page", { timeout: 30000 });
// BD-1.7 : la clé de session de 6c a été effacée au 401 et la clé conservée retirée après son contrôle ; une clé est ressaisie pour éprouver « Oublier la clé ».
check("Paramètres : adresse du compte, aucune clé MapTiler (clé de session effacée au 401, clé conservée retirée par la préparation de 6p)", (await page.locator(".settings-page").textContent()).includes(email) && (await page.locator(".settings-state").getAttribute("data-key-state")) === "absente");
await page.fill("#settings-maptiler-key", "cle-de-test-scenario");
await page.locator('.settings-form button:has-text("Utiliser cette clé")').click();
check("Paramètres : clé MapTiler de session reconnue", (await page.locator(".settings-state").getAttribute("data-key-state")) === "session");
await page.locator('button:has-text("Oublier la clé")').click();
check("Paramètres : « Oublier la clé » → aucune clé", (await page.locator(".settings-state").getAttribute("data-key-state")) === "absente" && (await page.evaluate(() => sessionStorage.getItem("fadi.maptiler.session-key"))) === null);
await page.fill("#settings-maptiler-key", "cle-parametres-test");
await page.locator('.settings-form button:has-text("Utiliser cette clé")').click();
check("Paramètres : clé saisie sans conservation → session (jamais dans le stockage local)", (await page.locator(".settings-state").getAttribute("data-key-state")) === "session" && (await page.evaluate(() => localStorage.getItem("parcelle-maptiler-key-v1"))) === null);
await page.waitForFunction(() => /Version/.test(document.querySelector(".settings-page")?.textContent || "") && !/Écritures de l’Atelier en attente\s*…/.test(document.querySelector(".settings-page")?.textContent || ""), null, { timeout: 10000 });
// Les compteurs affichés sont ceux d'IndexedDB : file des écritures de l'Atelier, modèles mis en cache, lectures déshydratées et saisies en pause du cache persistant.
const localCounts = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open("fadi-local");
        req.onsuccess = () => {
          const db = req.result;
          // File des lots de commandes de l'Atelier (Dexie v4 : `lots`) ; un lot synchronisé en est retiré.
          const tx = db.transaction(["lots", "modelCache", "keyValue"], "readonly");
          const out = { outbox: 0, modelCache: 0, queries: 0, paused: 0, outboxKeys: [], outboxProjects: 0 };
          const o = tx.objectStore("lots").getAll();
          o.onsuccess = () => {
            out.outbox = o.result.length;
            out.outboxKeys = o.result.map((e) => `${e.label} (${e.etat}${e.detail ? ` · ${e.detail}` : ""})`);
            out.outboxProjects = new Set(o.result.map((e) => e.projectId)).size;
          };
          const m = tx.objectStore("modelCache").count();
          m.onsuccess = () => (out.modelCache = m.result);
          const k = tx.objectStore("keyValue").get("fadi-queries-1");
          k.onsuccess = () => {
            try {
              const state = JSON.parse(k.result?.value ?? "null")?.clientState;
              out.queries = state?.queries?.length ?? 0;
              out.paused = (state?.mutations ?? []).filter((x) => x.state?.isPaused).length;
            } catch {
              /* vide */
            }
          };
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
        req.onerror = () => resolve(null);
      }),
  );
const countsBefore = await localCounts();
const settingsText = (await page.locator(".settings-facts-local").textContent()).replace(/\s+/g, " ");
check(
  "Paramètres : compteurs des données locales conformes à IndexedDB (écritures de l'Atelier en attente, saisies en pause, modèles, lectures), version du build affichée",
  countsBefore !== null &&
    new RegExp(`Écritures de l’Atelier en attente\\s*${countsBefore.outbox}(?!\\d)`).test(settingsText) &&
    new RegExp(`Saisies en attente de réseau\\s*${countsBefore.paused}(?!\\d)`).test(settingsText) &&
    new RegExp(`Modèles mis en cache\\s*${countsBefore.modelCache}(?!\\d)`).test(settingsText) &&
    new RegExp(`Écrans mis en cache\\s*${countsBefore.queries} lecture`).test(settingsText) &&
    countsBefore.modelCache > 0 &&
    countsBefore.queries > 0 &&
    (countsBefore.outbox === 0 || (await page.locator(".settings-pending a").count()) === countsBefore.outboxProjects) &&
    (await page.locator(".settings-facts code").textContent()).trim().length >= 6,
  `${settingsText} // ${JSON.stringify(countsBefore)}`,
);
await page.locator('button:has-text("Vider les caches locaux")').click();
await page.waitForFunction(() => /Caches vidés/.test(document.querySelector(".settings-page")?.textContent || ""), null, { timeout: 10000 });
await attendu(page.waitForFunction(() => /Modèles mis en cache\s*0(?!\d)/.test(document.querySelector(".settings-facts-local")?.textContent || ""), null, { timeout: 10000 }), "avant « Paramètres : « Vider les caches locaux » → modèles retirés, lectures réduites à celles de … »");
const countsAfter = await localCounts();
check("Paramètres : « Vider les caches locaux » → modèles retirés, lectures réduites à celles de l'écran courant, file des écritures et saisies en pause intactes", countsAfter.modelCache === 0 && countsAfter.queries <= 2 && countsAfter.queries < countsBefore.queries && countsAfter.outbox === countsBefore.outbox && countsAfter.paused === countsBefore.paused && /Modèles mis en cache\s*0(?!\d)/.test(await page.locator(".settings-facts-local").textContent()), JSON.stringify(countsAfter));
await page.screenshot({ path: `${OUT}/parametres-desktop.png`, fullPage: true });

// 6q. Bibliothèque, cas P.118 : « Ouvrir le modèle P.118 » (`openP118()`) ouvre le dossier source à l'étape 10 — la référence du compte, ou l'exemple importé d'abord.
await page.goto(`${BASE}/bibliotheque/batiments/parcours_lot118`);
await page.waitForSelector('.bl-hero button:has-text("Ouvrir le modèle P.118")', { timeout: 30000 });
await page.locator('.bl-hero button:has-text("Ouvrir le modèle P.118")').click();
await page.waitForURL((u) => u.toString().startsWith(`${exampleUrl}?module=parcours&etape=10`), { timeout: 20000 });
await atelierPret();
check("bibliothèque · cas P.118 : « Ouvrir le modèle P.118 » → référence de l'exemple du compte, étape 10, Atelier monté", page.url().startsWith(`${exampleUrl}?module=parcours&etape=10`) && (await page.locator(".atelier-n .plan2d").count()) === 1);
await page.goto(`${BASE}/bibliotheque/batiments/parcours_lot118?rubrique=technique`);
await page.waitForSelector('section[role=tabpanel] button:has-text("Ouvrir le modèle P.118")', { timeout: 30000 });
check("bibliothèque · cas P.118, rubrique Technique : « P.118 conserve ses polygones réels » et « Ouvrir le modèle P.118 » à la place du gabarit", /P\.118 conserve ses polygones réels/.test(await page.locator("section[role=tabpanel]").textContent()) && (await page.locator("section[role=tabpanel] svg").count()) === 0);
// Un compte sans l'exemple : l'exemple est importé puis ouvert (« Dossier source absent » n'arrive pas).
const ctxFresh = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ouvrirSectionsPliables(ctxFresh);
const pageFresh = await ctxFresh.newPage();
await inscrireDansLaPage(pageFresh, `fresh-${Date.now()}@example.com`, "scenario-pass-123", BASE);
await pageFresh.waitForURL(/\/(projets|accueil)/);
// Accueil sans projet : importer P.118 ou créer un projet depuis les entrées de l’application.
await pageFresh.goto(`${BASE}/accueil`);
await pageFresh.waitForSelector(".home-empty-state", { timeout: 20000 });
check("accueil sans projet : Importer l’exemple P.118 et l’ouvrir, ou créer un nouveau projet", (await pageFresh.locator('.home-empty-state button:has-text("Importer l’exemple P.118 et l’ouvrir")').count()) === 1 && (await pageFresh.locator('.workspace-entry-actions a:has-text("Nouveau projet")').count()) === 1 && (await pageFresh.locator(".dossier-overview").count()) === 0);
await pageFresh.goto(`${BASE}/bibliotheque/batiments/parcours_lot118`);
await pageFresh.waitForSelector('.bl-hero button:has-text("Ouvrir le modèle P.118")', { timeout: 30000 });
await pageFresh.locator('.bl-hero button:has-text("Ouvrir le modèle P.118")').click();
await pageFresh.waitForURL(/\/projets\/proj_[^?]+\?module=parcours&etape=10/, { timeout: 60000 });
const freshToast = await attendu(pageFresh.waitForFunction(() => /Exemple P\.118 importé/.test(document.querySelector(".h7-toast")?.textContent || ""), null, { timeout: 8000 }).then(() => true), "avant « bibliothèque · cas P.118 sans l'exemple dans le compte : l'exemple est importé puis … »"); // s'efface de lui-même après 3,6 s
await pageFresh.waitForSelector(".fadi-topbar-title h1", { timeout: 30000, state: "attached" }); // étape 10 : page de l'Atelier, en-tête de Fadi effacé
await atelierPret(pageFresh);
check("bibliothèque · cas P.118 sans l'exemple dans le compte : l'exemple est importé puis ouvert à l'étape 10, Atelier monté (toast « Exemple P.118 importé »)", (await pageFresh.locator(".fadi-topbar-title h1").textContent()) === "P.118 — Escalier B et mezzanine" && (await pageFresh.locator(".atelier-n .plan2d").count()) === 1, freshToast ? "toast vu" : "toast non observé (effacé avant la lecture)");
await ctxFresh.close();

// 6n. Accessibilité : chaque écran de l'application, ordinateur puis téléphone (axe-core, WCAG 2.2 AA).
const a11yScreens = [
  ["projets", `${BASE}/projets`, "#project-list-heading"],
  ["accueil", `${BASE}/accueil`, '.fadi-home[data-home="application"]'],
  ["accueil du projet", exampleUrl, '.fadi-home[data-home="project"]'],
  ["harmonie", `${BASE}/harmonie`, "main"],
  ["paramètres", `${BASE}/parametres`, "main"],
  ["vue d'ensemble", `${exampleUrl}?module=parcours`, ".overview-step"],
  // Le panneau passe de la page à la colonne de l'outil Parcelle (iframe) dès qu'elle est prête : c'est là qu'il reste.
  ["étape 01", `${exampleUrl}?module=parcours&etape=1`, "#fadi-harmonie-slot .h7-site-hero", ".parcelle-tool iframe"],
  ["étape 02", `${exampleUrl}?module=parcours&etape=2`, ".reference-answers"],
  ["étape 02 (variante, formulaire)", `${variantUrl}?module=parcours&etape=2`, "#biz-f1"],
  ["étape 06", `${exampleUrl}?module=parcours&etape=6`, ".programme-case"],
  ["étape 10", `${exampleUrl}?module=parcours&etape=10`, ".atelier-n .plan2d [data-objet]"],
  ["étape 14", `${exampleUrl}?module=parcours&etape=14`, ".reference-answers .ex81-budget"],
  ["étape 14 (variante, formulaire)", `${variantUrl}?module=parcours&etape=14`, ".biz-kpis"],
  ["étape 17 (variante)", `${variantUrl}?module=parcours&etape=17`, ".biz-kpi"],
  ["étape 19", `${exampleUrl}?module=parcours&etape=19`, ".reference-answers"],
  ["étape 19 (variante, décision)", `${variantUrl}?module=parcours&etape=19`, ".decision-grid"],
  ["programmation", `${exampleUrl}?module=programmation`, ".programme-case"],
  ["atelier", `${exampleUrl}?module=atelier`, ".atelier-n .plan2d [data-objet]"],
  ["analyses", `${exampleUrl}?module=analyses`, ".analyses-checks"],
  ["documents", `${exampleUrl}?module=documents`, ".documents-table"],
  ["collaboration", `${exampleUrl}?module=collaboration`, ".members-panel"],
  ["bibliothèque", `${BASE}/bibliotheque/batiments`, ".bl-case-card"],
  ["cas Hôtel urbain", `${BASE}/bibliotheque/batiments/hotel`, ".bl-scenario"],
];
const viewports = [
  [1280, 900, "ordinateur"],
  [390, 844, "téléphone"],
];
for (const [width, height, device] of viewports) {
  await page.setViewportSize({ width, height });
  for (const [name, url, ready, cadre] of a11yScreens) {
    await page.goto(url);
    await (cadre ? page.frameLocator(cadre) : page).locator(ready).first().waitFor({ state: "attached", timeout: 30000 });
    await page.waitForTimeout(400);
    await axeCheck(page, `${name} (${device})`);
    // L'audit de la page n'entre pas dans l'iframe : le panneau, qui s'y trouve, a le sien.
    if (cadre) await axeCheck(await (await page.$(cadre)).contentFrame(), `${name}, panneau dans l'outil (${device})`, ready.split(" ")[0]);
  }
}
// Pages publiques (hors session) : connexion et inscription.
const ctxAnon = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const pageAnon = await ctxAnon.newPage();
for (const [width, height, device] of viewports) {
  await pageAnon.setViewportSize({ width, height });
  for (const [name, url] of [
    ["connexion", `${BASE}/connexion`],
    ["inscription", `${BASE}/inscription`],
  ]) {
    await pageAnon.goto(url);
    await pageAnon.waitForSelector('.auth-page button[type="submit"]', { timeout: 30000 });
    await axeCheck(pageAnon, `${name} (${device})`);
  }
}
await ctxAnon.close();
// Au-delà des règles automatisables : clavier dans l'Atelier (palette Ctrl/⌘ K parcourue aux flèches, raccourci d'outil, Échap), et audit
// axe du document de l'outil Parcelle (prototype conservé tel quel) — à titre de rapport, non bloquant : ses écarts sont ceux du
// prototype, listés ici pour la revue manuelle (clavier, toucher, zoom) que l'automatisation ne remplace pas.
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(`${atelierUrl}?module=atelier`);
await atelierPret();
await page.keyboard.press("Control+k");
await page.waitForSelector(".palette-champ");
const optionAvant = await page.locator('.palette-resultats [aria-selected="true"]').textContent();
await page.keyboard.press("ArrowDown");
const optionApres = await page.locator('.palette-resultats [aria-selected="true"]').textContent();
await page.keyboard.press("Escape");
await page.keyboard.press("m");
const outilClavier = await page.locator(".atelier-n-outils .outil.est-actif").first().textContent();
await page.keyboard.press("Escape");
check("clavier · Atelier : Ctrl K ouvre la palette, flèche bas → option suivante sélectionnée, Échap la ferme ; « M » choisit l'outil Mur, Échap revient à la sélection", optionAvant !== optionApres && (await page.locator(".palette").count()) === 0 && /Mur/.test(outilClavier) && /Sélection/.test(await page.locator(".atelier-n-outils .outil.est-actif").first().textContent()), `${optionAvant?.slice(0, 20)} → ${optionApres?.slice(0, 20)} · ${outilClavier}`);
await page.goto(`${exampleUrl}?module=parcours&etape=1`);
await page.waitForFunction(() => document.querySelector(".parcelle-tool iframe")?.contentWindow?.ParcoursParcel?.ready, null, { timeout: 30000 });
const parcelleFrame = page.frames().find((f) => /\/parcelle\//.test(f.url()));
if (parcelleFrame) {
  await parcelleFrame.addScriptTag({ path: AXE_SCRIPT });
  const parcelleAxe = await parcelleFrame.evaluate(async () => {
    const r = await window.axe.run(document, { iframes: false, runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return r.violations.map((v) => `${v.impact} ${v.id} ×${v.nodes.length}`);
  });
  console.log(`ℹ accessibilité · document de l'outil Parcelle (prototype conservé tel quel, rapport non bloquant) : ${parcelleAxe.length ? parcelleAxe.join(" ; ") : "aucune violation"}`);
}

// 7. Téléphone
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${projectUrl}?module=parcours`);
await page.waitForSelector(".overview-step");
await page.screenshot({ path: `${OUT}/new-00-overview-mobile.png`, fullPage: true });
// Présentation mobile du prototype : bandeau « Parcours du projet », grille des 21 étapes sur 3 colonnes qui défile horizontalement (`overview-grid`, 145 px minimum par colonne). Les barres de Fadi restent accessibles hors de l'Atelier immersif ; les métadonnées de projet s'effacent.
check("téléphone : bandeau « Parcours du projet », barre du bas (lot Design L6) et barre supérieure de Fadi conservées, métadonnées de projet effacées (rangée des modules conservée), grille 3 colonnes à défilement horizontal (cartes du prototype)", (await page.locator(".atelier-stage-header .atelier-stage-title").textContent()) === "Parcours du projet" && !(await page.locator(".project-header").isVisible()) && (await page.locator(".app-topbar").isVisible()) && ((await page.locator("[data-fd-barre-bas]").isVisible()) && !(await page.locator(".app-sidebar").isVisible())) && (await page.locator(".module-nav").isVisible()) && (await page.locator(".overview-grid").evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(" ").length === 3 && g.scrollWidth > g.clientWidth)) && (await page.locator(".overview-step").count()) === 21);
// Remontée en haut de page à chaque changement de vue, comme `goto()` / `study()` / `overview()` du prototype : une étape ouverte depuis
// le bas de la grille, « Suivante → » et « ← » repartent du bandeau (sans cela, la page restait au défilement de la grille).
const atTop = () => page.evaluate(() => window.scrollY === 0 && document.querySelector(".atelier-stage-header").getBoundingClientRect().top >= 0);
const card17 = page.locator(".overview-step").nth(16);
await card17.scrollIntoViewIfNeeded();
const scrolledBeforeTap = await page.evaluate(() => window.scrollY > 300);
await card17.click();
await page.waitForFunction(() => document.querySelector(".top-stage")?.textContent?.includes("ÉTAPE 17"));
await page.waitForTimeout(200);
const topAfterCard = await atTop();
await page.evaluate(() => window.scrollTo(0, 800));
await page.locator('button:has-text("Suivante →")').first().click();
await page.waitForFunction(() => document.querySelector(".top-stage")?.textContent?.includes("ÉTAPE 18"));
await page.waitForTimeout(200);
const topAfterNext = await atTop();
await page.evaluate(() => window.scrollTo(0, 800));
await page.locator(".workflow-back").click();
await page.waitForSelector(".overview-step");
await page.waitForTimeout(200);
check("téléphone : étape ouverte depuis le bas de la grille, « Suivante → », « ← » → page remontée en haut, bandeau visible (goto() / study() / overview() du prototype)", scrolledBeforeTap && topAfterCard && topAfterNext && (await atTop()), `grille défilée : ${scrolledBeforeTap}, étape : ${topAfterCard}, suivante : ${topAfterNext}`);
await page.goto(`${projectUrl}?module=parcours&etape=6`);
await page.waitForSelector(".programme-case-editor");
await page.screenshot({ path: `${OUT}/new-06-mobile.png`, fullPage: true });
check("téléphone : étape 06 avec programme appliqué sans défilement horizontal", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await page.goto(`${BASE}/bibliotheque/batiments/hotel?projet=${encodeURIComponent(projectUrl.split("/").pop())}`);
await page.waitForSelector(".bl-scenario");
await page.screenshot({ path: `${OUT}/bibliotheque-batiments-hotel-mobile.png`, fullPage: true });
check("téléphone : bibliothèque sans défilement horizontal", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await page.goto(`${exampleUrl}?module=parcours&etape=2`);
await page.waitForSelector(".reference-answers");
await page.screenshot({ path: `${OUT}/02-mobile.png`, fullPage: true });
await page.goto(`${exampleUrl}?module=parcours&etape=1`);
await page.waitForFunction(() => document.querySelector(".parcelle-tool iframe")?.contentWindow?.ParcoursParcel?.ready, null, { timeout: 30000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/01-mobile.png`, fullPage: true });
const noHorizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
check("téléphone : pas de défilement horizontal", noHorizontalScroll);
// Étape 10 sur téléphone : Atelier Architectural, navigation commune conservée, dessin dans la largeur utile.
await page.goto(`${exampleUrl}?module=parcours&etape=10`);
await atelierPret();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/10-mobile.png`, fullPage: false });
check("téléphone étape 10 : outil actif signalé dans la barre d'outils (rangée défilante), onglets des panneaux en bas", /Sélection/.test((await page.locator(".atelier-n-outils .outil.est-actif").first().textContent().catch(() => "")) || "") && (await page.locator(".atelier-n-outils").evaluate((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).overflowX === "auto")) && (await page.locator(".atelier-n-onglets").isVisible()));
check("téléphone étape 10 : bandeau « Atelier Architectural · ÉTAPE 10 / 21 · Concevoir / Tester », navigation commune conservée (barre du bas, lot Design L6), dessin sur toute la largeur utile entre les marges", (await page.locator(".atelier-stage-title").textContent()) === "Atelier Architectural" && (await page.locator(".top-stage").textContent()) === "ÉTAPE 10 / 21 · Concevoir / Tester" && (await page.evaluate(() => document.body.classList.contains("atelier-workspace") && !document.body.classList.contains("atelier-immersive"))) && (await page.locator(".module-nav").isVisible()) && (await page.locator(".fadi-topbar").isVisible()) && ((await page.locator("[data-fd-barre-bas]").isVisible()) && !(await page.locator(".app-sidebar").isVisible())) && (await page.locator(".atelier-n").evaluate((e) => { const workspace = document.getElementById("workspace-content"); const bounds = workspace.getBoundingClientRect(); const gutter = parseFloat(getComputedStyle(workspace).getPropertyValue("--project-page-gutter")); const editor = e.getBoundingClientRect(); return Math.abs(editor.left - bounds.left - gutter) <= 2 && Math.abs(bounds.right - editor.right - gutter) <= 2; })));

check("aucune erreur JavaScript", consoleErrors.length === 0, consoleErrors.join(" | "));
console.log(`⏱ mesures indicatives (Chromium headless, cette machine) : ${measures.map((m) => `${m.label} = ${m.ms} ms`).join(" ; ")}`);
await browser.close();
console.log(failures ? `${failures} vérification(s) en échec` : "Scénario conforme.");
process.exit(failures ? 1 : 0);
