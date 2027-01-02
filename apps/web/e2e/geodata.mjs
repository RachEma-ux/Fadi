#!/usr/bin/env node
/**
 * Recette de GeoData (9ᵉ module, ADR-GEODATA-01/02) dans un vrai navigateur, contre l'API construite qui sert l'application.
 *
 * Amorçage (base jetable de la recette, `DATABASE_URL`) : un compte « gestionnaire » reçoit les rôles GeoData par la ligne
 * de commande, puis le jeu SYNTHÉTIQUE de test (`apps/api/test-corpus/geodata/`) est préparé et publié par la chaîne
 * administrative réelle (`geodata:import-reference`). Aucune donnée réelle n'est inventée. Prix immobiliers (lot P8) : le
 * registre réel des sources de prix (`--prix-sources`) et le relevé QUALIFIÉ FeenWay de Casablanca
 * (`docs/geodata/sources/feenway-barometre-casablanca.json`, livré avec sa couche, son tableau et son annexe) sont chargés
 * et publiés par la même chaîne ; le scénario des prix est obligatoire.
 *
 * Critères couverts : GEO 01 (compte sans projet), 02 (accès direct, entrée du menu, aucun sélecteur de projet), 05
 * (carte enregistrée relue après reconnexion), 06 (valeur absente distincte de zéro : légende, fiche, table), 07 (GeoJSON
 * projeté refusé à l'import, import valide → couche privée), 08 (un tiers ne voit ni la carte ni la couche), 09 (export
 * autorisé : PNG + fiche de sources avec attribution), 10 (analyse figée), 11 (sans WebGL : message, recherche et table
 * utilisables), 12 (téléphone : un seul panneau ; clavier ; axe-core sans violation critique ou sérieuse), 13 (deux
 * onglets : second enregistrement refusé, copie de « ma version »), interface anglaise sans résidu français.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/geodata node apps/web/e2e/geodata.mjs
 */
import { ouvrirVueSource } from "./lib-geodata-source-vues.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { verifierParcoursPlan, verifierRefusSource } from "./geodata-source-refus.mjs";
import { adresseSansPosition, cameraGeoData, LIRE_CAMERA } from "./lib-camera-geodata.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreEtatCoucheAuZoom, attendreRetraitEtatCouche, empriseDemandeeVue, empriseServieVue, observerRelectureVue } from "./lib-geodata-p3-4.mjs";
import { attendu } from "./lib-attente.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata";
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const MDP = "geodata-recette-123";
const suffixe = Date.now().toString(36);
const AVEC_WEBGL = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const lancer = (args) => chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args });

// « Lire un autre lieu » est une section pliée du volet « Que sait-on d'ici ? » : ouverte avant la saisie.
async function ouvrirLireLieu(p) {
  const b = p.locator('[data-gd-pli-bouton="lieu"]');
  // facultatif : si le volet ne propose pas de bouton à déplier, la saisie des champs reste exigée par l’appelant.
  await b.waitFor({ timeout: 5000 }).catch(() => undefined);
  if ((await b.getAttribute("aria-expanded").catch(() => null)) === "false") await b.click();
}
async function inscrire(page, email) {
  await inscrireDansLaPage(page, email, MDP, BASE);
  await page.waitForURL(/\/(accueil|projets)/);
}
async function connecter(page, email) {
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', MDP);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(accueil|projets)/);
}
/** Les espaces de travail sont des entrées du menu hamburger (en haut à droite). */
async function volet(p, v) {
  if (await p.locator(`[data-gd-volet-ouvert='${v}']`).count()) return;
  if (!(await p.locator("#gd-menu-liste").count())) await p.locator("[data-gd-menu]").click();
  // « Mes cartes › Ouvrir » vit dans la rubrique « Cartes » du menu ☰ (D-GD-36), dépliée au besoin.
  if (!(await p.locator(`[data-gd-volet='${v}']`).isVisible())) await p.locator("[data-gd-menu-cartes]").click();
  await p.locator(`[data-gd-volet='${v}']`).click();
}
/** Entrée de la rubrique « Cartes » du menu ☰ (`groupe:entree`), menu et rubrique ouverts au besoin. */
async function menuCartes(p) {
  if (!(await p.locator("#gd-menu-liste").count())) await p.locator("[data-gd-menu]").click();
  if ((await p.locator("[data-gd-menu-cartes]").getAttribute("aria-expanded")) !== "true") await p.locator("[data-gd-menu-cartes]").click();
}
/** Fond de carte (D-GD-37 : plus de sélecteur dans la barre) : fond actif, choix offerts et application, par la mini-barre. */
const fondActif = (p) => p.locator("[data-gd-mini-fond]").getAttribute("data-gd-fond-actif");
async function choixFonds(p, actifs = false) {
  await p.locator("[data-gd-mini-fond]").click();
  await p.locator("[data-gd-fonds-flottants]").waitFor();
  const choix = await p.locator(`[data-gd-fonds-flottants] button${actifs ? ":not(:disabled)" : ""}`).evaluateAll((bs) => bs.map((b) => ({ texte: b.textContent.replace("✓", "").trim(), desactive: b.disabled })));
  await p.keyboard.press("Escape");
  return choix;
}
async function choisirFond(p, id) { await p.locator("[data-gd-mini-fond]").click(); await p.locator(`[data-gd-fond-choix='${id}']`).click(); }
const carteOuverte = (p) => p.locator("[data-gd-mini-enregistrer]").getAttribute("data-gd-carte-nom");
async function entreeMenu(p, cle) { await menuCartes(p); await p.locator(`[data-gd-menu-entree='${cle}']`).click(); }
/** Onglet du panneau Données (rouvert par le bouton « Données » s'il est fermé). */
async function onglet(p, o) { if (!(await p.locator("[data-gd-panneau]").count())) await p.locator("[data-gd-donnees]").click(); await p.locator(`[data-gd-onglet='${o}']`).click(); }
/** Barre de recherche flottante de la carte, ouverte par la loupe de sa mini-barre si elle est fermée. */
/** Fil de navigation administrative (D-GD-38) : déplié par ≡ dans la mini-barre (plié par défaut). */
async function deplierFil(p) { if ((await p.locator("[data-gd-mini-navigation]").getAttribute("aria-expanded")) !== "true") await p.locator("[data-gd-mini-navigation]").click(); await p.locator("[data-gd-territoires]").waitFor(); }
/** Outil de la colonne (colonne à plat depuis le 28 novembre 2026 : chaque outil a son bouton visible). */
async function outilBarre(p, cle) { return p.locator(`[data-gd-barre-outil='${cle}']`); }
async function ouvrirRecherche(p) { if (!(await p.locator("[data-gd-recherche]").count())) await p.locator("[data-gd-loupe]").click(); await p.locator("[data-gd-recherche]").waitFor(); }
const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });

const navigateur = await lancer(AVEC_WEBGL);
const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await contexte.newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
const appelsProjet = [];
page.on("request", (r) => { if (/\/projects\//.test(new URL(r.url()).pathname) && new URL(r.url()).pathname.startsWith("/projects/")) appelsProjet.push(r.url()); });

// --- Amorçage : gestionnaire et jeu synthétique publié par la chaîne administrative ---
const gestionnaire = `gd-gestion-${suffixe}@example.test`;
await inscrire(page, gestionnaire);
for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", gestionnaire, "--role", role]);
const sortieImport = npmApi("geodata:import-reference", ["--fiche", "apps/api/test-corpus/geodata/synthetique-unites.fiche.json", "--fichier", "apps/api/test-corpus/geodata/synthetique-unites.geojson", "--preparateur", gestionnaire, "--publier-par", gestionnaire].map((a) => (a.startsWith("apps/") ? join(RACINE, a) : a)));
check("chaîne administrative : jeu synthétique préparé puis publié (ou déjà présent, même empreinte)", /Version (\S+ )?publiée|Version déjà présente/.test(sortieImport), sortieImport.split("\n").filter((l) => /Version/.test(l)).join(" | "));
// Découpage synthétique en données (D-GD-42) : niveaux et liens parent → enfant importés en base par la commande d'import
// unique ; relancée, elle ne fait rien (aucun doublon).
const sortieDecoupage = npmApi("geodata:import-decoupage", ["--dossier", join(RACINE, "apps/api/test-corpus/geodata")]);
check("découpage : import unique des niveaux et des entités synthétiques (ou déjà importé)", /Découpage ZZ (importé|déjà importé)/.test(sortieDecoupage), sortieDecoupage.split("\n").filter((l) => /Découpage/.test(l)).join(" | "));
check("découpage : relancé sur le même fichier, rien n'est fait", /Découpage ZZ déjà importé/.test(npmApi("geodata:import-decoupage", ["--dossier", join(RACINE, "apps/api/test-corpus/geodata")])));
// Navigation par niveaux (lot B) : deux régions et trois provinces synthétiques, parenté lue dans le découpage en base.
for (const n of ["regions", "provinces"]) {
  const sortie = npmApi("geodata:import-reference", ["--fiche", join(RACINE, `apps/api/test-corpus/geodata/synthetique-${n}.fiche.json`), "--fichier", join(RACINE, `apps/api/test-corpus/geodata/synthetique-${n}.geojson`), "--preparateur", gestionnaire, "--publier-par", gestionnaire]);
  check(`chaîne administrative : ${n === "regions" ? "régions" : "provinces"} synthétiques publiées`, /Version (\S+ )?publiée|Version déjà présente/.test(sortie));
}
// Tableau de bord (D-GD-37) : pays synthétique, valeurs fabriquées, définition des blocs et un concept en annexe.
const sortiePays = npmApi("geodata:import-reference", ["--fiche", join(RACINE, "apps/api/test-corpus/geodata/synthetique-pays.fiche.json"), "--preparateur", gestionnaire, "--publier-par", gestionnaire]);
check("chaîne administrative : pays synthétique et son tableau de bord publiés", /Version (\S+ )?publiée|Version déjà présente/.test(sortiePays), sortiePays.split("\n").filter((l) => /Version/.test(l)).join(" | "));
const sortieRaster = npmApi("geodata:import-reference", ["--fiche", join(RACINE, "apps/api/test-corpus/geodata/synthetique-raster.fiche.json"), "--preparateur", gestionnaire, "--publier-par", gestionnaire]);
check("chaîne administrative : grille raster synthétique (GeoTIFF) préparée puis publiée", /Version (\S+ )?publiée|Version déjà présente/.test(sortieRaster), sortieRaster.split("\n").filter((l) => /Version|raster/.test(l)).join(" | "));
// Prix immobiliers (lot P8) : données RÉELLES qualifiées, jamais fabriquées — registre des sources de prix
// (`prix/prix-sources.json`, 9 sources) puis relevé FeenWay de Casablanca (fiche livrée avec sa couche, son tableau
// d'indicateurs et son annexe `prixPublies` : 66 lignes publiées, 16 rattachées à la commune, 50 quartiers commerciaux).
// CPT-329 : les correspondances de FeenWay se lisent en base ; comme au déploiement, les tables livrées y entrent d'abord.
npmApi("geodata:import-reference", ["--archiver"]);
const sortieRegistre = npmApi("geodata:import-reference", ["--prix-sources"]);
check("chaîne administrative : registre des sources de prix chargé (9 sources), ou inchangé", /Registre des sources de prix : (inchangé \(9 sources\)|9 sources, )/.test(sortieRegistre), sortieRegistre.split("\n").filter((l) => /Registre/.test(l)).join(" | "));
// Les contrôles qui suivent se jouent sur le registre d'essai : même registre, échéance de revue repoussée, pour qu'ils ne
// dépendent pas du jour de l'exécution. Il est rechargé après chaque archive des fichiers livrés.
const registrePrixEssai = () => execFileSync(join(RACINE, "node_modules/.bin/tsx"), [join(RACINE, "apps/api/src/testing/registre-prix-essai.cli.ts")], { cwd: RACINE, env: process.env, encoding: "utf8" });
registrePrixEssai();
const sortieFeenway = npmApi("geodata:import-reference", ["--fiche", join(RACINE, "docs/geodata/sources/feenway-barometre-casablanca.json"), "--preparateur", gestionnaire, "--publier-par", gestionnaire]);
const feenwayNeuf = /Version préparée : \S+ \(couche \S+, 1 objets/.test(sortieFeenway) && /Version \S+ publiée par /.test(sortieFeenway) && /Agrégats de prix publiés : 66 lignes, 16 rattachées, 50 non rattachées\./.test(sortieFeenway);
const feenwayDeja = /Version déjà présente \(même source, empreinte identique\) : \S+ \(publiee\)/.test(sortieFeenway);
check("chaîne administrative : relevé réel FeenWay Casablanca préparé puis publié (66 lignes, 16 rattachées, 50 quartiers), ou déjà publié", feenwayNeuf || feenwayDeja, sortieFeenway.split("\n").filter((l) => /Version|Agrégats/.test(l)).join(" | "));
await page.context().clearCookies();

// --- GEO 01 / 02 : compte sans projet, accès direct ---
const alice = `gd-alice-${suffixe}@example.test`;
await inscrire(page, alice);
const projets = await (await page.request.get(`${BASE}/projects`)).json();
check("GEO 01 · le compte n'a aucun projet", Array.isArray(projets) && projets.length === 0);
const entree = page.locator("[data-nav-geodata]");
// La coquille se monte après la redirection de l'inscription : attendre l'entrée plutôt que la compter aussitôt.
await attendu(entree.first().waitFor({ state: "attached", timeout: 15_000 }), "avant « GEO 02 · entrée GeoData dans la navigation générale »");
check("GEO 02 · entrée GeoData dans la navigation générale", (await entree.count()) === 1);
await entree.click();
await page.waitForURL(/\/geodata(#.*)?$/);
await page.locator("[data-geodata-page]").waitFor();
check("GEO 02 · /geodata ouvre directement la carte (aucun tableau de bord intermédiaire)", (await page.locator("[data-gd-moteur]").count()) === 1);
check("GEO 02 · aucun sélecteur ni navigation de projet dans l'espace GeoData", (await page.locator("[data-geodata-page] select, [data-geodata-page] a").evaluateAll((els) => els.filter((e) => /projet/i.test(e.textContent ?? "")).length)) === 0);
check("GEO 02 · titre du bandeau général : GeoData", ((await page.locator(".fadi-topbar-title h1").textContent()) ?? "").trim() === "GeoData");
await page.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
check("carte : moteur chargé (canevas MapLibre)", (await page.locator(".maplibregl-canvas").count()) === 1);

// --- Carte d'arrivée (P1, E-01, Q1, D1, D2) : contour du découpage en base, une consigne, catalogue fermé ---
await attendu(page.locator("[data-gd-accueil]").waitFor({ timeout: 10_000 }), "avant « ARRIVÉE · carte vide : une seule consigne, catalogue fermé (D1) »");
check("ARRIVÉE · carte vide : une seule consigne, catalogue fermé (D1)", (await page.locator("[data-gd-accueil]").count()) === 1 && (await page.locator("[data-gd-panneau]").count()) === 0);
await attendu(page.locator("[data-gd-accueil-contour]").waitFor({ timeout: 10_000 }), "avant « ARRIVÉE · contour du niveau le plus global lu en base (jamais écrit dans le code), nommé »");
const contourArrivee = await page.locator("[data-gd-accueil-contour]").innerText().catch(() => "");
check("ARRIVÉE · contour du niveau le plus global lu en base (jamais écrit dans le code), nommé", /Régions/.test(contourArrivee) && /Pays synthétique/.test(contourArrivee), contourArrivee);
await page.waitForTimeout(800);
const sourcesArrivee = (await page.locator(".maplibregl-ctrl-attrib").innerText().catch(() => "")) ?? "";
check("ARRIVÉE · le calque d'accueil porte son attribution dans la ligne des sources", /Jeu synthétique GeoData/.test(sourcesArrivee), sourcesArrivee.slice(0, 160));
await page.addScriptTag({ path: AXE });
const axeArrivee = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-accueil]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
check("ARRIVÉE · axe-core sur la consigne : aucune violation, même « moderate » (D2)", axeArrivee.length === 0, axeArrivee.join(" ; "));
await page.screenshot({ path: join(OUT, "arrivee-1440.png") });
await page.locator("[data-gd-accueil-catalogue]").click();
check("ARRIVÉE · « Ouvrir le catalogue » ouvre le catalogue et écarte la consigne", (await page.locator("[data-gd-catalogue]").count()) === 1 && (await page.locator("[data-gd-accueil]").count()) === 0);

// --- Disposition (D-GD-14) : barre d'outils verticale à gauche, bouton « Données », menu hamburger ---
const barreOutils = page.locator("[data-gd-barre-outils]");
// Colonne à plat (28 novembre 2026, D3 et D4 du lot P5 retirées) : 18 outils (vue 3D ajoutée par E34) visibles, chacun son bouton, aucun groupe ;
// Colorgram (CG-B, #692) en tête depuis que le panneau est branché sur la persistance CG-C : 18 boutons.
const outils = await page.locator("[data-gd-barre-outil]").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
const colonne = await barreOutils.locator("button[data-gd-barre-outil]").evaluateAll((bs) => bs.filter((b) => b.checkVisibility()).map((b) => b.getAttribute("data-gd-barre-outil")));
check("colonne à plat : Colorgram puis les 18 outils dans l'ordre d'origine, aucun groupe à divulgation", colonne.join(",") === "colorgram,zoom-plus,zoom-moins,nord,position,plein-ecran,distance,surface,zone,annotation,etiquettes,mini-carte,vue-3d,legende,imprimer,synthese,regrouper,lien,site" && (await page.locator("[data-gd-groupe], [data-gd-panneau-groupe]").count()) === 0, colonne.join(","));
const axeColonne = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-barre-outils]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
check("colonne à plat : axe-core sans violation (même moderate, D2)", axeColonne.length === 0, axeColonne.join(" ; "));
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+n");
check("colonne à plat : Alt+N n'ouvre plus aucun groupe, la colonne reste entière", (await page.locator("[data-gd-panneau-groupe]").count()) === 0 && (await barreOutils.locator("button[data-gd-barre-outil]").count()) === 19);
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Shift+Slash");
await attendu(page.locator("[data-gd-aide-raccourcis]").waitFor({ timeout: 3000 }), "avant « P5 · « ? » ouvre l'aide « Raccourcis clavier », lue dans la table unique (26 lignes, … »");
const lignesAide = await page.locator("[data-gd-aide-ligne]").count();
await page.screenshot({ path: join(OUT, "p5-aide-raccourcis-1440.png") });
await page.keyboard.press("Escape");
check("P5 · « ? » ouvre l'aide « Raccourcis clavier », lue dans la table unique (28 lignes, Alt+Y « Découper la zone d’étude », Alt+B « Site de projet », Alt+W « Colorgram », Alt+A « Vue 3D », Alt+F « Champs et récits » et Alt+N « Exporter le diagramme » compris) et les 4 touches A, L, F, R de la carte d'une couche OpenStreetMap (32 lignes), Échap la ferme", lignesAide === 32 && (await page.locator("[data-gd-aide-raccourcis]").count()) === 0, `${lignesAide} lignes`);
// SU-6c : « Champs et récits » (Alt+F, bouton de la mini-barre) ; la base de recette ne porte aucun champ chargé : le
// volet le dit, sans rien inventer, et la carte ne reçoit aucune couche de champ.
await page.keyboard.press("Alt+f");
await attendu(page.locator("[data-gd-champs]").waitFor({ timeout: 10_000 }), "avant « SU-6c · Alt+F ouvre « Champs et récits » ; bouton de la mini-barre nommé, raccourci … »");
const boutonChamps = page.locator("[data-gd-mini-champs]");
check("SU-6c · Alt+F ouvre « Champs et récits » ; bouton de la mini-barre nommé, raccourci déclaré, enfoncé",
  (await page.locator("[data-gd-volet-ouvert='champs']").count()) === 1 && (await boutonChamps.getAttribute("aria-keyshortcuts")) === "Alt+F" && (await boutonChamps.getAttribute("aria-pressed")) === "true");
const champsListes = await page.locator("[data-gd-champ]").count();
check("SU-6c · sans champ en base : « Aucun champ chargé en base », aucun champ inventé ; récits : liste vide dite", champsListes > 0 || ((await page.locator("[data-gd-champs-vide]").count()) === 1 && (await page.locator("[data-gd-recits-vide], [data-gd-recit]").count()) >= 1), `${champsListes} champ(s)`);
await page.screenshot({ path: join(OUT, "su6c-champs-recits-1440.png") });
// GWS-521 : « Mes récits », sans couche en base — créer, réviser, relire l'ancienne révision, supprimer.
{
  const mes = page.locator("[data-gd-mes-recits]");
  const enregistre = (n) => mes.locator("[data-gd-mes-recits-annonce]", { hasText: `révision ${n}` }).waitFor({ timeout: 10_000 });
  // Dans la zone visible : ni sorti de la fenêtre, ni caché par le défilement du volet.
  const visible = (sel) => mes.locator(sel).evaluate((e) => {
    const r = e.getBoundingClientRect(), dessus = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight && (dessus === e || e.contains(dessus));
  });
  check("GWS-521 · « Mes récits » est pliée à l'ouverture", !(await mes.evaluate((d) => d.open)));
  await mes.locator(":scope > summary").click();
  await mes.locator("[data-gd-mon-recit-nouveau]").click();
  await mes.locator("[data-gd-mon-recit-titre]").fill("Récit de recette");
  await mes.locator("[data-gd-mon-recit-enregistrer]").click();
  check("GWS-521 · une étape sans titre est refusée et nommée ; la saisie reste", (await mes.locator("[data-gd-mes-recits-erreur]").innerText()).includes("étape 1") && (await mes.locator("[data-gd-mon-recit-titre]").inputValue()) === "Récit de recette");
  check("GWS-521 · le refus se voit dans la zone visible, près du bouton", await visible("[data-gd-mes-recits-erreur]"));
  await mes.locator("[data-gd-etape-titre]").fill("Première étape");
  await mes.locator("[data-gd-etape-prendre-vue]").click();
  await boutonChamps.click(); await boutonChamps.click();
  check("GWS-521 · volet fermé puis rouvert : le récit commencé est retrouvé, vue de la carte comprise",
    (await mes.locator("[data-gd-etape-titre]").inputValue()) === "Première étape" && (await mes.locator("[data-gd-etape-vue]").getAttribute("data-gd-etape-vue")) === "gardee");
  await mes.locator("[data-gd-mon-recit-enregistrer]").click(); await enregistre(1);
  check("GWS-521 · l'enregistrement est annoncé dans la zone visible", await visible("[data-gd-mes-recits-annonce]"));
  // Supprimé depuis un autre onglet : la saisie reste et devient un nouveau récit.
  const idRecit = await mes.locator("[data-gd-mon-recit]").getAttribute("data-gd-mon-recit");
  await page.evaluate((id) => fetch(`/geodata/api/mes-recits/${id}`, { method: "DELETE" }), idRecit);
  await mes.locator("[data-gd-mon-recit-titre]").fill("Récit de recette, repris");
  await mes.locator("[data-gd-mon-recit-enregistrer]").click();
  await attendu(mes.locator("[data-gd-mes-recits-erreur]", { hasText: "supprimé ailleurs" }).waitFor({ timeout: 10_000 }), "avant « GWS-521 · récit supprimé ailleurs »");
  check("GWS-521 · récit supprimé ailleurs : dit dans la zone visible, saisie gardée", (await visible("[data-gd-mes-recits-erreur]").catch(() => false)) && (await mes.locator("[data-gd-mon-recit-titre]").inputValue()) === "Récit de recette, repris");
  await mes.locator("[data-gd-mon-recit-titre]").fill("Récit de recette");
  await mes.locator("[data-gd-mon-recit-enregistrer]").click(); await enregistre(1);
  await mes.locator("[data-gd-mon-recit-titre]").fill("Récit révisé");
  await mes.locator("[data-gd-mon-recit-enregistrer]").click(); await enregistre(2);
  await page.locator("[data-gd-recit-revision]").selectOption("1");
  await attendu(page.locator("[data-gd-recit-ouvert] h4", { hasText: "Récit de recette" }).waitFor({ timeout: 10_000 }), "avant « GWS-521 · récit révisé »");
  check("GWS-521 · récit révisé : la révision 1 se relit telle quelle, la liste porte la révision 2", (await page.locator("[data-gd-recit-ouvert] h4").innerText()) === "Récit de recette" && (await mes.locator("[data-gd-mon-recit]").innerText()).includes("Récit révisé"));
  await mes.locator("[data-gd-mon-recit-fermer]").click();
  page.once("dialog", (d) => void d.accept());
  await mes.locator("[data-gd-mon-recit-supprimer]").click();
  await attendu(mes.locator("[data-gd-mes-recits-vide]").waitFor({ timeout: 10_000 }), "avant « GWS-521 · récit supprimé »");
  check("GWS-521 · récit supprimé : liste vide, lecteur refermé", (await mes.locator("[data-gd-mon-recit]").count()) === 0 && (await page.locator("[data-gd-recit-ouvert]").count()) === 0);
}
await boutonChamps.click();
check("SU-6c · le bouton referme le volet ; aucune couche de champ sur la carte", (await page.locator("[data-gd-volet-ouvert='champs']").count()) === 0 && !(await page.locator("[data-gd-moteur]").getAttribute("data-gd-champ-carte").catch(() => "")));
// CG-D : Alt+W et Alt+B au clavier seul ; un seul volet ouvert à la fois, et le focus revient à la roue à la fermeture.
{
  const roue = page.locator('[data-gd-barre-outil="colorgram"]');
  const ouverts = async () => ({ palette: await page.locator("#gd-colorgram").count(), site: await page.locator("[data-gd-volet-ouvert='site-prive']").count() });
  const attendre = (selecteur, state) => attendu(page.locator(selecteur).waitFor({ state, timeout: 10_000 }), `clavier de carte : ${selecteur} (${state})`);
  const surRoue = () => roue.evaluate((b) => b === document.activeElement);
  await page.keyboard.press("Alt+w");
  await attendre("#gd-colorgram", "visible");
  const dansPalette = await page.locator("#gd-colorgram").evaluate((p) => p.contains(document.activeElement)).catch(() => false);
  check("CG-D · Alt+W ouvre le Colorgram seul et y porte le focus", JSON.stringify(await ouverts()) === '{"palette":1,"site":0}' && dansPalette && (await roue.getAttribute("aria-expanded")) === "true");
  await page.keyboard.press("Alt+b");
  await attendre("[data-gd-volet-ouvert='site-prive']", "visible");
  check("CG-D · Alt+B depuis le Colorgram ouvre le site et ferme la palette", JSON.stringify(await ouverts()) === '{"palette":0,"site":1}', JSON.stringify(await ouverts()));
  await page.keyboard.press("Alt+w");
  await attendre("#gd-colorgram", "visible");
  check("CG-D · Alt+W depuis le site rouvre la palette et ferme le site", JSON.stringify(await ouverts()) === '{"palette":1,"site":0}', JSON.stringify(await ouverts()));
  await page.keyboard.press("Alt+w");
  await attendre("#gd-colorgram", "detached");
  check("CG-D · Alt+W referme la palette et rend le focus à la roue", JSON.stringify(await ouverts()) === '{"palette":0,"site":0}' && (await surRoue()) && (await roue.getAttribute("aria-expanded")) === "false");
  await page.keyboard.press("Alt+w");
  await attendre("#gd-colorgram", "visible");
  await page.keyboard.press("Escape");
  await attendre("#gd-colorgram", "detached");
  check("CG-D · Échap referme la palette et rend le focus à la roue", await surRoue());
}
await barreOutils.screenshot({ path: join(OUT, "colonne-a-plat-1440.png") });
check("carte : barre d'outils verticale (Colorgram, zoom, nord, position, plein écran, mesures, zone, annotation, libellés, mini-carte, vue 3D, légende, impression, synthèse de la vue, regroupement, adresse de la vue, site), chaque bouton nommé", outils.length === 19 && outils.every(Boolean), outils.join(" | "));
const boiteBarre = await barreOutils.boundingBox();
const boiteCarte = await page.locator("main.gd-carte").boundingBox();
check("carte : barre d'outils flottante, verticale, à droite par défaut", !!boiteBarre && !!boiteCarte && boiteCarte.x + boiteCarte.width - (boiteBarre.x + boiteBarre.width) < 30 && boiteBarre.height > boiteBarre.width * 3);
// Déplacement par la poignée (glisser), borné à la carte, mémorisé ; flèches du clavier ; double-clic : retour à droite.
const poignee = await page.locator("[data-gd-poignee]").boundingBox();
const px = poignee.x + poignee.width / 2, py = poignee.y + poignee.height / 2;
await page.mouse.move(px, py);
await page.mouse.down();
await page.mouse.move(px - 300, py + 40, { steps: 8 });
await page.mouse.up();
const deplacee = await barreOutils.boundingBox();
// Bornée à la carte : une barre presque aussi haute que la carte ne descend que jusqu'à 4 px de son bord bas.
const yAttendu = Math.min(boiteBarre.y + 40, boiteCarte.y + boiteCarte.height - boiteBarre.height - 4);
check("barre d'outils : déplacée à la souris par sa poignée", Math.abs(deplacee.x - (boiteBarre.x - 300)) < 3 && Math.abs(deplacee.y - yAttendu) < 3, `${boiteBarre.x},${boiteBarre.y} → ${deplacee.x},${deplacee.y} (attendu y ${yAttendu})`);
await page.mouse.move(px - 300, py + 40);
await page.mouse.down();
await page.mouse.move(px + 900, py - 900, { steps: 8 });
await page.mouse.up();
const bornee = await barreOutils.boundingBox();
check("barre d'outils : reste entière dans la carte", bornee.x + bornee.width <= boiteCarte.x + boiteCarte.width && bornee.y >= boiteCarte.y);
await page.locator("[data-gd-poignee]").focus();
await page.keyboard.press("ArrowLeft");
check("barre d'outils : déplaçable au clavier (flèches)", Math.abs((await barreOutils.boundingBox()).x - (bornee.x - 10)) < 2);
await page.locator("[data-gd-poignee]").dblclick();
const retour = await barreOutils.boundingBox();
check("barre d'outils : double-clic sur la poignée → position par défaut à droite", Math.abs(retour.x - boiteBarre.x) < 2 && Math.abs(retour.y - boiteBarre.y) < 2);

// --- Mini-barre de recherche (loupe) : indépendante, sous la barre d'outils, même style ; barre flottante à sa gauche ---
check("barre au-dessus de la carte (D-GD-37) : ni recherche, ni Fond, ni Fournisseurs, ni « Carte non enregistrée / Enregistrer » ; ☰ reste",
  (await page.locator("header.gd-barre input, header.gd-barre select, header.gd-barre [data-gd-fond], header.gd-barre [data-gd-fournisseurs], header.gd-barre [data-gd-enregistrer], header.gd-barre [data-gd-etat-enregistrement]").count()) === 0 && (await page.locator("header.gd-barre [data-gd-menu]").count()) === 1 && !((await page.locator("header.gd-barre").textContent()) ?? "").includes("non enregistrée"));
const miniBarre = page.locator("[data-gd-barre-recherche]");
await page.waitForTimeout(300);
const loupe = page.locator("[data-gd-loupe]");
const boiteLoupe = await miniBarre.boundingBox();
const groupes = await barreOutils.locator(".gd-groupe-outils").evaluateAll((gs) => gs.map((g) => g.getBoundingClientRect()));
const ecartGroupes = Math.round(groupes[1].top - groupes[0].bottom);
const basBarre = groupes[groupes.length - 1].bottom;
// Place : sous la barre d'outils (même bord droit, écart des groupes) quand la carte est assez haute ; sinon, pour ne
// jamais chevaucher l'échelle ni les sources, à gauche du bas de la barre d'outils (même écart, bas alignés).
const dessous = Math.abs(boiteLoupe.y - basBarre - ecartGroupes) <= 1.5 && Math.abs(boiteLoupe.x + boiteLoupe.width - (retour.x + retour.width)) <= 1.5;
// À côté : bas alignés, ou remontée au-dessus de la ligne des sources quand elle est haute (contour d'arrivée, P1).
const aCote = Math.abs(retour.x - ecartGroupes - (boiteLoupe.x + boiteLoupe.width)) <= 1.5 && boiteLoupe.y + boiteLoupe.height <= basBarre + 1.5;
check("mini-barre : séparée de la barre d'outils (qui garde ses 18 outils et Colorgram), de haut en bas Loupe, Enregistrer, ≡ Navigation administrative, Fond (Plan et Satellite dans sa liste), Emplacements Projets, Site de projet, Champs et récits, sous elle (ou à côté de son bas si la carte est trop basse), à l'écart de ses groupes",
  (await barreOutils.locator("[data-gd-loupe]").count()) === 0 && (await miniBarre.locator("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")).join("|"))) === "Rechercher|Enregistrer|Navigation administrative|Fond de carte|Emplacements Projets|Site de projet|Champs et récits" && (dessous || aCote),
  `écart groupes ${ecartGroupes}, mini ${JSON.stringify(boiteLoupe)} bas barre=${basBarre} barre x=${retour.x}`);
const styles = await page.evaluate(() => { const s = (q) => { const c = getComputedStyle(document.querySelector(q)); return [c.backgroundColor, c.borderRadius, c.boxShadow].join(" | "); }; return [s("[data-gd-barre-outils] .gd-groupe-outils"), s("[data-gd-barre-recherche] .gd-groupe-outils")]; });
const tailles = await page.evaluate(() => [document.querySelector("[data-gd-barre-outil='zoom-plus']"), document.querySelector("[data-gd-loupe]")].map((b) => `${b.offsetWidth}x${b.offsetHeight}`));
check("mini-barre : même style que la barre d'outils (fond, coins, ombre, taille des boutons), loupe « Rechercher »", styles[0] === styles[1] && tailles[0] === tailles[1] && (await loupe.getAttribute("aria-label")) === "Rechercher" && ((await loupe.getAttribute("title")) ?? "").startsWith("Rechercher"), `${styles.join(" ≠ ")} ; ${tailles.join(" / ")}`);
const basDroite = await page.locator(".maplibregl-ctrl-bottom-right").boundingBox();
check("mini-barre : ne chevauche ni l'échelle ni les sources (bas à droite)", !basDroite || boiteLoupe.y + boiteLoupe.height <= basDroite.y);
// Enregistrer (disquette) : même action et même condition que le bouton Enregistrer de la barre au-dessus de la carte.
const miniEnregistrer = page.locator("[data-gd-mini-enregistrer]");
check("mini-barre : « Enregistrer » d'une carte jamais enregistrée porte la pastille « Carte non enregistrée » (D-GD-37)", !(await miniEnregistrer.isDisabled()) && (await miniEnregistrer.getAttribute("data-gd-etat-enregistrement")) === "nouvelle" && (await miniEnregistrer.locator("[data-gd-pastille-non-enregistree]").count()) === 1 && (await miniEnregistrer.getAttribute("title")) === "Carte non enregistrée");
await page.locator("[data-gd-mini-navigation]").click();
const filOuvertAvant = (await page.locator("[data-gd-navigation-flottante]").getAttribute("data-gd-navigation-ouverte")) === "oui";
await miniEnregistrer.click();
await page.locator("[data-gd-volet-ouvert='cartes'] [data-gd-nom-carte]").waitFor();
check("mini-barre (D-GD-38) : Enregistrer d'une carte jamais enregistrée ouvre la saisie du titre et referme le panneau ouvert (≡)", filOuvertAvant && (await page.locator("[data-gd-navigation-flottante]").getAttribute("data-gd-navigation-ouverte")) === "non" && (await page.locator("[data-gd-navigation-flottante]").isHidden()));
check("mini-barre : « Enregistrer » d'une carte jamais enregistrée ouvre Mes cartes pour la nommer (comme le bouton de la barre)", (await page.locator("[data-gd-formulaire-enregistrer='nouvelle']").count()) === 1);
await page.locator("[data-gd-volet-ouvert] .gd-ligne-titre").getByRole("button", { name: "Fermer" }).click();
// Plan / Satellite (D-GD-46, 28 novembre 2026) : plus de bouton à part dans la mini-barre ; Plan et Satellite se choisissent dans
// la liste « Fond de carte ». Alt+S bascule toujours ; sans clé MapTiler, il annonce la raison.
check("Plan / Satellite : aucun bouton à part dans la mini-barre (choix dans « Fond de carte »)", (await page.locator("[data-gd-mini-plan-satellite]").count()) === 0);
await page.locator("body").press("Alt+s");
await page.waitForTimeout(200);
check("Plan / Satellite : Alt+S sans fond satellite annonce la raison, le fond ne change pas", ((await page.locator("[data-geodata-page] p.sr-only[role='status']").textContent()) ?? "").includes("Vue satellite indisponible"));
// Fond de carte : liste flottante des mêmes fonds que le sélecteur, fond actif coché ; un clic applique et ferme.
const fondsEspace = await page.evaluate(async () => (await (await fetch("/geodata/api/espace")).json()).fonds.map((f) => f.libelle));
const miniFond = page.locator("[data-gd-mini-fond]");
await miniFond.click();
const listeFonds = page.locator("[data-gd-fonds-flottants]");
await listeFonds.waitFor();
const choixListe = await listeFonds.locator("button").evaluateAll((bs) => bs.map((b) => `${b.textContent.replace("✓", "")}|${b.disabled}`));
const boiteFonds = await listeFonds.boundingBox(), boiteMiniFond = await miniFond.boundingBox();
const fondDeDepart = await fondActif(page);
check("mini-barre : « Fond de carte » liste les fonds de l'espace (et ceux du navigateur), fond actif coché, à gauche de la mini-barre et alignée sur le bouton (vers le haut dans la moitié basse)",
  fondsEspace.every((l) => choixListe.some((c) => c.startsWith(`${l}|`))) && (await listeFonds.locator(`[data-gd-fond-choix='${fondDeDepart}']`).getAttribute("aria-pressed")) === "true" && boiteFonds.x + boiteFonds.width <= boiteMiniFond.x && (Math.abs(boiteFonds.y - boiteMiniFond.y) <= 1.5 || Math.abs(boiteFonds.y + boiteFonds.height - (boiteMiniFond.y + boiteMiniFond.height)) <= 1.5),
  `${choixListe.join(" ; ")} / espace : ${fondsEspace.join(" ; ")}`);
await page.keyboard.press("Escape");
check("mini-barre : Échap referme la liste des fonds", (await listeFonds.count()) === 0);
await miniFond.click();
// Un autre fond choisissable, s'il y en a un (PRJ-273 : lire l'attribut d'un bouton absent attendait 30 s son délai).
await listeFonds.waitFor();
const autresFonds = listeFonds.locator(`button:not(:disabled):not([aria-pressed='true'])`);
const autreFond = (await autresFonds.count()) ? await autresFonds.first().getAttribute("data-gd-fond-choix") : null;
if (autreFond) {
  await listeFonds.locator(`[data-gd-fond-choix='${autreFond}']`).click();
  check("mini-barre : un fond choisi dans la liste s'applique à la carte, et la liste se ferme", (await fondActif(page)) === autreFond && (await listeFonds.count()) === 0);
  await choisirFond(page, fondDeDepart);
} else {
  await listeFonds.locator(`[data-gd-fond-choix='${fondDeDepart}']`).click();
  check("mini-barre : un fond choisi dans la liste s'applique à la carte, et la liste se ferme", (await fondActif(page)) === fondDeDepart && (await listeFonds.count()) === 0);
}
await miniFond.click();
const canevasFonds = await page.locator(".maplibregl-canvas").boundingBox();
await page.mouse.click(canevasFonds.x + canevasFonds.width * 0.5, canevasFonds.y + canevasFonds.height - 80);
check("mini-barre : un clic sur la carte referme la liste des fonds", (await listeFonds.count()) === 0);
check("recherche : fermée par défaut", (await page.locator("[data-gd-recherche]").count()) === 0 && (await loupe.getAttribute("aria-expanded")) === "false");
await loupe.click();
const flottante = page.locator("[data-gd-recherche-flottante]");
await flottante.waitFor();
const boiteFlottante = await flottante.boundingBox();
check("recherche : la loupe ouvre la barre flottante à gauche de la mini-barre, alignée sur la loupe, curseur dans le champ",
  boiteFlottante.x + boiteFlottante.width <= boiteLoupe.x && Math.abs(boiteFlottante.y - boiteLoupe.y) <= 1.5 && (await page.evaluate(() => document.activeElement?.hasAttribute("data-gd-recherche"))) === true
  && (await page.locator("[data-gd-recherche]").getAttribute("placeholder")) === "Commune, région, code, ou lon … lat …" && (await flottante.getByRole("button", { name: "Rechercher" }).count()) === 1,
  `flottante ${JSON.stringify(boiteFlottante)} mini ${JSON.stringify(boiteLoupe)} focus ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))}`);
await page.locator("[data-gd-recherche]").fill("Unité synthétique B");
await page.keyboard.press("Escape");
check("recherche : Échap referme la barre, le focus revient à la loupe", (await flottante.count()) === 0 && (await page.evaluate(() => document.activeElement?.hasAttribute("data-gd-loupe"))) === true);
await loupe.click();
check("recherche : le texte saisi est conservé jusqu'à la prochaine ouverture", (await page.locator("[data-gd-recherche]").inputValue()) === "Unité synthétique B");
await loupe.click();
check("recherche : un nouvel appui sur la loupe referme la barre", (await flottante.count()) === 0);
await page.keyboard.press("Alt+r");
await flottante.waitFor();
check("recherche : Alt+R ouvre la barre (raccourci de la loupe)", (await flottante.count()) === 1);
await page.keyboard.press("Alt+r");
check("recherche : Alt+R depuis le champ la referme", (await flottante.count()) === 0);
await loupe.click();
await page.locator("[data-gd-recherche]").press("Enter");
await page.locator("[data-gd-resultat='002']").waitFor();
check("recherche : Entrée lance la même recherche (résultat par nom)", (await page.locator("[data-gd-resultat='002']").count()) === 1);
const canevasRecherche = await page.locator(".maplibregl-canvas").boundingBox();
await page.mouse.click(canevasRecherche.x + canevasRecherche.width * 0.5, canevasRecherche.y + canevasRecherche.height - 80);
await page.waitForTimeout(200);
check("recherche : un clic sur la carte referme la barre", (await flottante.count()) === 0, `${await flottante.count()} ; ${JSON.stringify(canevasRecherche)}`);
await (await outilBarre(page, "distance")).click();
await loupe.click();
check("recherche : la loupe reste utilisable avec un outil de mesure actif, sans le désactiver", (await flottante.count()) === 1 && (await page.locator("[data-gd-barre-outil='distance']").getAttribute("aria-pressed")) === "true");
await loupe.click();
await (await outilBarre(page, "distance")).click();
// La mini-barre suit la barre d'outils déplacée, puis revient avec elle.
await page.locator("[data-gd-poignee]").focus();
await page.keyboard.press("Shift+ArrowLeft");
await page.waitForTimeout(300);
const miniSuivie = await miniBarre.boundingBox();
const barreSuivie = await barreOutils.boundingBox();
const basSuivi = await barreOutils.locator(".gd-groupe-outils").last().evaluate((g) => g.getBoundingClientRect().bottom);
const suitDessous = Math.abs(miniSuivie.x + miniSuivie.width - (barreSuivie.x + barreSuivie.width)) <= 1.5 && Math.abs(miniSuivie.y - basSuivi - ecartGroupes) <= 1.5;
const suitACote = Math.abs(barreSuivie.x - ecartGroupes - (miniSuivie.x + miniSuivie.width)) <= 1.5 && miniSuivie.y + miniSuivie.height <= basSuivi + 1.5;
check("mini-barre : suit la barre d'outils quand elle est déplacée (dessous, ou à côté de son bas)", (suitDessous || suitACote) && Math.abs(barreSuivie.x - retour.x) > 5, `barre ${retour.x} → ${barreSuivie.x} ; mini ${boiteLoupe.x} → ${miniSuivie.x}`);
await page.locator("[data-gd-poignee]").dblclick();
await page.waitForTimeout(100);
check("carte : aucun contrôle de navigation MapLibre en double", (await page.locator(".maplibregl-ctrl-zoom-in").count()) === 0);
const zoomAvant = Number(await page.locator("main.gd-carte").getAttribute("data-gd-zoom"));
await page.locator("[data-gd-barre-outil='zoom-plus']").click();
await attendu(page.waitForFunction((z) => Number(document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom")) >= z + 0.9, zoomAvant, { timeout: 5000 }), "avant « carte : le bouton « Zoom avant » agit sur la carte (un cran) »");
const zoomApres = Number(await page.locator("main.gd-carte").getAttribute("data-gd-zoom"));
check("carte : le bouton « Zoom avant » agit sur la carte (un cran)", Math.abs(zoomApres - zoomAvant - 1) < 0.05, `${zoomAvant} → ${zoomApres}`);
await page.locator("[data-gd-barre-outil='zoom-moins']").click();
await page.locator("[data-gd-menu]").click();
const entreesMenu = (await page.locator("#gd-menu-liste button").allTextContents()).map((t) => t.trim());
check("menu hamburger : Données, Cartes (anciennement Mes cartes, D-GD-36), Études, Importer, Exporter", entreesMenu.join("|") === "Données|Cartes|Études|Importer|Exporter", entreesMenu.join("|"));
await page.locator("[data-gd-menu]").click();
check("bouton « Données » : le catalogue est ouvert sur la carte", (await page.locator("[data-gd-donnees]").getAttribute("aria-pressed")) === "true" && (await page.locator("[data-gd-catalogue]").count()) === 1);
await page.locator("[data-gd-donnees]").click();
check("bouton « Données » : referme le panneau (carte entière)", (await page.locator("[data-gd-panneau]").count()) === 0);
await page.locator("[data-gd-donnees]").click();

// --- Catalogue rangé par catégorie (D-GD-14) ---
const entetes = await page.locator("[data-gd-entete-categorie]").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-gd-entete-categorie")));
check("catalogue : sections par catégorie, repliées par défaut", entetes.includes("test") && (await page.locator("[data-gd-entete-categorie][aria-expanded='true']").count()) === 0, entetes.join(","));
check("catalogue : bascule Vecteurs / Imagerie", (await page.locator("[data-gd-type]").count()) === 2 && (await page.locator("[data-gd-type='vecteurs']").getAttribute("aria-pressed")) === "true");
await page.locator("[data-gd-entete-categorie='test']").click();

// --- Catalogue, couche, indicateur, légende (GEO 06) ---
const carteCatalogue = page.locator("[data-gd-couche-catalogue]").filter({ hasText: "Unités synthétiques (test)" });
await carteCatalogue.waitFor();
const idCoucheSynthetique = await carteCatalogue.getAttribute("data-gd-couche-catalogue");
check("catalogue : jeu synthétique signalé comme tel", (await carteCatalogue.locator(".gd-badge-alerte").textContent())?.includes("Jeu synthétique") === true);
await carteCatalogue.getByRole("button", { name: "Fiche de la couche" }).click();
const ficheVersion = carteCatalogue.locator("[data-gd-fiche-version]");
check("catalogue : fiche de version (licence, empreinte, droits par usage)", (await ficheVersion.textContent())?.includes("Empreinte SHA-256") === true && (await ficheVersion.locator(".gd-droits li").count()) === 8);
await carteCatalogue.locator("[data-gd-ajouter]").click();
check("catalogue : compte des couches actives de la catégorie (1/n)", /^1\/\d+$/.test(((await page.locator("[data-gd-entete-categorie='test'] .gd-compte").textContent()) ?? "").trim()));
await onglet(page, "couches");
const coucheActive = page.locator("[data-gd-couche-active]").first();
await coucheActive.waitFor();
const choixColoration = coucheActive.locator("[data-gd-coloration]");
const optionsColoration = await choixColoration.locator("option").evaluateAll((os) => os.map((o) => o.value));
check("coloration (D-GD-32) : la liste ne propose que « Couleur unie » et « Une couleur par entité », aucun indicateur, aucun groupe", optionsColoration.join(",") === ",__entites__" && (await coucheActive.locator("optgroup").count()) === 0, optionsColoration.join(","));
check("coloration : aucun endroit de l'onglet Couches ne permet de choisir un indicateur", (await page.locator("[data-gd-couche-active] [data-gd-indicateur], [data-gd-couche-active] [data-gd-arbre]").count()) === 0);
await onglet(page, "legende");
check("légende : couleur unie de la couche (aucune classe d'indicateur)", (await page.locator("[data-gd-legende] .gd-pastille").count()) === 1 && (await page.locator("[data-gd-legende] [data-classe]").count()) === 0);

// --- Libellés (lot C, D-GD-24) : bouton de la barre d'outils et Alt+L ; glyphes hébergés par Fadi ; points d'étiquette ---
const boutonLibelles = page.locator("[data-gd-barre-outil='etiquettes']");
check("libellés : bouton « Afficher les libellés (Alt+L) » dans la barre d'outils, non pressé", (await boutonLibelles.getAttribute("aria-label")) === "Afficher les libellés (Alt+L)" && (await boutonLibelles.getAttribute("aria-pressed")) === "false" && !(await boutonLibelles.isDisabled()));
// facultatif : réponse nulle jugée par le contrôle des glyphes, plus bas
const glyphes = page.waitForResponse((r) => r.url().includes("/geodata/glyphes/NotoSans-Regular/") && r.status() === 200, { timeout: 20_000 }).catch(() => null);
// facultatif : réponse nulle jugée par le contrôle des points d'étiquette, plus bas
const pointsEtiquette = page.waitForResponse((r) => /\/geodata\/api\/etiquettes\//.test(r.url()) && r.status() === 200, { timeout: 20_000 }).catch(() => null);
const policesTierces = [];
const surRequete = (r) => { if (/fonts|glyphs/i.test(r.url()) && !r.url().startsWith(new URL(page.url()).origin)) policesTierces.push(r.url()); };
page.on("request", surRequete);
await page.locator("body").press("Alt+l");
check("libellés : Alt+L les affiche (bouton pressé, case « Libellés » de la couche cochée)", (await boutonLibelles.getAttribute("aria-pressed")) === "true" && (await boutonLibelles.getAttribute("aria-label")) === "Masquer les libellés (Alt+L)");
const [repGlyphes, repPoints] = await Promise.all([glyphes, pointsEtiquette]);
check("libellés : glyphes servis par Fadi (/geodata/glyphes, 200), aucune police tierce", !!repGlyphes && policesTierces.length === 0, policesTierces.join(" "));
check("libellés : points d'étiquette lus seulement une fois les libellés affichés (/etiquettes, 200)", !!repPoints && (repPoints.headers()["content-type"] ?? "").includes("vector-tile"));
await page.waitForTimeout(800);
check("libellés : aucune erreur de carte", (await page.locator("[data-gd-erreur-carte]").count()) === 0);
await page.screenshot({ path: join(OUT, "01b-libelles.png") });
await onglet(page, "couches");
const caseLibelles = page.locator("[data-gd-couche-active]").first().locator("[data-gd-etiquettes]");
check("libellés : la case « Libellés (nom) » de la couche est cochée (le nom seul, jamais « nom + valeur »)", (await caseLibelles.isChecked()) && ((await caseLibelles.locator("xpath=..").textContent()) ?? "").trim() === "Libellés (nom)");
await caseLibelles.uncheck();
check("libellés : décochés sur la couche → bouton non pressé", (await boutonLibelles.getAttribute("aria-pressed")) === "false");
await (await outilBarre(page, "etiquettes")).click();
check("libellés : le bouton les rétablit", (await caseLibelles.isChecked()) && (await boutonLibelles.getAttribute("aria-pressed")) === "true");
await (await outilBarre(page, "etiquettes")).click();
check("libellés : le bouton les masque", !(await caseLibelles.isChecked()));
page.off("request", surRequete);
await onglet(page, "legende");

// --- Mini-carte de situation (lot G, D-GD-27) : Alt+M, bouton, emprise de la vue, clic qui recentre ---
const boutonMini = page.locator("[data-gd-barre-outil='mini-carte']");
const annonceGd = page.locator("[data-geodata-page] p.sr-only[role='status']");
check("mini-carte : masquée par défaut, bouton « Afficher la mini-carte de situation (Alt+M) »", (await page.locator("[data-gd-mini-carte]").count()) === 0 && (await boutonMini.getAttribute("aria-label")) === "Afficher la mini-carte de situation (Alt+M)");
await page.locator("body").press("Alt+m");
await page.locator("[data-gd-mini-carte] canvas").waitFor({ timeout: 15_000 });
check("mini-carte : Alt+M l'affiche (canevas, bouton pressé, annonce)", (await boutonMini.getAttribute("aria-pressed")) === "true" && ((await annonceGd.textContent()) ?? "").includes("Mini-carte affichée"));
const boiteMini = await page.locator("[data-gd-mini-carte]").boundingBox();
const boitePanneau = await page.locator("[data-gd-panneau]").boundingBox();
check("mini-carte : en bas de la carte, à droite du panneau ouvert (jamais dessous)", !!boiteMini && boiteMini.width >= 100 && (!boitePanneau || boiteMini.x >= boitePanneau.x + boitePanneau.width), JSON.stringify({ boiteMini, boitePanneau }));
await page.waitForTimeout(1000);
await page.screenshot({ path: join(OUT, "01d-mini-carte.png") });
// La personne a déjà zoomé : la première couche ajoutée ne recadre plus la carte (F9-010, X-263). Se rapprocher comme elle le
// ferait, pour que le recentrage et les quatre zooms arrière de la synthèse restent à l'échelle d'un pays.
for (let i = 0; i < 5; i++) {
  const avant = Number(await page.locator("main.gd-carte").getAttribute("data-gd-zoom"));
  await page.locator("[data-gd-barre-outil='zoom-plus']").click();
  await page.waitForFunction((z) => Number(document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom")) >= z + 0.9, avant, { timeout: 5_000 });
}
const cameraAvantMini = await cameraGeoData(page);
await page.locator("[data-gd-mini-carte]").click({ position: { x: 20, y: 20 } });
const recentrageMini = await page.waitForFunction(`(${LIRE_CAMERA}) && (${LIRE_CAMERA}) !== ${JSON.stringify(cameraAvantMini)}`);
await recentrageMini.dispose();
check("mini-carte : un clic ne provoque aucune erreur de carte", (await page.locator("[data-gd-erreur-carte]").count()) === 0);
await (await outilBarre(page, "mini-carte")).click();
check("mini-carte : le bouton la masque", (await page.locator("[data-gd-mini-carte]").count()) === 0 && (await boutonMini.getAttribute("aria-pressed")) === "false");
// --- Lecture de l'emprise (D-GD-40) : zoom affiché, synthèse de la vue (Alt+V), regroupement (Alt+G), adresse (Alt+K) ---
const zoomAffiche = ((await page.locator("[data-gd-zoom-affiche]").textContent()) ?? "").replace(/\s+/g, " ").trim();
check("emprise : zoom courant affiché en permanence sur la carte", /^Zoom \d+,\d$/.test(zoomAffiche), zoomAffiche);
const boutonSynthese = page.locator("[data-gd-barre-outil='synthese']");
check("emprise : bouton « Synthèse de la vue (Alt+V) », sa propre icône et son raccourci", (await boutonSynthese.getAttribute("aria-label")) === "Synthèse de la vue (Alt+V)" && (await boutonSynthese.getAttribute("aria-keyshortcuts")) === "Alt+V" && (await boutonSynthese.getAttribute("aria-pressed")) === "false");
const compteurP34 = page.locator(`[data-gd-synthese-couche='${idCoucheSynthetique}'] [data-gd-synthese-compte]`);
let zoomP34 = await page.locator("main.gd-carte").getAttribute("data-gd-zoom");
const repVue = await observerRelectureVue(page, idCoucheSynthetique, null, async () => {
  await page.locator("body").press("Alt+v");
  return zoomP34;
});
await attendu(compteurP34.waitFor({ timeout: 15_000 }), "avant « emprise : Alt+V ouvre la synthèse ; objets de la vue lus en base (/vue, 200) sur le total … »");
const compteVue = (await compteurP34.getAttribute("data-gd-synthese-compte").catch(() => null)) ?? "";
const [dansVue, totalVue] = compteVue.split("/").map(Number);
const vueInitialeP34 = repVue?.status() === 200 ? await repVue.json() : null;
check("emprise : Alt+V ouvre la synthèse ; objets de la vue lus en base (/vue, 200) sur le total de la couche", (await boutonSynthese.getAttribute("aria-pressed")) === "true" && totalVue > 0 && dansVue <= totalVue && vueInitialeP34?.total === totalVue && vueInitialeP34.codes?.length === dansVue, `${repVue?.status()} ${compteVue}`);
// État par couche (P3-4) : aucune unité dans la vue → « vide » ; relevé par le moteur quand la carte est au repos.
await page.waitForFunction((id) => (document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-etats-couches") ?? "")
  .split(/\s+/).includes(`${id}:vide`), idCoucheSynthetique, { timeout: 10_000 }).catch(() => undefined);
const etatsAvant = (await page.locator("[data-geodata-page]").getAttribute("data-gd-etats-couches")) ?? "";
check("état par couche (P3-4) : sans objet dans la vue, la couche est « vide »", dansVue !== 0 || etatsAvant.split(/\s+/).includes(`${idCoucheSynthetique}:vide`), etatsAvant);
// Vue élargie (zoom arrière) : toutes les unités du jeu synthétique sont dans la vue, relues en base.
await onglet(page, "couches");
const visibiliteP34 = page.locator(`[data-gd-couche-active='${idCoucheSynthetique}'] .gd-ligne-titre input[type=checkbox]`);
const dezoomerP34 = async () => {
  const zoomAttendu = (Number(zoomP34) - 1).toFixed(2);
  await page.locator("[data-gd-barre-outil='zoom-moins']").click();
  // data-gd-zoom est renseigné à la fin du mouvement par le moteur.
  const zoomAtteint = await page.waitForFunction((attendu) =>
    document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom") === attendu, zoomAttendu, { timeout: 5_000 });
  await zoomAtteint.dispose();
  zoomP34 = zoomAttendu;
  return zoomP34;
};
const vueP34 = (reponse) => reponse?.ok() ? { emprise: empriseDemandeeVue(reponse.url()), zoom: zoomP34 } : null;
const reponsesZoomP34 = [];
let derniereVueP34 = vueP34(repVue);
for (let i = 0; i < 3; i++) {
  const reponse = await observerRelectureVue(page, idCoucheSynthetique, derniereVueP34, dezoomerP34);
  reponsesZoomP34.push(reponse?.status());
  derniereVueP34 = vueP34(reponse) ?? derniereVueP34;
}
// L’état et la caméra arrivent par deux callbacks distincts. Le dernier zoom part sans ancien état de la couche.
await visibiliteP34.uncheck();
await attendreRetraitEtatCouche(page, idCoucheSynthetique);
await compteurP34.waitFor({ state: "detached", timeout: 10_000 });
const zoomFinalP34 = await dezoomerP34();
const reponseVueP34 = await observerRelectureVue(page, idCoucheSynthetique, derniereVueP34, async () => {
  await visibiliteP34.check();
  return zoomFinalP34;
});
const vueFinaleP34 = reponseVueP34?.status() === 200 ? await reponseVueP34.json() : null;
// L’API borne l’emprise demandée (±180°, ±85,05°) avant de la renvoyer : comparer à l’emprise bornée.
const empriseFinaleP34 = reponseVueP34 && empriseServieVue(empriseDemandeeVue(reponseVueP34.url()));
const empriseConfirmeeP34 = empriseFinaleP34?.every((coordonnee, i) => coordonnee === vueFinaleP34?.emprise?.[i]);
const compteObserveP34 = await page.waitForFunction(({ id, total }) => {
  const compte = document.querySelector(`[data-gd-synthese-couche='${id}'] [data-gd-synthese-compte]`)?.getAttribute("data-gd-synthese-compte");
  return compte === `${total}/${total}` && compte;
}, { id: idCoucheSynthetique, total: totalVue }, { timeout: 15_000 }).catch((erreur) => {
  if (erreur.name !== "TimeoutError") throw erreur;
  return null;
});
const compteFinalP34 = await compteObserveP34?.jsonValue();
await compteObserveP34?.dispose();
check("emprise : la synthèse est relue quand la vue change (vue élargie : toutes les unités dans la vue)",
  reponsesZoomP34.every((statut) => statut === 200) && empriseConfirmeeP34 && vueFinaleP34?.total === totalVue && vueFinaleP34.codes?.length === totalVue && compteFinalP34 === `${totalVue}/${totalVue}`,
  `${compteVue} → ${compteFinalP34}, réponses aux zooms ${reponsesZoomP34.map((statut) => statut ?? "absente").join("/")}, réponse finale ${reponseVueP34?.status() ?? "absente"}`);
let observationP34;
try {
  observationP34 = await attendreEtatCoucheAuZoom(page, idCoucheSynthetique, zoomFinalP34);
} catch (erreur) {
  if (erreur.name !== "TimeoutError") throw erreur;
}
const detailP34 = observationP34 ?? {
  zoom: await page.locator("main.gd-carte").getAttribute("data-gd-zoom"),
  etats: await page.locator("[data-geodata-page]").getAttribute("data-gd-etats-couches"),
};
check("état par couche (P3-4) : objets dans la vue → « ok », plus aucune couche « vide »", !!observationP34,
  `zoom ${detailP34.zoom} (attendu ${zoomFinalP34}), couche ${idCoucheSynthetique}, états ${detailP34.etats}`);
await onglet(page, "legende");
await page.screenshot({ path: join(OUT, "01e-synthese-vue.png") });
const boutonGrappes = page.locator("[data-gd-barre-outil='regrouper']");
check("emprise : « Regrouper les points (Alt+G) » désactivé sans couche de points visible", (await boutonGrappes.isDisabled()) && (await boutonGrappes.getAttribute("aria-keyshortcuts")) === "Alt+G");
await page.waitForTimeout(500);
const adresseVue = new URL(page.url());
const cameraVue = (await cameraGeoData(page)) ?? "";
check("emprise : les couches sont écrites dans l'adresse, sans position, ni adresse, ni clé", adresseSansPosition(page.url()) && (new URLSearchParams(adresseVue.hash.slice(1)).get("c") ?? "").includes("~") && !/https?:|key=|token=/i.test(adresseVue.hash), adresseVue.hash);
check("emprise : la session de l'onglet garde la caméra", /^-?[\d.]+,-?[\d.]+,[\d.]+,[\d.]+$/.test(cameraVue), cameraVue);
// Copie : « Sans la position » d'abord, la position seulement par un choix explicite. Le presse-papiers est lu à l'écriture.
await page.evaluate(() => { window.__copies = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__copies.push(t); } } }); });
await page.locator("body").press("Alt+k");
await page.locator("[data-gd-copier='sans']").click();
await page.locator("[data-gd-copier-resultat]", { hasText: "sans la position" }).waitFor();
await page.locator("[data-gd-copier='avec']").click();
await page.locator("[data-gd-copier-resultat]", { hasText: "avec la position" }).waitFor();
const [copieSans, copieAvec] = await page.evaluate(() => window.__copies);
check("emprise : Alt+K propose les deux copies ; seule « Avec la position » porte la caméra", adresseSansPosition(copieSans) && copieSans === adresseVue.toString() && new URLSearchParams(new URL(copieAvec).hash.slice(1)).get("v") === cameraVue, `${copieSans} / ${copieAvec}`);
await page.keyboard.press("Escape");
check("emprise : Échap referme le choix de copie", (await page.locator("[data-gd-copier-adresse]").count()) === 0);
const fragment = new URLSearchParams(new URL(copieAvec).hash.slice(1));
const pageLien = await page.context().newPage();
await pageLien.goto(copieAvec);
await pageLien.locator("[data-gd-zoom]").waitFor({ timeout: 20_000 });
await attendu(pageLien.waitForFunction((v) => document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom") === Number(v.split(",")[2]).toFixed(2), fragment.get("v") ?? "", { timeout: 15_000 }), "avant « emprise : l'adresse rouvre la même vue (couches dans l'ordre, zoom) »");
await onglet(pageLien, "couches");
const couchesLien = await pageLien.locator("[data-gd-couche-active]").evaluateAll((els) => els.map((e) => e.getAttribute("data-gd-couche-active")));
const couchesAdresse = (fragment.get("c") ?? "").split(",").map((k) => k.split("~")[0]).reverse();
check("emprise : l'adresse rouvre la même vue (couches dans l'ordre, zoom)", JSON.stringify(couchesLien) === JSON.stringify(couchesAdresse) && (await pageLien.locator("main.gd-carte").getAttribute("data-gd-zoom")) === Number((fragment.get("v") ?? "0,0,0").split(",")[2]).toFixed(2), `${couchesLien} / ${couchesAdresse}`);
check("emprise : le lien reçu avec une position se lit, puis l'adresse ne la porte plus", adresseSansPosition(pageLien.url()) && new URL(pageLien.url()).hash === adresseVue.hash, pageLien.url());
await pageLien.reload();
await attendu(pageLien.waitForFunction((z) => document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom") === z, Number(cameraVue.split(",")[2]).toFixed(2), { timeout: 15_000 }), "avant « emprise : rechargée, la page reprend la même caméra depuis la session »");
check("emprise : rechargée, la page reprend la même caméra depuis la session", (await cameraGeoData(pageLien)) === cameraVue, `${await cameraGeoData(pageLien)} / ${cameraVue}`);
// Un second lien collé dans la même page, puis « Précédent » et « Suivant » : la carte revient à la vue de chaque adresse, et la
// vue gardée de la première n'est pas remplacée par celle de la seconde (D-GD-61, point 2).
const zoomLien = (z) => pageLien.waitForFunction((v) => document.querySelector("main.gd-carte")?.getAttribute("data-gd-zoom") === v, Number(z).toFixed(2), { timeout: 15_000 }).then(() => true, () => false);
const [lonVue, latVue, zoomVue] = cameraVue.split(",").map(Number);
const secondeVue = [Number((lonVue + 0.5).toFixed(5)), latVue, Number((zoomVue - 1).toFixed(2)), 0].join(",");
const secondLien = new URLSearchParams(fragment);
secondLien.set("v", secondeVue);
await pageLien.evaluate((h) => { window.location.hash = h; }, secondLien.toString());
const secondeOuverte = await zoomLien(zoomVue - 1);
await pageLien.waitForTimeout(600);
await pageLien.goBack();
const premiereRevenue = await zoomLien(zoomVue);
await pageLien.waitForTimeout(600);
const cameraPrecedente = await cameraGeoData(pageLien);
check("emprise : « Précédent » dans la même page ramène la première vue, sans position dans l'adresse", secondeOuverte && premiereRevenue && cameraPrecedente === cameraVue && adresseSansPosition(pageLien.url()), `${cameraPrecedente} / ${cameraVue}`);
await pageLien.goForward();
const secondeRevenue = await zoomLien(zoomVue - 1);
await pageLien.waitForTimeout(600);
const cameraSuivante = await cameraGeoData(pageLien);
check("emprise : « Suivant » ramène la seconde", secondeRevenue && cameraSuivante === secondeVue, `${cameraSuivante} / ${secondeVue}`);
// Un lien qui porte une zone et un indicateur, puis « Précédent » : ni l'un ni l'autre ne restent sur la vue retrouvée.
await pageLien.route((u) => u.pathname === "/geodata/api/zones", async (r) => {
  const recu = await (await r.fetch()).json(), g = { type: "Polygon", coordinates: [[[lonVue, latVue], [lonVue + 0.01, latVue], [lonVue + 0.01, latVue + 0.01], [lonVue, latVue]]] };
  await r.fulfill({ json: { ...recu, zones: [...recu.zones, { id: "zone-lien", nature: "zone", etat: "active", crs: "EPSG:4326", nom: "Zone du lien", texte: "", geometrie: g, provenance: "dessin", provenanceDetail: null, revision: 1, aireM2: 1, avertissement: "" }] } });
});
await pageLien.reload();
await zoomLien(zoomVue - 1);
const lienZone = new URLSearchParams(secondLien);
lienZone.set("z", "zone-lien");
lienZone.set("i", JSON.stringify({ theme: null, famille: "essai", modalite: null, milieu: "ensemble", sexe: "ensemble" }));
lienZone.set("v", cameraVue);
await pageLien.evaluate((h) => { window.location.hash = h; }, lienZone.toString());
// Le lien est lu quand Fadi a retiré la position de l'adresse en gardant la zone et l'indicateur ; la carte va à sa vue.
const lienLu = await pageLien.waitForFunction(() => { const p = new URLSearchParams(location.hash.slice(1)); return !p.has("v") && p.has("z") && p.has("i"); }, null, { timeout: 15_000 }).then(() => true, () => false);
await zoomLien(zoomVue);
const filtresDe = () => { const p = new URLSearchParams(new URL(pageLien.url()).hash.slice(1)); return [p.has("z"), p.has("i")].join(); };
const filtresLien = filtresDe();
await pageLien.goBack();
// « Précédent » : attendre que l'adresse retrouvée ne porte plus ni zone ni indicateur (aucune attente fixe).
const t0Precedent = Date.now();
const filtresRetires = await pageLien.waitForFunction(() => { const p = new URLSearchParams(location.hash.slice(1)); return !p.has("z") && !p.has("i"); }, null, { timeout: 10_000 }).then(() => true, () => false);
check("emprise : « Précédent » retire la zone et l'indicateur du lien quitté", lienLu && filtresLien === "true,true" && filtresRetires && filtresDe() === "false,false",
  `${filtresLien} / ${filtresDe()} · lien lu ${lienLu} · ${filtresRetires ? `retirés en ${Date.now() - t0Precedent} ms` : "toujours là après 10 s"} · zoom ${await pageLien.locator("main.gd-carte").getAttribute("data-gd-zoom")}`);
await pageLien.close();
await page.locator("body").press("Alt+v");
check("emprise : Alt+V referme la synthèse", (await page.locator("[data-gd-synthese]").count()) === 0 && (await boutonSynthese.getAttribute("aria-pressed")) === "false");

// Impression directe : une carte non enregistrée n'est pas imprimée (mêmes droits que l'export).
await (await outilBarre(page, "imprimer")).click();
check("impression : carte non enregistrée → invitation à l'enregistrer (aucune fenêtre)", ((await annonceGd.textContent()) ?? "").includes("Enregistrez la carte pour l'imprimer"));

// --- Rubrique « Indicateurs » du catalogue (D-GD-31, D-GD-32) : choix dans le catalogue seulement ; valeur affichée en texte propre, jamais de coloration ---
await onglet(page, "couches");
check("catalogue : « Parcourir les indicateurs » n'est plus sur les cartes de couche", (await page.locator("[data-gd-couche-active] [data-gd-arbre]").count()) === 0);
await onglet(page, "catalogue");
check("catalogue : la rubrique « Indicateurs » est parmi les vecteurs", (await page.locator("[data-gd-entete-categorie='indicateurs']").count()) === 1);
const entetesCat = await page.locator("[data-gd-entete-categorie]").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-gd-entete-categorie")));
check("catalogue : la rubrique « Indicateurs » suit « Géologie » (ou ferme la liste quand « Géologie » est vide)", entetesCat.includes("geologie") ? entetesCat.indexOf("indicateurs") === entetesCat.indexOf("geologie") + 1 : entetesCat[entetesCat.length - 1] === "indicateurs", entetesCat.join(","));
await page.locator("[data-gd-entete-categorie='indicateurs']").click();
const arbre = page.locator("[data-gd-arbre='catalogue']");
await arbre.waitFor();
const rechercheArbre = arbre.locator("[data-gd-arbre-recherche]");
await rechercheArbre.fill("EFFECTIF synthetique");
const familleTrouvee = arbre.locator("[data-gd-arbre-famille='Effectif synthétique']");
check("rubrique Indicateurs : recherche sans accents ni casse, thème déplié, famille trouvée", (await familleTrouvee.isVisible()) && ((await arbre.locator("[data-gd-arbre-compte]").textContent()) ?? "").includes("1 famille trouvée"));
await rechercheArbre.fill("introuvable");
check("rubrique Indicateurs : recherche sans résultat annoncée", ((await arbre.locator("[data-gd-arbre-compte]").textContent()) ?? "").includes("Aucun indicateur ne correspond."));
await rechercheArbre.press("Escape");
check("rubrique Indicateurs : Échap vide la recherche", (await rechercheArbre.inputValue()) === "");
await rechercheArbre.fill("Effectif");
await familleTrouvee.click();
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-arbre='catalogue'] [data-gd-arbre-famille='Effectif synthétique']")?.getAttribute("aria-pressed") === "true", null, { timeout: 10_000 }), "avant « rubrique Indicateurs : la famille choisie est marquée active »");
check("rubrique Indicateurs : la famille choisie est marquée active", (await familleTrouvee.getAttribute("aria-pressed")) === "true");
await onglet(page, "couches");
const carteIndicateur = page.locator("[data-gd-couche-active]").first();
const caseIndicateur = carteIndicateur.locator("[data-gd-indicateur-affiche] input");
const caseNoms = carteIndicateur.locator("[data-gd-etiquettes]");
const valeursAffichees = async () => ((await page.locator("[data-geodata-page]").getAttribute("data-gd-valeurs-affichees")) ?? "").split(" ").filter(Boolean);
await attendu(page.waitForFunction(() => ((document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-valeurs-affichees")) ?? "") !== "", null, { timeout: 10_000 }), "avant « indicateur actif : case « Afficher l'indicateur — Effectif synthétique » cochée par … »");
check("indicateur actif : case « Afficher l'indicateur — Effectif synthétique » cochée par défaut, valeurs affichées sur la couche", (await caseIndicateur.isChecked()) && ((await carteIndicateur.locator("[data-gd-indicateur-affiche]").textContent()) ?? "").includes("Afficher l'indicateur — Effectif synthétique") && (await valeursAffichees()).length === 1);
check("indicateur actif : le style enregistré de la couche n'a pas changé (couleur unie)", (await carteIndicateur.locator("[data-gd-coloration]").inputValue()) === "");
// Coloration selon l'indicateur actif (D-GD-55) : cochée par défaut, légende des classes sur la carte ; décochée, légende retirée.
const caseCouleur = carteIndicateur.locator("[data-gd-indicateur-couleur] input");
await attendu(page.locator("[data-gd-legende-indicateur]").waitFor({ timeout: 10_000 }), "avant « coloration selon l'indicateur (D-GD-55) : case cochée, légende sur la carte avec le nom … »");
const legendeIndic = page.locator("[data-gd-legende-indicateur]");
check("coloration selon l'indicateur (D-GD-55) : case cochée, légende sur la carte avec le nom de l'indicateur et ses classes", (await caseCouleur.isChecked()) && ((await legendeIndic.textContent()) ?? "").includes("Effectif synthétique") && (await legendeIndic.locator(".gd-entree").count()) >= 2, ((await legendeIndic.textContent().catch(() => "")) ?? "").slice(0, 200));
check("coloration selon l'indicateur : la valeur absente est en gris dans la légende, jamais comptée comme zéro", ((await legendeIndic.textContent()) ?? "").includes("Valeur absente (1)"));
await caseCouleur.uncheck();
check("coloration selon l'indicateur : décochée, la légende disparaît", (await page.locator("[data-gd-legende-indicateur]").count()) === 0);
await caseCouleur.check();
check("coloration selon l'indicateur : recochée, la légende revient", (await page.locator("[data-gd-legende-indicateur]").count()) === 1);
await onglet(page, "legende");
check("coloration selon l'indicateur : l'onglet « Légende » donne les mêmes classes", (await page.locator("[data-gd-legende] [data-gd-legende-classes] .gd-entree").count()) === (await legendeIndic.locator(".gd-entree").count()));
// P9 (légende lue, L1-L4) : période, classification nommée, absences par motif, source et version, sur la carte ET dans l'onglet.
{
  const lire = async (racine) => ({
    periode: await racine.locator("[data-gd-legende-periode]").first().getAttribute("data-gd-legende-periode").catch(() => null),
    classification: await racine.locator("[data-gd-legende-classification]").first().getAttribute("data-gd-legende-classification").catch(() => null),
    motifs: await racine.locator("[data-gd-legende-motif]").count(),
    source: await racine.locator("[data-gd-legende-source] [data-gd-legende-version]").count(),
    hachure: await racine.locator("[data-gd-legende-classe='absente'] .gd-pastille").first().evaluate((e) => getComputedStyle(e).backgroundImage).catch(() => ""),
  });
  const surCarte = await lire(legendeIndic);
  const dansOnglet = await lire(page.locator("[data-gd-legende]"));
  check("P9 · légende lue : période, « Quantiles, n classes · Jaune à rouge », motif de l'absence, source et version (carte)", !!surCarte.periode && /^quantiles:\d+:jaune-rouge$/.test(surCarte.classification ?? "") && surCarte.motifs >= 1 && surCarte.source === 1, JSON.stringify(surCarte));
  check("P9 · onglet « Légende » complet comme la carte (source et version comprises)", JSON.stringify({ ...dansOnglet, hachure: "" }) === JSON.stringify({ ...surCarte, hachure: "" }), JSON.stringify(dansOnglet));
  check("P9 · pastille de la valeur absente hachurée (pas seulement grise)", surCarte.hachure.includes("repeating-linear-gradient"), surCarte.hachure.slice(0, 60));
  await page.addScriptTag({ path: AXE });
  const axeLegende = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-legende-indicateur]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
  check("P9 · axe-core sur la légende de l'indicateur : aucune violation, même « moderate » (D2)", axeLegende.length === 0, axeLegende.join(" ; "));
  await page.screenshot({ path: join(OUT, "p9-legende.png") });
}
// P10 (carto C2) : la valeur absente est hachurée sur la carte elle-même, pas seulement grise ; décochée, plus de hachures.
check("P10 · hachures de la valeur absente sur la carte (couche colorée)", ((await page.locator("[data-gd-moteur]").getAttribute("data-gd-hachures")) ?? "").trim().length > 0);
await onglet(page, "couches");
await caseCouleur.uncheck();
await page.waitForTimeout(300);
check("P10 · sans coloration, aucune hachure", ((await page.locator("[data-gd-moteur]").getAttribute("data-gd-hachures")) ?? "").trim() === "");
await caseCouleur.check();
await page.waitForTimeout(300);
// GWS-009 (D-GD-62) : section « Classes et couleurs », pliée ; carte, légende et réglage lisent les mêmes classes.
{
  const section = carteIndicateur.locator("[data-gd-classes]");
  const etat = () => section.getAttribute("data-gd-classes-etat");
  const classement = () => legendeIndic.locator("[data-gd-legende-classification]").getAttribute("data-gd-legende-classification");
  const pastilles = () => legendeIndic.locator("[data-gd-legende-classe]:not([data-gd-legende-classe='absente']) .gd-pastille").evaluateAll((ps) => ps.map((x) => getComputedStyle(x).backgroundColor));
  const effectifs = async () => (await section.locator(".gd-seuils .gd-discret").allTextContents()).map((t) => t.trim()).join("");
  const origine = await etat(), avant = await pastilles();
  check("classes et couleurs : section pliée par défaut, réglage d'origine", (await section.evaluate((e) => e.open)) === false && /^quantiles:\d+:jaune-rouge$/.test(origine ?? ""), origine);
  await section.locator("summary").click();
  await section.locator("[data-gd-methode]").selectOption("seuils-naturels");
  await section.locator("[data-gd-palette='verts']").check();
  while (await section.locator("[data-gd-classe-moins]").isEnabled()) await section.locator("[data-gd-classe-moins]").click();
  check("classes et couleurs : Jenks, 2 classes, verts ; la légende de la carte suit", (await etat()) === "seuils-naturels:2:verts" && (await classement()) === "seuils-naturels:2:verts" && (await pastilles()).length === 2, `${await etat()} ${await classement()}`);
  check("classes et couleurs : mêmes effectifs que la légende, absence comprise", (await effectifs()) === (await legendeIndic.locator(".gd-entree > .gd-discret").allTextContents()).map((t) => t.trim()).join(""), await effectifs());
  check("classes et couleurs : carte dite « non enregistrée »", (await page.locator("[data-gd-etat-enregistrement]").first().getAttribute("data-gd-etat-enregistrement")) !== "enregistree");
  const seuil = section.locator("[data-gd-seuil='0']");
  const lu = await seuil.inputValue();
  await seuil.fill("999999999999");
  await seuil.press("Enter");
  check("classes et couleurs : un seuil impossible est refusé avec ses bornes, la carte garde ses classes", /entre .+ et .+/.test((await section.locator("[data-gd-seuil-refuse]").textContent().catch(() => "")) ?? "") && (await etat()) === "seuils-naturels:2:verts" && (await seuil.getAttribute("aria-invalid")) === "true");
  const refus = section.locator("[data-gd-seuil-refuse]");
  const efface = async () => (await refus.count()) === 0 && (await seuil.inputValue()) === lu && (await seuil.getAttribute("aria-invalid")) === null;
  await section.locator("[data-gd-palette='violets']").check();
  // Le refus s'efface au rendu qui suit le geste : l'attendre, puis juger le champ.
  const attendreEfface = async () => { for (let i = 0; i < 50 && !(await efface()); i++) await page.waitForTimeout(100); };
  await attendreEfface();
  const parPalette = await efface();
  await seuil.fill("abc");
  await seuil.press("Enter");
  const attendu = await refus.count();
  await section.locator("[data-gd-classes-annuler]").click();
  await attendreEfface();
  check("classes et couleurs : un seuil refusé s'efface du champ avec son message (palette, Annuler)", parPalette && attendu === 1 && (await efface()) && (await etat()) === "seuils-naturels:2:verts", `${parPalette} ${attendu} ${await seuil.inputValue()} ${await etat()}`);
  await seuil.fill("abc");
  await seuil.press("Enter");
  await seuil.fill(lu);
  await seuil.press("Enter");
  check("classes et couleurs : le seuil en vigueur réécrit efface le refus sans changer la méthode", (await efface()) && (await etat()) === "seuils-naturels:2:verts", await etat());
  await section.locator("[data-gd-methode]").selectOption("manuel");
  check("classes et couleurs : seuils manuels repris sans changer la carte", (await etat()) === "manuel:2:verts" && (await classement()) === "manuel:2:verts");
  await section.locator("[data-gd-couleur-classe='0']").fill("#123456");
  const main = await pastilles();
  await section.locator("[data-gd-couleur-classe='0']").fill("#654321");
  await section.locator("[data-gd-classes-annuler]").click();
  check("classes et couleurs : deux couleurs choisies l'une après l'autre, deux pas d'Annuler", (await pastilles())[0] === main[0], JSON.stringify(await pastilles()));
  await section.locator("[data-gd-palette='bleus']").check();
  const bleus = await pastilles();
  await section.locator("[data-gd-classes-annuler]").click();
  check("classes et couleurs : une palette remplace la couleur choisie à la main, un seul Annuler la ramène", main[0] === "rgb(18, 52, 86)" && bleus[0] !== main[0] && JSON.stringify(await pastilles()) === JSON.stringify(main), JSON.stringify({ main, bleus }));
  await page.addScriptTag({ path: AXE });
  const axeClasses = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-classes]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
  check("classes et couleurs : axe-core, aucune violation", axeClasses.length === 0, axeClasses.join(" ; "));
  await page.screenshot({ path: join(OUT, "gws009-classes.png") });
  await section.locator("[data-gd-classes-origine]").click();
  check("classes et couleurs : retour aux réglages d'origine, à l'identique", (await etat()) === origine && JSON.stringify(await pastilles()) === JSON.stringify(avant));
  await section.locator("summary").click();
}
// X-404 : la même légende, les mêmes seuils et les mêmes étiquettes, écrits à l'anglaise sur un écran en anglais.
{
  const en = await page.context().newPage();
  await en.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  await en.goto(`${BASE}/geodata`);
  await en.locator("[data-geodata-page]").waitFor();
  const onglet = async (n) => {
    const bouton = en.locator(`[data-gd-onglet='${n}']`);
    if (!(await bouton.isVisible())) await en.locator("[data-gd-panneau-couches],[data-gd-donnees]").first().click();
    await bouton.click();
  };
  await onglet("catalogue");
  await en.locator("[data-gd-entete-categorie='test']").click();
  await en.locator("[data-gd-couche-catalogue]").filter({ hasText: "Unités synthétiques (test)" }).locator("[data-gd-ajouter]").click();
  await en.locator("[data-gd-entete-categorie='indicateurs']").click();
  await en.locator("[data-gd-arbre='catalogue'] [data-gd-arbre-recherche]").fill("Effectif");
  await en.locator("[data-gd-arbre-famille='Effectif synthétique']").click();
  await onglet("couches");
  const section = en.locator("[data-gd-classes]").first();
  await section.locator("> summary").click();
  await section.locator("[data-gd-methode]").selectOption("manuel");
  const seuil = section.locator("[data-gd-seuil='0']");
  await seuil.fill("6.5");
  await seuil.press("Enter");
  const legende = en.locator("[data-gd-legende-indicateur]").first();
  await attendu(legende.getByText("6.50").first().waitFor({ timeout: 10_000 }), "légende : seuil anglais affiché à 6.50");
  const lue = (await legende.locator(".gd-entree").allTextContents()).join(" | ");
  check("anglais : légende et champ de seuil au point décimal, sans virgule décimale", (await seuil.inputValue()) === "6.50" && /< 6\.50 /.test(lue) && !/\d,\d{1,2}(?!\d)/.test(lue), `${await seuil.inputValue()} ; ${lue}`);
  await seuil.fill("999,999,999");
  await seuil.press("Enter");
  const refus = (await section.locator("[data-gd-seuil-refuse]").textContent().catch(() => "")) ?? "";
  check("anglais : « 999,999,999 » lu avec ses milliers, refus aux bornes écrites à l'anglaise", /\d\.\d\d and \d+\.\d\d/.test(refus), refus);
  await en.close();
  await page.evaluate(() => localStorage.setItem("fadi.langue", "fr"));
}
// P13 (UX-6) : « Que sait-on d'ici ? » (Alt+Q) — rubriques lues en base, valeur avec provenance ou « non évaluée » motivée.
// Le focus est sur une case à cocher du panneau (champ de saisie : raccourcis coupés) : il est rendu au corps de la page.
await page.evaluate(() => document.activeElement?.blur());
await page.locator("body").press("Alt+q");
await attendu(page.locator("[data-gd-site='ok']").waitFor({ timeout: 20_000 }), "avant « P13 · Alt+Q ouvre le volet « Site » et lit sept rubriques, chacune évaluée ou non évaluée »");
{
  const rubriques = await page.locator("[data-gd-site-rubrique]").evaluateAll((rs) => rs.map((r) => `${r.getAttribute("data-gd-site-rubrique")}:${r.getAttribute("data-gd-site-etat")}`));
  check("P13 · Alt+Q ouvre le volet « Site » et lit sept rubriques, chacune évaluée ou non évaluée", (await page.locator("[data-gd-volet-ouvert='site']").count()) === 1 && rubriques.length === 7 && rubriques.every((r) => /:(evaluee|non-evaluee)$/.test(r)), rubriques.join(" "));
  check("P13 · parcelle et urbanisme : « Non évalué, source à qualifier », jamais une valeur", (await page.locator("[data-gd-site-rubrique='parcelle'] [data-gd-site-motif='source-a-qualifier']").count()) === 1);
  const nonEvaluees = await page.locator("[data-gd-site-etat='non-evaluee'] [data-gd-site-motif]").allTextContents();
  check("P13 · une rubrique non évaluée dit son motif (aucun « 0 », aucun « — » seul)", nonEvaluees.length > 0 && nonEvaluees.every((t) => t.trim().length > 3 && t.trim() !== "0"), nonEvaluees.join(" | ").slice(0, 200));
  check("P13 · signes du lieu sur la carte (repère et cercle), hors composition", (await page.locator("[data-gd-moteur]").getAttribute("data-gd-site-signes")) === "1");
  await page.addScriptTag({ path: AXE });
  const axeSite = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-site]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
  check("P13 · axe-core sur le volet « Site » : aucune violation, même « moderate » (D2)", axeSite.length === 0, axeSite.join(" ; "));
  // Lieu saisi dans le territoire synthétique : les unités qui le contiennent sont lues en base, avec leurs indicateurs.
  // Province synthétique 1001 (de -8 à -7,8 ; de 31,2 à 31,6), dans la région 1.
  await ouvrirLireLieu(page);
  await page.locator("[data-gd-site-lon]").fill("-7.9");
  await page.locator("[data-gd-site-lat]").fill("31.4");
  await page.locator("[data-gd-site-coordonnees] button[type='submit']").click();
  await attendu(page.waitForFunction(() => document.querySelector("[data-gd-site]")?.getAttribute("data-gd-site") === "ok" && document.querySelector("[data-gd-site-lieu]")?.textContent?.includes("31.4"), null, { timeout: 20_000 }), "avant « P13 · lieu saisi dans le territoire : unités lues en base (évaluées), chaque rubrique dite »");
  const etatUnites = await page.locator("[data-gd-site-rubrique='unites']").getAttribute("data-gd-site-etat");
  check("P13 · lieu saisi dans le territoire : unités lues en base (évaluées), chaque rubrique dite", etatUnites === "evaluee" && (await page.locator("[data-gd-site-rubrique]").count()) === 7, `unités : ${etatUnites}`);
  await page.screenshot({ path: join(OUT, "p13-site.png") });
  // P14 : référence du site — renvoi aux versions lues (empreinte), aucune valeur, aucun champ d'un autre module.
  await page.locator("[data-gd-site-copier-reference]").click();
  await attendu(page.locator("[data-gd-site-copie]").waitFor({ timeout: 5000 }), "avant « P14 · référence du site : format, empreinte SHA-256, versions avec leur empreinte, … »");
  const ref = await page.evaluate(() => window.__referenceSite ?? null);
  const texteRef = JSON.stringify(ref ?? {});
  check("P14 · référence du site : format, empreinte SHA-256, versions avec leur empreinte, exclusions motivées", ref?.format === "geodata.reference-site/1" && /^[0-9a-f]{64}$/.test(ref?.empreinte ?? "") && ref.lectures.every((l) => /^[0-9a-f]{64}$/.test(l.empreinteVersion)) && ref.exclusions.every((x) => x.motif.length > 0), texteRef.slice(0, 200));
  check("P14 · la référence ne contient aucune valeur ni le mot « projet »", !/"(nombre|altitude|valeur)"/.test(texteRef) && !/proj/i.test(texteRef));
  await page.locator("body").press("Alt+q");
  check("P13 · Alt+Q referme le volet ; les signes du lieu disparaissent", (await page.locator("[data-gd-volet-ouvert='site']").count()) === 0 && !(await page.locator("[data-gd-moteur]").getAttribute("data-gd-site-signes")));
}
await onglet(page, "couches");
// Les quatre combinaisons nom / valeur : deux cases sans aucun lien entre elles.
check("nom / valeur : état de départ — noms masqués, valeurs affichées", !(await caseNoms.isChecked()) && (await caseIndicateur.isChecked()));
await caseNoms.check();
check("nom / valeur : les deux textes (cocher « Libellés » ne touche pas l'indicateur)", (await caseNoms.isChecked()) && (await caseIndicateur.isChecked()) && (await valeursAffichees()).length === 1);
await caseIndicateur.uncheck();
check("nom / valeur : nom seul (décocher l'indicateur masque ses valeurs, les libellés restent, l'indicateur reste mémorisé)", (await caseNoms.isChecked()) && !(await caseIndicateur.isChecked()) && (await valeursAffichees()).length === 0 && ((await carteIndicateur.locator("[data-gd-indicateur-affiche]").textContent()) ?? "").includes("Effectif synthétique"));
await caseNoms.uncheck();
check("nom / valeur : aucun texte (décocher « Libellés » ne recoche pas l'indicateur)", !(await caseNoms.isChecked()) && !(await caseIndicateur.isChecked()) && (await valeursAffichees()).length === 0);
await caseIndicateur.check();
check("nom / valeur : valeur seule (recocher l'indicateur n'affiche pas les noms)", !(await caseNoms.isChecked()) && (await caseIndicateur.isChecked()) && (await valeursAffichees()).length === 1);
await page.waitForTimeout(800);
check("indicateur actif : aucune erreur de carte avec les valeurs affichées", (await page.locator("[data-gd-erreur-carte]").count()) === 0);
await page.screenshot({ path: join(OUT, "01c-valeurs-indicateur.png") });
// Synthèse de la vue avec l'indicateur actif (D-GD-40) : valeurs 0, 12, absente, 45, 0, 7 → 5 évaluées (0 compris),
// min 0, moyenne simple 12,8, max 45, 1 non évaluée (jamais comptée comme zéro).
for (let i = 0; i < 2; i++) { await page.locator("[data-gd-barre-outil='zoom-moins']").click(); await page.waitForTimeout(350); }
await page.locator("body").press("Alt+v");
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-synthese-compte]")?.getAttribute("data-gd-synthese-compte") === "6/6" && !!document.querySelector("[data-gd-synthese-moyenne]"), null, { timeout: 15_000 }), "avant « synthèse de la vue : min, moyenne simple et max de l'indicateur actif sur les entités … »");
const statsVue = ((await page.locator("[data-gd-synthese-indicateur]").first().textContent().catch(() => "")) ?? "").replace(/\s+/g, " ");
check("synthèse de la vue : min, moyenne simple et max de l'indicateur actif sur les entités évaluées ; l'absence est « non évaluée », jamais zéro",
  (await page.locator("[data-gd-synthese-non-evaluees]").first().textContent().catch(() => "")) === "1" && ((await page.locator("[data-gd-synthese-moyenne]").first().textContent().catch(() => "")) ?? "").includes("12,8") && statsVue.includes("Effectif synthétique") && /Max\s*45/.test(statsVue) && /Min\s*0/.test(statsVue), statsVue);
await page.screenshot({ path: join(OUT, "01f-synthese-indicateur.png") });
await page.locator("body").press("Alt+v");
// Couche retirée puis rechargée : elle repart comme une couche nouvelle et reçoit l'indicateur actif (case cochée).
await carteIndicateur.getByRole("button", { name: "Retirer", exact: true }).click();
await onglet(page, "catalogue");
if (!(await carteCatalogue.isVisible())) await page.locator("[data-gd-entete-categorie='test']").click();
await carteCatalogue.locator("[data-gd-ajouter]").click();
await onglet(page, "couches");
await attendu(page.waitForFunction(() => ((document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-valeurs-affichees")) ?? "") !== "", null, { timeout: 10_000 }), "avant « indicateur actif : une couche retirée puis rechargée le reçoit à nouveau, case cochée »");
check("indicateur actif : une couche retirée puis rechargée le reçoit à nouveau, case cochée", (await caseIndicateur.isChecked()) && (await valeursAffichees()).length === 1);
await onglet(page, "legende");

// Recherche : coordonnées étiquetées, paire nue refusée, unité par code à zéro initial.
await ouvrirRecherche(page);
const recherche = page.locator("[data-gd-recherche]");
await recherche.fill("33.5, -7.6");
await recherche.press("Enter");
await page.locator(".gd-resultats").waitFor();
check("recherche : une paire de nombres sans étiquette est refusée (aucun ordre deviné)", ((await page.locator(".gd-resultats").textContent()) ?? "").includes("précisez « lon … lat … »"));
await recherche.fill("003");
await recherche.press("Enter");
await page.locator("[data-gd-resultat='003']").click();
const fiche = page.locator("[data-gd-fiche='003']");
await fiche.waitFor();
const valeurAbsente = fiche.locator("[data-gd-valeur][data-absente]");
check("GEO 06 · fiche : « Valeur absente — Valeur couverte par le secret statistique », jamais 0", ((await valeurAbsente.textContent()) ?? "").includes("Valeur absente — Valeur couverte par le secret statistique"));
await page.screenshot({ path: join(OUT, "01-carte-thematique.png") });

// Une couleur par entité : six unités → six couleurs distinctes en légende, puis retour à la couleur unie.
await onglet(page, "couches");
await page.locator("[data-gd-couche-active]").first().locator("[data-gd-coloration]").selectOption("__entites__");
await onglet(page, "legende");
const entites = page.locator("[data-gd-legende] [data-gd-entite]");
await entites.first().waitFor();
const pastilles = await entites.locator(".gd-pastille").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
check("une couleur par entité : six unités, six couleurs distinctes en légende", (await entites.count()) === 6 && new Set(pastilles).size === 6, `${await entites.count()} / ${new Set(pastilles).size}`);
await onglet(page, "couches");
await page.locator("[data-gd-couche-active]").first().locator("[data-gd-coloration]").selectOption("");

// Table : zéro affiché 0, absence affichée « Valeur absente ».
await onglet(page, "couches");
await page.locator("[data-gd-couche-active]").first().getByRole("button", { name: "Table" }).click();
const table = page.locator("[data-gd-table]");
await table.locator("[data-gd-ligne='001']").waitFor();
const ligne1 = await table.locator("[data-gd-ligne='001'] td").allTextContents();
const ligne3 = await table.locator("[data-gd-ligne='003'] td").allTextContents();
check("GEO 06 · table : zéro reste « 0 » et l'absence reste « Valeur absente »", ligne1.includes("0") && ligne3.some((t) => t.startsWith("Valeur absente")), `${ligne1.join("|")} / ${ligne3.join("|")}`);
await table.getByRole("button", { name: "Fermer la table" }).click();

// --- GEO 05 : enregistrer, se reconnecter, retrouver la composition ---
await page.locator("[data-gd-mini-enregistrer]").click();
await page.locator("[data-gd-nom-carte]").fill("Carte de recette");
await page.locator("[data-gd-enregistrer-sous]").click();
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
check("GEO 05 · carte enregistrée (état « Enregistrée »)", true);
const compositionAvant = await page.evaluate(async () => { const r = await fetch("/geodata/api/cartes"); const l = await r.json(); const c = await (await fetch(`/geodata/api/cartes/${l.cartes[0].id}`)).json(); return c; });
await page.context().clearCookies();
await connecter(page, alice);
await page.goto(`${BASE}/geodata`);
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor({ timeout: 20_000 });
const compositionApres = await page.evaluate(async (id) => (await (await fetch(`/geodata/api/cartes/${id}`)).json()).composition, compositionAvant.id);
check("GEO 05 · après reconnexion : la dernière carte se rouvre, composition, versions et seuils identiques", JSON.stringify(compositionApres) === JSON.stringify(compositionAvant.composition));
check("GEO 05 · la coloration enregistrée est un mode de style (couleur unie), jamais une classe d'indicateur", compositionApres.couches[0]?.style?.mode === "simple" && !JSON.stringify(compositionApres).includes("thematique"));

// --- GEO 13 : deux onglets ---
const onglet2 = await contexte.newPage();
await onglet2.goto(`${BASE}/geodata`);
await onglet2.locator("[data-gd-etat-enregistrement='enregistree']").waitFor({ timeout: 20_000 });
await onglet(page, "couches");
await page.locator("[data-gd-couche-active] input[type='range']").first().fill("40");
await page.locator("[data-gd-mini-enregistrer]").click();
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
await onglet(onglet2, "couches");
await onglet2.locator("[data-gd-couche-active] input[type='range']").first().fill("90");
await onglet2.locator("[data-gd-mini-enregistrer]").click();
await onglet2.locator("[data-gd-conflit]").waitFor();
check("GEO 13 · second onglet : enregistrement périmé refusé, conflit visible", (await onglet2.locator("[data-gd-etat-enregistrement='conflit']").count()) === 1);
await onglet2.locator("[data-gd-copie-conflit]").click();
await onglet2.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
const cartes = await page.evaluate(async () => (await (await fetch("/geodata/api/cartes")).json()).cartes.map((c) => c.nom));
check("GEO 13 · « ma version » enregistrée comme copie, l'original intact", cartes.some((n) => n.endsWith("(ma version)")) && cartes.includes("Carte de recette"), cartes.join(", "));
await onglet2.close();
await page.goto(`${BASE}/geodata`);
await page.locator("[data-gd-etat-enregistrement]").waitFor();

// --- Menu ☰ « Cartes » et Collection (D-GD-36) ---
await menuCartes(page);
const structure = await page.locator("#gd-menu-cartes [data-gd-menu-groupe]").evaluateAll((gs) => gs.map((g) => `${g.querySelector("h3").textContent}: ${[...g.querySelectorAll("button")].map((b) => b.textContent.replace(" — bientôt", "")).join(", ")}`));
check("menu ☰ : rubrique « Cartes » (Mes cartes, Collection, Fournisseurs) avec leurs entrées",
  structure.join(" / ") === "Mes cartes: Nouveau, Ouvrir, Partager, Enregistrer, Enregistrer sous / Collection: Nouveau, Ouvrir, Enregistrer, Enregistrer sous, Exporter ou imprimer, Partager / Fournisseurs: Nouveau (ajouter un fournisseur), Gérer"
  && (await page.locator("[data-gd-menu-cartes]").textContent())?.trim() === "Cartes" && (await page.locator("#gd-menu-liste").getByText("Mes cartes", { exact: true }).count()) === 1, structure.join(" / "));
const partager = page.locator("[data-gd-menu-entree='mes-cartes:partager']");
check("menu ☰ : « Partager » attend une carte enregistrée, sans « bientôt »", (await partager.textContent()) === "Partager" && (await partager.isEnabled()) === ((await page.locator("[data-gd-etat-enregistrement]").getAttribute("data-gd-carte-nom")) !== ""));
check("menu ☰ : Collection › Enregistrer et Enregistrer sous désactivés sans collection ouverte", (await page.locator("[data-gd-menu-entree='collection:enregistrer']").isDisabled()) && (await page.locator("[data-gd-menu-entree='collection:enregistrer-sous']").isDisabled()));
const cartesAvant = await page.evaluate(async () => (await (await fetch("/geodata/api/cartes")).json()).cartes);
const carteA = cartesAvant.find((c) => c.nom === "Carte de recette"), carteB = cartesAvant.find((c) => c.nom.endsWith("(ma version)"));
await page.locator("[data-gd-menu-entree='collection:nouveau']").click();
await page.locator("[data-gd-collection-nouvelle] [data-gd-collection-titre-saisie]").fill("Atlas de recette");
await page.locator("[data-gd-collection-nouvelle] textarea").fill("Cartes de la recette GeoData");
await page.locator("[data-gd-collection-creer]").click();
const panneauCol = page.locator("[data-gd-collection-ouverte]");
await panneauCol.waitFor();
const idCollection = await panneauCol.getAttribute("data-gd-collection-ouverte");
check("collection : Nouveau crée une collection vide, ouverte, enregistrée", (await panneauCol.locator("[data-gd-collection-carte]").count()) === 0 && (await page.locator("[data-gd-collection-etat='enregistree']").count()) === 1 && (await page.locator("[data-gd-collection-titre]").inputValue()) === "Atlas de recette");
// Carte A affichée puis ajoutée ; enregistrée.
await volet(page, "cartes");
await page.locator(`[data-gd-ouvrir-carte='${carteA.id}']`).click();
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
await entreeMenu(page, "collection:ouvrir");
await page.locator(`[data-gd-collection-ouvrir='${idCollection}']`).click();
await panneauCol.waitFor();
await page.locator("[data-gd-collection-ajouter]").click();
check("collection : « Ajouter la carte affichée » ajoute la carte, collection marquée modifiée", (await panneauCol.locator(`[data-gd-collection-carte='${carteA.id}']`).count()) === 1 && (await page.locator("[data-gd-collection-etat='modifiee']").count()) === 1 && (await page.locator("[data-gd-collection-ajouter]").isDisabled()));
await page.locator("[data-gd-collection-enregistrer]").click();
await page.locator("[data-gd-collection-etat='enregistree']").waitFor();
// Carte B affichée, collection rouverte, B ajoutée puis montée ; enregistrement par le menu.
await volet(page, "cartes");
await page.locator(`[data-gd-ouvrir-carte='${carteB.id}']`).click();
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
await entreeMenu(page, "collection:ouvrir");
await page.locator(`[data-gd-collection-ouvrir='${idCollection}']`).click();
await panneauCol.waitFor();
await page.locator("[data-gd-collection-ajouter]").click();
await page.locator(`[data-gd-collection-monter='${carteB.id}']`).click();
const ordrePanneau = await panneauCol.locator("[data-gd-collection-carte]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-gd-collection-carte")));
check("collection : deux cartes, réordonnées par Monter", JSON.stringify(ordrePanneau) === JSON.stringify([carteB.id, carteA.id]));
await entreeMenu(page, "collection:enregistrer");
await page.locator("[data-gd-collection-etat='enregistree']").waitFor();
const enBase = await page.evaluate(async (id) => (await (await fetch(`/geodata/api/collections/${id}`)).json()), idCollection);
check("collection : Collection › Enregistrer (menu) enregistre titre, description, cartes et ordre", JSON.stringify(enBase.cartes.map((c) => c.id)) === JSON.stringify([carteB.id, carteA.id]) && enBase.description === "Cartes de la recette GeoData");
// Enregistrement lent : l'édition est bloquée jusqu'à la réponse (aucune modification faite entre-temps ne peut être écrasée).
await page.route("**/geodata/api/collections/*", async (r) => { if (r.request().method() === "PUT") await new Promise((ok) => setTimeout(ok, 1200)); await r.continue(); });
await page.locator("[data-gd-collection-titre]").fill("Atlas de recette");
await page.locator("[data-gd-collection-enregistrer]").click();
await page.waitForTimeout(300);
check("collection : pendant un enregistrement, titre, liste et menu sont bloqués", (await page.locator("[data-gd-collection-titre]").isDisabled()) && (await page.locator(`[data-gd-collection-retirer='${carteA.id}']`).isDisabled()) && (await page.locator("[data-gd-collection-ouverte]").getAttribute("aria-busy")) === "true");
await page.locator("[data-gd-collection-etat='enregistree']").waitFor();
await page.waitForFunction(() => document.querySelector("[data-gd-collection-ouverte]")?.getAttribute("aria-busy") === "false");
await page.unroute("**/geodata/api/collections/*");
// Enregistrer sous : copie avec les mêmes références.
await page.locator("[data-gd-collection-sous]").click();
await page.locator("[data-gd-collection-enregistrer-sous] [data-gd-collection-titre-saisie]").fill("Atlas de recette (copie)");
await page.locator("[data-gd-collection-valider-sous]").click();
await page.waitForFunction((id) => { const e = document.querySelector("[data-gd-collection-ouverte]"); return e && e.getAttribute("data-gd-collection-ouverte") !== id; }, idCollection);
const idCopie = await panneauCol.getAttribute("data-gd-collection-ouverte");
const copieBase = await page.evaluate(async (id) => (await (await fetch(`/geodata/api/collections/${id}`)).json()), idCopie);
check("collection : Enregistrer sous crée une copie (nouveau titre, mêmes cartes dans le même ordre)", copieBase.nom === "Atlas de recette (copie)" && JSON.stringify(copieBase.cartes.map((c) => c.id)) === JSON.stringify([carteB.id, carteA.id]), JSON.stringify({ nom: copieBase.nom, cartes: copieBase.cartes }));
// Rouvrir l'originale : tout est conservé ; un clic sur une carte l'ouvre.
await entreeMenu(page, "collection:ouvrir");
await page.locator(`[data-gd-collection-ouvrir='${idCollection}']`).click();
await page.waitForFunction((id) => document.querySelector("[data-gd-collection-ouverte]")?.getAttribute("data-gd-collection-ouverte") === id, idCollection);
const rouverte = await panneauCol.locator("[data-gd-collection-carte]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-gd-collection-carte")));
check("collection : rouverte, titre, description, cartes et ordre conservés", JSON.stringify(rouverte) === JSON.stringify([carteB.id, carteA.id]) && (await page.locator("[data-gd-collection-titre]").inputValue()) === "Atlas de recette" && (await page.locator("[data-gd-collection-description]").inputValue()) === "Cartes de la recette GeoData");
await page.locator(`[data-gd-collection-ouvrir-carte='${carteA.id}']`).click();
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-mini-enregistrer]")?.getAttribute("data-gd-carte-nom") === "Carte de recette", null, { timeout: 10_000 }), "avant « collection : un clic sur une carte de la liste l'ouvre »");
check("collection : un clic sur une carte de la liste l'ouvre", (await carteOuverte(page)) === "Carte de recette");
// Supprimer une collection laisse ses cartes intactes dans Mes cartes.
await page.locator("[data-gd-collection-supprimer]").click();
await page.locator("[data-gd-collection-confirmer-suppression]").click();
await page.locator("[data-gd-collection-liste]").waitFor();
const apresSuppression = await page.evaluate(async (id) => ({ statut: (await fetch(`/geodata/api/collections/${id}`)).status, cartes: (await (await fetch("/geodata/api/cartes")).json()).cartes.map((c) => c.id) }), idCollection);
check("collection : supprimée, ses cartes restent intactes dans Mes cartes", apresSuppression.statut === 404 && apresSuppression.cartes.includes(carteA.id) && apresSuppression.cartes.includes(carteB.id));
await volet(page, "cartes");
check("Mes cartes : les collections qui référencent la carte affichée sont indiquées", ((await page.locator("[data-gd-collections-de-carte]").textContent()) ?? "").includes("Atlas de recette (copie)"));
// Enregistrer depuis la mini-barre met à jour l'indicateur.
await onglet(page, "couches");
await page.locator("[data-gd-couche-active] input[type='range']").first().fill("55");
await page.locator("[data-gd-etat-enregistrement='non-enregistree']").waitFor();
check("mini-barre : pastille « Carte non enregistrée » après une modification", (await page.locator("[data-gd-mini-enregistrer] [data-gd-pastille-non-enregistree]").count()) === 1 && (await page.locator("[data-gd-mini-enregistrer]").getAttribute("title")) === "Carte non enregistrée");
await page.locator("[data-gd-mini-enregistrer]").click();
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
check("mini-barre : « Enregistrer » enregistre la carte affichée ; la pastille disparaît", (await page.locator("[data-gd-mini-enregistrer]").isDisabled()) && (await page.locator("[data-gd-mini-enregistrer] [data-gd-pastille-non-enregistree]").count()) === 0 && (await page.locator("[data-gd-mini-enregistrer]").getAttribute("title")) === "Enregistrer");
// Mes cartes › Enregistrer sous : nouvelle carte, l'originale ne change pas. La copie de collection est ouverte et la
// nouvelle carte y est ajoutée depuis Mes cartes : la collection ouverte est relue, son enregistrement ne perd rien.
await entreeMenu(page, "collection:ouvrir");
await page.locator(`[data-gd-collection-ouvrir='${idCopie}']`).click();
await page.waitForFunction((id) => document.querySelector("[data-gd-collection-ouverte]")?.getAttribute("data-gd-collection-ouverte") === id, idCopie);
await entreeMenu(page, "mes-cartes:enregistrer-sous");
const formSous = page.locator("[data-gd-formulaire-enregistrer='sous']");
await formSous.waitFor();
await formSous.locator("select").selectOption(idCopie);
await attendu(page.waitForFunction(() => (document.querySelector("[data-gd-formulaire-enregistrer='sous'] [data-gd-nom-carte]")?.value ?? "") !== "", null, { timeout: 5000 }), "avant « Mes cartes › Enregistrer sous : nom proposé « (copie) » »");
check("Mes cartes › Enregistrer sous : nom proposé « (copie) »", (await formSous.locator("[data-gd-nom-carte]").inputValue()) === "Carte de recette (copie)", `${await formSous.locator("[data-gd-nom-carte]").inputValue()} ; carte affichée ${await carteOuverte(page)}`);
await formSous.locator("[data-gd-nom-carte]").fill("Carte de recette bis");
await formSous.locator("[data-gd-enregistrer-sous]").click();
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-mini-enregistrer]")?.getAttribute("data-gd-carte-nom") === "Carte de recette bis", null, { timeout: 10_000 }), "avant « Mes cartes › Enregistrer sous : nouvelle carte ouverte, l'originale intacte »");
const nomsCartes = await page.evaluate(async () => (await (await fetch("/geodata/api/cartes")).json()).cartes.map((c) => c.nom));
check("Mes cartes › Enregistrer sous : nouvelle carte ouverte, l'originale intacte", nomsCartes.includes("Carte de recette bis") && nomsCartes.includes("Carte de recette"));
await entreeMenu(page, "collection:enregistrer");
const annonceCollection = page.locator("[data-geodata-page] > p.sr-only[role='status']");
await attendu(page.waitForFunction(() => /Collection enregistrée\.|modifiée depuis son ouverture/.test(document.querySelector("[data-geodata-page] > p.sr-only[role='status']")?.textContent ?? ""), null, { timeout: 10_000 }), "avant « collection : une carte ajoutée depuis Mes cartes pendant que la collection est ouverte … »");
const copieApres = await page.evaluate(async (id) => (await (await fetch(`/geodata/api/collections/${id}`)).json()), idCopie);
check("collection : une carte ajoutée depuis Mes cartes pendant que la collection est ouverte n'est pas perdue à son enregistrement (collection relue, aucun conflit)",
  copieApres.cartes.map((c) => c.nom).join("|") === "Carte de recette (ma version)|Carte de recette|Carte de recette bis" && (await annonceCollection.textContent()) === "Collection enregistrée.", `${copieApres.cartes.map((c) => c.nom).join("|")} ; ${await annonceCollection.textContent()}`);
// Fournisseurs › Nouveau : le formulaire d'ajout existant des Paramètres s'ouvre.
await entreeMenu(page, "fournisseurs:nouveau");
await page.waitForURL(/\/parametres#settings-fournisseurs-ajouter$/);
await page.locator("[data-fournisseur-formulaire]").waitFor();
check("menu ☰ : Fournisseurs › Nouveau ouvre le formulaire d'ajout des Paramètres", (await page.locator("[data-fournisseur-formulaire]").count()) === 1);
await page.goto(`${BASE}/geodata`);
await page.locator("[data-gd-etat-enregistrement]").waitFor();

// --- GEO 07 : import GeoJSON personnel ---
await volet(page, "import");
const projete = { type: "FeatureCollection", crs: { type: "name", properties: { name: "urn:ogc:def:crs:EPSG::26191" } }, features: [{ type: "Feature", properties: { nom: "x" }, geometry: { type: "Point", coordinates: [350000, 380000] } }] };
await page.locator("[data-gd-fichier]").setInputFiles({ name: "projete.geojson", mimeType: "application/geo+json", buffer: Buffer.from(JSON.stringify(projete)) });
await page.locator("[data-gd-rapport='rejete']").waitFor();
check("GEO 07 · GeoJSON projeté refusé avant traitement, motif affiché", ((await page.locator("[data-gd-rapport='rejete']").textContent()) ?? "").includes("non pris en charge"));
const secteur = { type: "FeatureCollection", features: [{ type: "Feature", properties: { nom: "Secteur importé" }, geometry: { type: "Polygon", coordinates: [[[-8.95, 30.05], [-8.6, 30.05], [-8.6, 30.3], [-8.95, 30.3], [-8.95, 30.05]]] } }] };
await page.locator("[data-gd-fichier]").setInputFiles({ name: "secteur.geojson", mimeType: "application/geo+json", buffer: Buffer.from(JSON.stringify(secteur)) });
await page.locator("[data-gd-rapport='valide']").waitFor();
await page.locator("[data-gd-titre-import]").fill("Mon secteur");
await page.locator("[data-gd-confirmer-import]").click();
await page.locator(".gd-succes").waitFor();
const coucheImportee = await page.evaluate(async () => (await (await fetch("/geodata/api/catalogue")).json()).couches.find((c) => c.titre === "Mon secteur"));
check("GEO 07 · import confirmé : couche privée versionnée", coucheImportee?.version?.privee === true);
// --- Pastilles de thème (D-GD-48) : catégories du catalogue sur la carte, badge, afficher / masquer un thème, Alt+T ---
// Liste déroulante sous « Thèmes » (29 novembre 2026) : fermée à l'ouverture de la page, repliée par un clic en dehors.
const basculeThemes = page.locator("[data-gd-pastilles-bascule]");
const ouvrirThemes = async () => { if ((await basculeThemes.getAttribute("aria-expanded")) !== "true") await basculeThemes.click(); };
await attendu(basculeThemes.waitFor({ timeout: 15_000 }), "avant « pastilles : liste des thèmes fermée à l'ouverture de la page »");
check("pastilles : liste des thèmes fermée à l'ouverture de la page", (await basculeThemes.getAttribute("aria-expanded")) === "false" && (await page.locator("[data-gd-pastille-theme]").count()) === 0);
await ouvrirThemes();
const pastilleImport = page.locator("[data-gd-pastille-theme]").filter({ hasText: "Mes données importées" });
await attendu(pastilleImport.waitFor({ timeout: 15_000 }), "avant « pastilles (D-GD-48) : un thème par catégorie du catalogue, dont « Mes données importées … »");
// L'import vient d'ajouter sa couche à la carte : le thème est affiché.
check("pastilles (D-GD-48) : un thème par catégorie du catalogue, dont « Mes données importées », affiché (couche importée sur la carte)", (await pastilleImport.count()) === 1 && (await pastilleImport.getAttribute("aria-pressed")) === "true");
check("pastilles : thèmes en liste verticale sous le bouton « Thèmes »", await page.evaluate(() => {
  const b = [...document.querySelectorAll("[data-gd-pastille-theme]")].map((e) => e.getBoundingClientRect());
  const t = document.querySelector("[data-gd-pastilles-bascule]")?.getBoundingClientRect();
  return !!t && b.length > 0 && b[0].top >= t.bottom && b.every((r, i) => i === 0 || r.top >= b[i - 1].bottom);
}));
const visibleDansCouches = async () => { await onglet(page, "couches"); const carteCouche = page.locator(`[data-gd-couche-active='${coucheImportee?.id}']`); return (await carteCouche.count()) ? carteCouche.locator("input[type=checkbox]").first().isChecked() : null; };
await pastilleImport.click();
await page.waitForTimeout(400);
check("pastilles : un clic masque le thème (couche gardée sur la carte, masquée), la liste reste ouverte", (await pastilleImport.getAttribute("aria-pressed")) === "false" && (await visibleDansCouches()) === false);
check("pastilles : un clic en dehors replie la liste", (await page.locator("[data-gd-pastille-theme]").count()) === 0 && (await basculeThemes.getAttribute("aria-expanded")) === "false");
await ouvrirThemes();
await pastilleImport.click();
await page.waitForTimeout(400);
check("pastilles : un second clic le réaffiche", (await pastilleImport.getAttribute("aria-pressed")) === "true" && (await visibleDansCouches()) === true);
await ouvrirThemes();
await page.locator("body").press("Alt+t");
check("pastilles : Alt+T replie la liste (bouton « Thèmes » seul)", (await page.locator("[data-gd-pastille-theme]").count()) === 0 && (await basculeThemes.getAttribute("aria-expanded")) === "false");
await page.locator("body").press("Alt+t");
check("pastilles : Alt+T la rouvre", (await page.locator("[data-gd-pastille-theme]").count()) > 0);
await page.keyboard.press("Escape");
check("pastilles : Échap replie la liste", (await page.locator("[data-gd-pastille-theme]").count()) === 0);

// G05 : filtrer l'ordre de composition par le groupe réel de la couche importée, sans toucher à la composition.
await onglet(page, "couches");
const filtreComposition = page.locator("[data-gd-groupe-composition]");
const couchesAvantG05 = await page.locator("[data-gd-couche-active]").evaluateAll((els) => els.map((e) => e.getAttribute("data-gd-couche-active")));
await filtreComposition.waitFor();
const groupeImporteG05 = await filtreComposition.getByRole("option", { name: /Mes données importées/ }).getAttribute("value");
await filtreComposition.selectOption(groupeImporteG05);
check("G05 · filtre d'un groupe réel : la couche importée reste visible avec sa version", await page.locator(`[data-gd-couche-active='${coucheImportee.id}'] [data-gd-version-composition]`).count() === 1);
await filtreComposition.selectOption("");
const couchesApresG05 = await page.locator("[data-gd-couche-active]").evaluateAll((els) => els.map((e) => e.getAttribute("data-gd-couche-active")));
check("G05 · quitter le groupe restaure l'ordre exact, sans écriture", JSON.stringify(couchesApresG05) === JSON.stringify(couchesAvantG05));

// --- Zone par coordonnées (clavier) et analyse (GEO 10 côté interface) ---
await volet(page, "etudes");
const sectionsEtudes = page.locator("[data-gd-section-etudes]");
check("Études : six sections, toutes pliées à l'ouverture, chacune avec son résumé", await sectionsEtudes.count() === 6
  && await page.locator("[data-gd-section-etudes][open]").count() === 0
  && (await sectionsEtudes.locator(":scope > summary .gd-discret").allTextContents()).every((t) => t.trim() !== ""));
await page.locator("[data-gd-zone-par-coordonnees] summary").click();
const champs = page.locator("[data-gd-zone-par-coordonnees] input");
await champs.nth(0).fill("-9");
await champs.nth(1).fill("30.05");
await champs.nth(2).fill("-8.7");
await champs.nth(3).fill("30.15");
await champs.nth(4).fill("Zone de recette");
await page.locator("[data-gd-zone-par-coordonnees] summary").click();
check("Études : pliée en cours de saisie, la section le dit", ((await page.locator("[data-gd-zone-par-coordonnees] summary").textContent()) ?? "").includes("Saisie en cours"));
await page.locator("[data-gd-zone-par-coordonnees] summary").click();
check("Études : la saisie est gardée au pliage", await champs.nth(0).inputValue() === "-9" && await champs.nth(4).inputValue() === "Zone de recette");
await page.locator("[data-gd-zone-par-coordonnees]").getByRole("button", { name: "Créer la zone" }).click();
const zone = page.locator("[data-gd-zone]").filter({ hasText: "Zone de recette" });
await zone.waitFor();
const ouvrirPlan = zone.getByText("Plan de situation 2D", { exact: true });
await ouvrirPlan.focus();
await page.keyboard.press("Enter");
const contourPlan = zone.locator("svg g[data-zone]");
await contourPlan.waitFor();
check("plan de situation : le tracé correspond à la zone enregistrée et à sa révision",
  await contourPlan.getAttribute("data-zone") === await zone.getAttribute("data-gd-zone")
  && Number(await contourPlan.getAttribute("data-revision")) > 0 && await contourPlan.locator("path").count() === 1);
await ouvrirPlan.click();
await page.locator('[data-gd-section-etudes="couche"] > summary').click();
await page.locator('[data-gd-section-etudes="couche"] select').selectOption({ label: "Unités synthétiques (test)" });
await zone.locator("[data-gd-analyser]").click();
await zone.getByRole("button", { name: "Voir les analyses" }).click();
check("Études : un lien vers une section l'ouvre et y mène", await page.waitForFunction(() => {
  const section = document.activeElement?.closest("[data-gd-section-etudes]");
  return section?.getAttribute("data-gd-section-etudes") === "analyses" && section.hasAttribute("open");
}, undefined, { timeout: 5000 }).then(() => true, () => false));
const analyse = page.locator("[data-gd-analyse]").first();
await analyse.waitFor();
check("analyse : superficie et unités intersectées, limites déclarées", /unités? intersectées?/.test((await analyse.textContent()) ?? "") && ((await analyse.textContent()) ?? "").includes("ni population"));
// --- Zone d'étude qui filtre (D-GD-41) : bouton des Études, puce sur la carte, table restreinte, adresse, Alt+Z ---
const boutonFiltreZone = zone.locator("[data-gd-filtrer-zone]");
check("zone qui filtre : bouton « Filtrer par cette zone » (Alt+Z) sur la zone d'étude", ((await boutonFiltreZone.textContent()) ?? "").trim() === "Filtrer par cette zone" && (await boutonFiltreZone.getAttribute("aria-keyshortcuts")) === "Alt+Z" && (await boutonFiltreZone.getAttribute("aria-pressed")) === "false");
await boutonFiltreZone.click();
const puceZone = page.locator("[data-gd-puce-zone]");
await attendu(puceZone.waitFor({ timeout: 10_000 }), "avant « zone qui filtre : puce « Zone d'étude : Zone de recette × » sur la carte, bouton pressé, … »");
await page.waitForTimeout(300);
check("zone qui filtre : puce « Zone d'étude : Zone de recette × » sur la carte, bouton pressé, zone dans l'adresse",
  ((await puceZone.textContent().catch(() => "")) ?? "").includes("Zone de recette") && (await boutonFiltreZone.getAttribute("aria-pressed")) === "true" && new URLSearchParams(new URL(page.url()).hash.slice(1)).get("z") === (await zone.getAttribute("data-gd-zone")), page.url());
await onglet(page, "couches");
await page.locator("[data-gd-couche-active]").filter({ hasText: "Unités synthétiques (test)" }).first().getByRole("button", { name: "Table" }).click();
await attendu(page.locator("[data-gd-table-zone]").waitFor({ timeout: 10_000 }), "avant « zone qui filtre : la table ne garde que les unités qui recoupent la zone (001, 002), et … »");
await attendu(page.waitForFunction(() => document.querySelectorAll("[data-gd-table] [data-gd-ligne]").length === 2, null, { timeout: 10_000 }), "avant « zone qui filtre : la table ne garde que les unités qui recoupent la zone (001, 002), et … »");
const lignesZone = await page.locator("[data-gd-table] [data-gd-ligne]").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-gd-ligne")).sort());
check("zone qui filtre : la table ne garde que les unités qui recoupent la zone (001, 002), et le dit", lignesZone.join(",") === "001,002" && (await page.locator("[data-gd-table-zone]").count()) === 1, lignesZone.join(","));
await page.screenshot({ path: join(OUT, "05b-zone-filtre.png") });
await page.locator("[data-gd-table]").getByRole("button", { name: "Fermer la table" }).click();
await page.locator("body").press("Alt+z");
check("zone qui filtre : Alt+Z retire le filtre (puce, adresse)", (await puceZone.count()) === 0 && !new URLSearchParams(new URL(page.url()).hash.slice(1)).has("z"));
await page.locator("body").press("Alt+z");
await attendu(puceZone.waitFor({ timeout: 5000 }), "avant « zone qui filtre : Alt+Z rétablit la dernière zone filtrée »");
check("zone qui filtre : Alt+Z rétablit la dernière zone filtrée", ((await puceZone.textContent().catch(() => "")) ?? "").includes("Zone de recette"));
await page.locator("[data-gd-retirer-zone]").click();
check("zone qui filtre : × de la puce retire le filtre", (await puceZone.count()) === 0);
await volet(page, "etudes");
// Mesure indicative au tracé.
// Outil choisi depuis la barre verticale ; le panneau Données est refermé pour dégager la carte.
if (await page.locator("[data-gd-panneau]").count()) await page.locator("[data-gd-fermer-panneau]").click();
await (await outilBarre(page, "distance")).click();
check("barre d'outils : « Mesurer une distance » active l'outil et ouvre Études", (await page.locator("[data-gd-barre-outil='distance']").getAttribute("aria-pressed")) === "true" && (await page.locator("[data-gd-outil='distance']").isChecked()));
const boite = await page.locator(".maplibregl-canvas").boundingBox();
await page.mouse.click(boite.x + boite.width * 0.4, boite.y + boite.height * 0.5);
await page.mouse.click(boite.x + boite.width * 0.6, boite.y + boite.height * 0.5);
await page.locator("[data-gd-mesure]").waitFor();
check("mesure indicative : distance affichée avec sa méthode", /Distance : .*(m|km)/.test((await page.locator("[data-gd-mesure]").textContent()) ?? "") && ((await page.locator("[data-gd-mesure]").textContent()) ?? "").includes("indicative"));
// P7 (UX-3) : voie clavier, carte active — Espace ajoute un sommet au centre, Retour arrière retire le dernier.
await page.locator("[data-gd-outil='navigation']").check();
await page.locator("[data-gd-outil='distance']").check();
const ecritsZones = [];
const noterZone = (r) => { if (r.method() === "POST" && /\/geodata\/api\/zones/.test(r.url())) ecritsZones.push(r.url()); };
page.on("request", noterZone);
await page.locator(".maplibregl-canvas").focus();
await page.keyboard.press("Space");
await page.keyboard.press("ArrowRight");
await page.waitForTimeout(700);
await page.keyboard.press("Space");
await attendu(page.locator("[data-gd-mesure]").waitFor({ timeout: 5000 }), "avant « P7 · voie clavier : Espace pose deux sommets au centre, la distance s'affiche »");
check("P7 · voie clavier : Espace pose deux sommets au centre, la distance s'affiche", /Distance : /.test((await page.locator("[data-gd-mesure]").textContent().catch(() => "")) ?? ""));
await page.keyboard.press("Backspace");
check("P7 · voie clavier : Retour arrière retire le dernier sommet (plus de mesure à un sommet)", (await page.locator("[data-gd-mesure]").count()) === 0 && ((await page.locator("[role='status'], [aria-live]").allTextContents()).join(" ")).includes("Dernier sommet retiré : 1."));
const repereG07 = page.locator("[data-gd-repere-saisie]");
for (const repere of ["cadastral", "local"]) {
  await repereG07.selectOption(repere);
  check(`G07 · repère ${repere} non qualifié : aucune conversion implicite`, await page.locator("[data-gd-repere-non-evalue]").isVisible() && await page.locator("[data-gd-saisie-valider]").count() === 0);
}
await repereG07.selectOption("geographic");
// Saisie de coordonnées : distance, surface et annotation sans souris ; aucune écriture avant « Enregistrer ».
await page.locator("[data-gd-saisie-points]").fill("-7.62 33.59\n-7.60 33.60");
await page.locator("[data-gd-saisie-valider]").click();
check("P7 · coordonnées : distance mesurée depuis deux points saisis", /Distance : /.test((await page.locator("[data-gd-mesure]").textContent().catch(() => "")) ?? ""));
await page.locator("[data-gd-saisie-points]").fill("-7.62 33.59");
await page.locator("[data-gd-saisie-valider]").click();
check("P7 · coordonnées : un seul point pour une distance est refusé, avec son motif", ((await page.locator("[data-gd-saisie-erreur]").textContent().catch(() => "")) ?? "").includes("au moins 2 points"));
await page.locator("[data-gd-outil='surface']").check();
await page.locator("[data-gd-saisie-points]").fill("-7.62 33.59\n-7.60 33.59\n-7.60 33.61");
await page.locator("[data-gd-saisie-valider]").click();
check("P7 · coordonnées : surface mesurée depuis trois points saisis", /Surface : /.test((await page.locator("[data-gd-mesure]").textContent().catch(() => "")) ?? ""));
await page.locator("[data-gd-outil='annotation']").check();
await page.locator("[data-gd-saisie-lon]").fill("-7.61");
await page.locator("[data-gd-saisie-lat]").fill("33.6");
await page.locator("[data-gd-saisie-valider]").click();
await attendu(page.locator("[data-gd-enregistrer-zone]").waitFor({ timeout: 5000 }), "avant « P7 · coordonnées : l'annotation saisie ouvre le formulaire d'enregistrement existant »");
check("P7 · coordonnées : l'annotation saisie ouvre le formulaire d'enregistrement existant", (await page.locator("[data-gd-enregistrer-zone]").count()) === 1);
await page.getByRole("button", { name: "Abandonner" }).click();
const tamponG07 = page.locator("[data-gd-tampon]");
await tamponG07.locator("summary").click();
await tamponG07.getByRole("button", { name: "Utiliser le centre de la carte" }).click();
await tamponG07.locator("[data-gd-tampon-rayon]").fill("250");
await tamponG07.locator("[data-gd-tampon-calculer]").click();
await page.locator("[data-gd-tampon-mesure='1']").waitFor();
check("G07 · tampon mesuré : résultat non enregistré et aperçu réel sur la carte", await tamponG07.locator("[data-gd-tampon-resultat]").isVisible() && ecritsZones.length === 0);
await tamponG07.getByRole("button", { name: "Retirer l’aperçu" }).click();
check("G07 · retirer l'aperçu laisse la composition intacte", await page.locator("[data-gd-tampon-mesure='1']").count() === 0);
check("P7 · coordonnées : mesures et annotation abandonnée n'écrivent rien en base", ecritsZones.length === 0, ecritsZones.join(", "));
page.off("request", noterZone);
await page.addScriptTag({ path: AXE });
const axeSaisie = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-saisie-coordonnees]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
check("P7 · axe-core sur la saisie de coordonnées : aucune violation, même « moderate » (D2)", axeSaisie.length === 0, axeSaisie.join(" ; "));
await page.screenshot({ path: join(OUT, "p7-saisie-coordonnees.png") });
await page.locator("[data-gd-outil='navigation']").check();

// --- GEO 09 : export autorisé (PNG + fiche) ---
await page.locator("[data-gd-mini-enregistrer]").click().catch(() => undefined);
await page.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
await volet(page, "export");
const echange = page.locator("[data-gd-echange-vectoriel]");
check("X-200 · échange vectoriel : chaque couche visible dit si elle est transmissible, ou pourquoi elle ne l'est pas",
  await echange.locator("[data-gd-echange-couche]").count() === await page.locator("[data-gd-source-visible]").count() && !/Indisponible/.test(await echange.innerText()));
{
  // Fiches illisibles : la couche est « Non évalué », jamais refusée à tort (page à part, même carte).
  const sansFiches = await page.context().newPage();
  await sansFiches.route((u) => /^\/geodata\/api\/(catalogue|couches\/[^/]+)$/.test(u.pathname), (r) => r.abort());
  await sansFiches.goto(page.url());
  await sansFiches.locator("[data-gd-menu]").waitFor();
  await volet(sansFiches, "export");
  const lignes = sansFiches.locator("[data-gd-echange-couche]");
  await lignes.first().waitFor();
  const etats = await lignes.evaluateAll((l) => l.map((x) => x.getAttribute("data-gd-echange-etat")));
  check("X-200 · fiche de couche illisible : « Non évalué », pas « Non transmissible »", etats.every((e) => e === "non-evalue"), etats.join(", "));
  await sansFiches.close();
}
const telechargement = page.waitForEvent("download", { timeout: 30_000 });
await page.locator("[data-gd-exporter]").click();
const png = await telechargement;
const cheminPng = join(OUT, "export.png");
await png.saveAs(cheminPng);
const octets = readFileSync(cheminPng);
check("GEO 09 · export autorisé : image PNG téléchargée", octets.subarray(1, 4).toString() === "PNG" && octets.length > 5000, `${octets.length} octets`);
await page.locator("[data-gd-export-ok]").waitFor();
const lienFiche = await page.locator("[data-gd-export-ok] a").getAttribute("href");
const ficheHtml = await (await page.request.get(`${BASE}${lienFiche}`)).text();
check("GEO 09 · fiche de sources : attribution et nature synthétique déclarées", ficheHtml.includes("Jeu synthétique GeoData — aucune donnée réelle") && ficheHtml.includes("Empreinte SHA-256"));

// --- Impression directe (lot G, D-GD-27) : carte enregistrée, même verdict que l'export, mini-carte en encart ---
await page.evaluate(() => {
  window.__impressionsCarte = [];
  const ouvrir = window.open.bind(window);
  window.open = (...a) => {
    const w = ouvrir(...a);
    if (w) w.print = () => {
      const img = w.document.querySelector("img");
      const c = document.createElement("canvas");
      if (img) { c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); }
      window.__impressionsCarte.push({ titre: w.document.title, largeur: img?.naturalWidth ?? 0, src: img?.src.slice(0, 5) ?? "", png: img ? c.toDataURL("image/png") : "" });
    };
    return w;
  };
});
await page.locator("body").press("Alt+m");
await page.locator("[data-gd-mini-carte] canvas").waitFor({ timeout: 15_000 });
await page.waitForTimeout(800);
await page.locator("body").press("Alt+i");
await attendu(page.waitForFunction(() => window.__impressionsCarte.length > 0, null, { timeout: 30_000 }), "avant « impression directe (Alt+I) : fenêtre d'impression avec l'image autorisée de la carte … »");
const impressionsCarte = await page.evaluate(() => window.__impressionsCarte);
if (impressionsCarte[0]?.png) writeFileSync(join(OUT, "impression-carte.png"), Buffer.from(impressionsCarte[0].png.split(",")[1], "base64"));
check("impression directe (Alt+I) : fenêtre d'impression avec l'image autorisée de la carte enregistrée", impressionsCarte.length === 1 && impressionsCarte[0].titre.startsWith("Carte de recette") && impressionsCarte[0].largeur > 300 && impressionsCarte[0].src === "blob:", JSON.stringify(impressionsCarte.map(({ png: _p, ...x }) => x)));
await page.locator("body").press("Alt+m");

// --- Couche raster (D-GD-13) : tuiles d'image, légende en dégradé, valeur au point, nodata « non évaluée » ---
await onglet(page, "catalogue");
await page.locator("[data-gd-type='imagerie']").click();
await page.locator("[data-gd-entete-categorie='test']").click();
check("catalogue : la grille raster est rangée sous Imagerie", (await page.locator("[data-gd-couche-catalogue]").filter({ hasText: "Unités synthétiques (test)" }).count()) === 0);
const carteRaster = page.locator("[data-gd-couche-catalogue]").filter({ hasText: "Grille synthétique (test)" });
await carteRaster.waitFor();
const reponseTuile = page.waitForResponse((r) => /\/geodata\/api\/raster\/.+\/\d+\/\d+\/\d+\.png$/.test(r.url()), { timeout: 20_000 });
await carteRaster.locator("[data-gd-ajouter]").click();
const tuile = await reponseTuile;
check("raster : tuile d'image servie (PNG)", tuile.status() === 200 && tuile.headers()["content-type"] === "image/png");
await onglet(page, "legende");
const legendeRaster = page.locator("[data-gd-legende-raster]");
await legendeRaster.waitFor();
check("raster : légende en dégradé avec grandeur et unité", (await legendeRaster.locator(".gd-degrade").count()) === 1 && ((await legendeRaster.textContent()) ?? "").includes("Valeur synthétique (u)"));
const idRaster = (await legendeRaster.getAttribute("data-gd-legende-couche")) ?? "";
const valeurRaster = await (await page.request.get(`${BASE}/geodata/api/raster/${idRaster}/valeur?lon=-8.79&lat=30.15`)).json();
const horsRaster = await (await page.request.get(`${BASE}/geodata/api/raster/${idRaster}/valeur?lon=-8.995&lat=30.295`)).json();
check("raster : valeur au point exacte ; cellule sans donnée « non évaluée » (null, jamais 0), avec son motif", valeurRaster.valeur === 225 && valeurRaster.motif === null && horsRaster.valeur === null && horsRaster.motif === "sans-donnee", `${valeurRaster.valeur} / ${horsRaster.valeur} ${horsRaster.motif}`);
// P8 (champs additifs de l'API) : version de la valeur au point ; version et couverture « non évaluée » de la proximité.
check("P8 · valeur au point : version publiée jointe (empreinte SHA-256)", /^[0-9a-f]{64}$/.test(valeurRaster.version?.empreinte ?? ""), JSON.stringify(valeurRaster.version?.empreinte));
{
  const cat = await (await page.request.get(`${BASE}/geodata/api/catalogue`)).json();
  const unites = cat.couches.find((c) => c.titre === "Unités synthétiques (test)");
  const prox = unites ? await (await page.request.get(`${BASE}/geodata/api/couches/${unites.id}/objets/001/proximite?rayon=500&couches=${unites.id}`)).json() : null;
  const c0 = prox?.couches?.[0];
  check("P8 · proximité : version comptée et couverture du rayon « non évaluée », jamais déduite", /^[0-9a-f]{64}$/.test(c0?.version?.empreinte ?? "") && c0?.couverture?.etat === "non-evaluee" && "declaree" in (c0?.couverture ?? {}), JSON.stringify(c0?.couverture ?? prox));
}
// Grille affichée dans « Que sait-on d'ici ? » (I3 / I6) : valeur de la cellule avec sa version ; cellule sans donnée
// « non évaluée », jamais 0.
{
  const lireSiteA = async (lon, lat) => {
    await ouvrirLireLieu(page);
    await page.locator("[data-gd-site-lon]").fill(String(lon));
    await page.locator("[data-gd-site-lat]").fill(String(lat));
    await page.locator("[data-gd-site-coordonnees] button[type='submit']").click();
    await attendu(page.waitForFunction((y) => document.querySelector("[data-gd-site]")?.getAttribute("data-gd-site") === "ok" && document.querySelector("[data-gd-site-lieu]")?.textContent?.includes(y), String(lat), { timeout: 20_000 }), "avant « site · grille affichée : valeur de la cellule lue (225) avec sa source »");
  };
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator("body").press("Alt+q");
  await attendu(page.locator("[data-gd-site-lon]").waitFor({ state: "attached", timeout: 5000 }), "avant « site · grille affichée : valeur de la cellule lue (225) avec sa source »");
  await lireSiteA(-8.79, 30.15);
  const grille = page.locator("[data-gd-site-rubrique='grilles']");
  const texteGrille = ((await grille.textContent()) ?? "").replace(/\s+/g, " ");
  check("site · grille affichée : valeur de la cellule lue (225) avec sa source", (await grille.getAttribute("data-gd-site-etat")) === "evaluee" && texteGrille.includes("225") && (await grille.locator("[data-gd-site-provenance]").count()) === 1, texteGrille.slice(0, 200));
  await page.screenshot({ path: join(OUT, "site-grille.png") });
  await lireSiteA(-8.995, 30.295);
  check("site · cellule sans donnée : grille « non évaluée » (cellule sans donnée, pas « hors emprise »), jamais 0", (await grille.getAttribute("data-gd-site-etat")) === "non-evaluee" && (await grille.locator("[data-gd-site-motif='sans-donnee']").count()) === 1, ((await grille.textContent()) ?? "").slice(0, 200));
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator("body").press("Alt+q");
}
await onglet(page, "couches");
await page.locator(`[data-gd-couche-active='${idRaster}']`).getByRole("button", { name: "Retirer" }).click();

// --- Barre territoriale permanente (lot H, D-GD-28) : découpage lu EN BASE (pays synthétique « ZZ » chargé par la
// chaîne d'import), sans aucune couche de limites sur la carte ; aucun pays écrit dans le code ---
const barreTerr = page.locator("[data-gd-territoires]");
// D-GD-38 : le fil n'est plus en haut à gauche ; il est plié par défaut derrière ≡ (mini-barre), « Données » n'a pas bougé.
const navMini = page.locator("[data-gd-mini-navigation]"), panneauFil = page.locator("[data-gd-navigation-flottante]");
const boiteDonnees = await page.locator("[data-gd-donnees]").boundingBox(), boiteMoteur = await page.locator("[data-gd-moteur]").boundingBox();
check("fil (D-GD-38) : plié par défaut, rien en haut à gauche de la carte ; « Données » reste à sa place", (await barreTerr.isHidden()) && (await navMini.getAttribute("aria-expanded")) === "false" && (await navMini.getAttribute("title")) === "Navigation administrative"
  && Math.abs(boiteDonnees.x - boiteMoteur.x - 10) <= 2 && Math.abs(boiteDonnees.y - boiteMoteur.y - 10) <= 2, JSON.stringify({ boiteDonnees, boiteMoteur }));
await navMini.click();
await barreTerr.waitFor();
const boiteFil = await panneauFil.boundingBox(), boiteNav = await navMini.boundingBox(), boiteMiniBarre = await page.locator("[data-gd-barre-recherche]").boundingBox();
check("fil (D-GD-38) : ≡ le déplie à gauche de la mini-barre, aligné sur ≡ (vers le haut dans la moitié basse) ; Pays › niveaux › Retour", boiteFil.x + boiteFil.width <= boiteMiniBarre.x && (Math.abs(boiteFil.y - boiteNav.y) <= 1.5 || Math.abs(boiteFil.y + boiteFil.height - (boiteNav.y + boiteNav.height)) <= 1.5)
  && (await panneauFil.locator("[data-gd-retour]").count()) === 1 && (await panneauFil.locator("[data-gd-niveau-select='1'], [data-gd-pays], [data-gd-pays-nom]").count()) >= 1, JSON.stringify({ boiteFil, boiteNav, boiteMiniBarre }));
// Un seul panneau à la fois : Loupe, puis ≡, puis Fond ; chacun referme le précédent, sans perdre son état.
const panneauxOuverts = () => page.evaluate(() => ["[data-gd-recherche-flottante]", "[data-gd-fonds-flottants]", "[data-gd-navigation-flottante]:not([hidden])"].filter((q) => document.querySelector(q)).length);
await ouvrirRecherche(page);
await page.locator("[data-gd-recherche]").fill("texte gardé");
const apresLoupe = [await panneauxOuverts(), await barreTerr.isHidden()];
await navMini.click();
await barreTerr.waitFor();
const apresFil = [await panneauxOuverts(), await page.locator("[data-gd-recherche-flottante]").count()];
await page.locator("[data-gd-mini-fond]").click();
await page.locator("[data-gd-fonds-flottants]").waitFor();
const apresFond = [await panneauxOuverts(), await barreTerr.isHidden()];
await navMini.click();
await barreTerr.waitFor();
const apresFil2 = [await panneauxOuverts(), await page.locator("[data-gd-fonds-flottants]").count()];
await page.locator("[data-gd-loupe]").click();
const texteGarde = await page.locator("[data-gd-recherche]").inputValue();
check("mini-barre (D-GD-38) : Loupe, ≡, Fond — chaque panneau referme le précédent, jamais deux ouverts ; texte de recherche conservé",
  JSON.stringify([apresLoupe, apresFil, apresFond, apresFil2]) === JSON.stringify([[1, true], [1, 0], [1, true], [1, 0]]) && texteGarde === "texte gardé", JSON.stringify([apresLoupe, apresFil, apresFond, apresFil2, texteGarde]));
await page.locator("[data-gd-recherche]").fill("");
await navMini.click();
await barreTerr.waitFor();
await page.keyboard.press("Escape");
check("fil (D-GD-38) : Échap le replie", (await barreTerr.isHidden()) && (await navMini.getAttribute("aria-expanded")) === "false");
await navMini.click();
await barreTerr.waitFor();
await navMini.click();
check("fil (D-GD-38) : un nouvel appui sur ≡ le replie", await barreTerr.isHidden());
await deplierFil(page);
check("barre territoriale : présente sans couche de limites sur la carte", (await barreTerr.count()) === 1 && (await page.locator("[data-gd-couche-active]").filter({ hasText: "Régions synthétiques (test)" }).count()) === 0);
await page.waitForFunction(() => document.querySelector("[data-gd-territoires]")?.getAttribute("data-gd-territoires") !== "", null, { timeout: 15_000 });
if (await page.locator("[data-gd-pays]").count()) await page.locator("[data-gd-pays]").selectOption("ZZ");
check("barre territoriale : le pays vient de la base (« Pays synthétique (test) »)", (await barreTerr.getAttribute("data-gd-territoires")) === "ZZ" && ((await barreTerr.textContent()) ?? "").includes("Pays synthétique (test)"));
const choixRegion = barreTerr.locator("[data-gd-niveau-select='1']");
await page.waitForFunction(() => (document.querySelector("[data-gd-territoires] [data-gd-niveau-select='1']")?.querySelectorAll("option").length ?? 0) > 1, null, { timeout: 15_000 });
const optionsRegions = await choixRegion.locator("option").allTextContents();
check("barre territoriale : niveau « Régions » de la base, ses unités listées", optionsRegions[0]?.startsWith("Régions (2)") === true && optionsRegions.includes("Région synthétique Nord"), optionsRegions.join(" | "));
await choixRegion.selectOption({ label: "Région synthétique Nord" });
await page.locator("[data-gd-territoires][data-gd-niveaux='1']").waitFor({ state: "attached" });
const choixProvince = barreTerr.locator("[data-gd-niveau-select='2']");
await page.waitForFunction(() => (document.querySelector("[data-gd-territoires] [data-gd-niveau-select='2']")?.querySelectorAll("option").length ?? 0) > 1, null, { timeout: 15_000 });
const optionsProvinces = await choixProvince.locator("option").allTextContents();
check("barre territoriale : une région choisie → ses provinces (parenté lue en base)", optionsProvinces.length === 3 && optionsProvinces.slice(1).every((x) => x.includes(" N-")), optionsProvinces.join(" | "));
await choixProvince.selectOption({ index: 1 });
await page.locator("[data-gd-territoires][data-gd-niveaux='2']").waitFor({ state: "attached" });
check("barre territoriale : province choisie, Retour actif, attribution de la source affichée", !(await page.locator("[data-gd-retour]").isDisabled()) && ((await page.locator(".maplibregl-ctrl-attrib").textContent()) ?? "").includes("Jeu synthétique GeoData"));
await page.screenshot({ path: join(OUT, "07a-barre-territoriale.png") });
// Alt+↑ hors d'un champ (le fil déplié garde le focus sur la liste choisie, où les flèches parcourent la liste).
await page.evaluate(() => document.activeElement?.blur());
await page.locator("body").press("Alt+ArrowUp");
await page.locator("[data-gd-territoires][data-gd-niveaux='1']").waitFor({ state: "attached" });
await page.locator("[data-gd-retour]").click();
await page.locator("[data-gd-territoires][data-gd-niveaux='0']").waitFor({ state: "attached" });
check("barre territoriale : Alt+↑ puis Retour ramènent au pays", (await page.locator("[data-gd-retour]").isDisabled()) === true);

// --- Sélection par nombre de clics (D-GD-34), carte vierge : aucune couche de limites sur la carte, les unités viennent
// du découpage en base (ZZ : provinces puis régions) ; 1 clic → province, 2 clics → région, 3 clics → région encore ---
const selectionCourante = async () => (await page.locator("[data-geodata-page]").getAttribute("data-gd-selection")) ?? "";
const attendreSelection = (selection) => attendu(page.waitForFunction((a) => document.querySelector("[data-geodata-page]")?.getAttribute("data-gd-selection") === a, selection, { timeout: 10_000 }), "avant « clics, carte vierge : 1 clic sélectionne la province (niveau le plus élémentaire en … »");
await deplierFil(page);
await choixRegion.selectOption({ label: "Région synthétique Nord" });
await page.locator("[data-gd-territoires][data-gd-niveaux='1']").waitFor({ state: "attached" });
if (await page.locator("[data-gd-panneau]").count()) await page.locator("[data-gd-fermer-panneau]").click();
await page.waitForTimeout(1200);
const canevas = await page.locator(".maplibregl-canvas").boundingBox();
const xClic = canevas.x + canevas.width * 0.35, yClic = canevas.y + canevas.height * 0.5;
await page.mouse.click(xClic, yClic);
await attendreSelection("2:1001");
await attendu(page.locator("[data-gd-fiche='1001']").waitFor({ timeout: 10_000 }), "avant « clics, carte vierge : 1 clic sélectionne la province (niveau le plus élémentaire en … »");
check("clics, carte vierge : 1 clic sélectionne la province (niveau le plus élémentaire en base), fiche ouverte, aucune couche ajoutée", (await selectionCourante()) === "2:1001" && (await page.locator("[data-gd-fiche='1001']").count()) === 1 && (await page.locator("[data-gd-couche-active]").filter({ hasText: "Provinces synthétiques (test)" }).count()) === 0, await selectionCourante());
await page.waitForTimeout(650);
const zoomAvantClics = await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
await page.mouse.dblclick(xClic, yClic);
await attendreSelection("1:1");
await attendu(page.locator("[data-gd-fiche='1']").waitFor({ timeout: 10_000 }), "avant « clics, carte vierge : 2 clics rapides sélectionnent la région (parent lu en base), fiche … »");
check("clics, carte vierge : 2 clics rapides sélectionnent la région (parent lu en base), fiche de la région", (await selectionCourante()) === "1:1" && (await page.locator("[data-gd-fiche='1']").count()) === 1, await selectionCourante());
check("à proximité (D-GD-49) : sans couche de points sur la carte, la fiche dit quoi afficher pour compter les équipements proches", (await page.locator("[data-gd-fiche='1'] [data-gd-proximite-vide]").count()) === 1);
check("fiabilité déclarée (D-GD-51) : sans indice déclaré par la source, la fiche dit « Non évalué », jamais une valeur calculée", (await page.locator("[data-gd-fiche='1'] [data-gd-fiabilite='non-evaluee']").count()) === 1 && ((await page.locator("[data-gd-fiche='1'] [data-gd-fiabilite]").textContent()) ?? "").includes("Non évalué (non déclaré par la source)"));
const zoomApresClics = await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
check("clics : le double-clic ne zoome plus", zoomApresClics === zoomAvantClics, `${zoomAvantClics} → ${zoomApresClics}`);
check("fil (D-GD-38) : les clics sur la carte ne le replient pas", (await page.locator("[data-gd-mini-navigation]").getAttribute("aria-expanded")) === "true" && !(await page.locator("[data-gd-territoires]").isHidden()));

// Repartir de la province au même point avant tout changement de taille de la carte.
await page.waitForTimeout(650);
await page.mouse.click(xClic, yClic);
await attendreSelection("2:1001");
check("clics, carte vierge : province sélectionnée avant le triple clic", (await selectionCourante()) === "2:1001");
await page.waitForTimeout(650);
const lectureTriple = page.waitForResponse((r) => new URL(r.url()).pathname === "/geodata/api/territoires/ZZ/point" && r.ok());
await page.mouse.click(xClic, yClic, { clickCount: 3 });
await lectureTriple;
await attendreSelection("1:1");
check("clics, carte vierge : un 3e clic ne change rien (dernier niveau)", (await selectionCourante()) === "1:1", await selectionCourante());

// --- Onglets (D-GD-37) : une adresse par onglet, carte conservée, zone = sélection de la carte, valeurs lues en base ---
{
  const ongletPage = async (o, re) => { await page.locator(`[data-gd-onglet-page="${o}"]`).click(); await page.waitForURL(re); };
  const bord = page.locator("[data-gd-tableau-bord]");
  const zoneBord = () => bord.getAttribute("data-gd-zone");
  const attendreZone = (z) => attendu(page.waitForFunction((a) => document.querySelector("[data-gd-tableau-bord]")?.getAttribute("data-gd-zone") === a, z, { timeout: 15_000 }), "avant « onglets : sept onglets dans la barre (Source en tête, SU-1), Cartes thématiques actif par … »");
  check("onglets : sept onglets dans la barre (Source en tête, SU-1), Cartes thématiques actif par défaut, ☰ à droite", (await page.locator("[data-gd-onglet-page]").allTextContents()).join("|") === "Source|Cartes thématiques|Chiffres clés 2024|Tableaux RGPH 2024|CEE 2024|Concepts et définitions|Fiche d'information"
    && (await page.locator('[data-gd-onglet-page="cartes"]').getAttribute("aria-current")) === "page"
    && (await page.locator("[data-gd-menu]").boundingBox()).x > (await page.locator("[data-gd-barre-onglets]").boundingBox()).x);
  // Onglet Source (SU-1) : registre universel lu en base (D-GD-29) ; état vide explicite tant qu'il n'y est pas.
  {
    let reponseMatrice;
    const releverMatrice = (reponse) => {
      if (reponse.ok() && new URL(reponse.url()).pathname === "/geodata/api/disponibilite") reponseMatrice = reponse;
    };
    page.on("response", releverMatrice);
    const panneau = page.locator("[data-gd-source-panel]");
    const compte = page.locator("[data-gd-source-compte]");
    const attendrePanneau = () => attendu(page.waitForFunction(() => !!document.querySelector("[data-gd-source-vide], [data-gd-source-compte]"), null, { timeout: 15_000 }), "avant « Source : la préférence de mouvement réduit désactive la rotation »");
    const zoomAvantSource = await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
    await ongletPage("source", /\/geodata\/source$/);
    await panneau.waitFor();
    const rotation = page.locator(".gd-rotation-source");
    await rotation.waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "Rotation désactivée (mouvement réduit)" }).waitFor();
    check("Source : la préférence de mouvement réduit désactive la rotation", await rotation.isDisabled());
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("button", { name: "Mettre le globe en pause" }).waitFor();
    await rotation.focus();
    await rotation.press("Enter");
    await page.getByRole("button", { name: "Reprendre la rotation du globe" }).waitFor();
    await rotation.press("Enter");
    check("Source : la commande de reprise conserve le focus clavier", await rotation.evaluate((b) => b === document.activeElement));
    const recentrer = page.getByRole("button", { name: "Recentrer sur le pays" });
    await recentrer.click();
    check("Source : recentrer sur le pays suspend la rotation", await rotation.textContent().then((texte) => texte.includes("Reprendre la rotation du globe")));
    const vues = panneau.locator("details[data-gd-source-vue]");
    const titresVues = await vues.locator("> summary .gd-jeu-titre").allTextContents(), resumesVues = await vues.locator("> summary .gd-discret").allTextContents();
    const vuesOuvertes = await panneau.locator("details[data-gd-source-vue][open]").count();
    check("Source : données affichées, quatre autres vues pliées avec un résumé", titresVues.join("|") === "Registre des sources|Couches publiées|Fournisseurs|Population"
      && resumesVues.length === 4 && resumesVues.every((t) => t.trim()) && vuesOuvertes === 0, `${titresVues.join("|")} · ${resumesVues.join("|")} · ${vuesOuvertes} ouverte(s)`);
    const guide = panneau.getByRole("button", { name: "Guide utilisateur" });
    const navigationSource = page.locator("[data-gd-mini-navigation]");
    const filAvantGuide = await navigationSource.getAttribute("aria-expanded");
    for (const [index, [vue, titre]] of [["disponibilite", "Données"], ["registre", "Registre des sources"], ["publie", "Couches publiées"], ["fournisseurs", "Réglages des fournisseurs"], ["population", "Population"]].entries()) {
      await ouvrirVueSource(panneau, vue);
      await guide.focus();
      await page.keyboard.press("Enter");
      const dialogue = panneau.getByRole("dialog");
      check(`Guide Source : aide contextuelle ${titre}`, (await dialogue.locator("article h3").textContent()) === titre);
      if (index === 0) {
        const telechargement = page.waitForEvent("download");
        await dialogue.getByRole("button", { name: "Télécharger le guide (.md)" }).click();
        const fichier = await telechargement;
        const reference = join(RACINE, "apps/web/src/modules/geodata/panneaux/Fadi-GeoData-Source-Guide-Utilisateur.md");
        const chemin = await fichier.path();
        check("Guide Source : téléchargement du Markdown affiché",
          fichier.suggestedFilename() === "Fadi-GeoData-Source-Guide-Utilisateur.md" && !!chemin && readFileSync(chemin).equals(readFileSync(reference)));
      }
      await page.keyboard.press("Escape");
      check(`Guide Source : retour du focus ${titre}`, await guide.evaluate((element) => element === document.activeElement));
    }
    await guide.click();
    const aideOuverte = panneau.getByRole("dialog");
    await aideOuverte.getByRole("button", { name: "Prise en main" }).click();
    check("Guide Source : le sommaire ouvre la rubrique sans changer la vue",
      await aideOuverte.locator("article h3").getAttribute("id") === "guide-source-prise-en-main"
      && await vues.nth(3).evaluate((d) => d.open));
    await ouvrirVueSource(panneau, "registre");
    check("Guide Source : changer de vue avec le guide ouvert affiche sa rubrique",
      await aideOuverte.isVisible() && await aideOuverte.locator("article h3").getAttribute("id") === "guide-source-registre");
    await page.keyboard.press("Escape");
    check("Guide Source : Échap depuis les onglets rend le focus au guide",
      await guide.evaluate((element) => element === document.activeElement));
    check("Guide Source : Échap conserve l’état du fil territorial", await navigationSource.getAttribute("aria-expanded") === filAvantGuide);
    await ouvrirVueSource(panneau, "registre");
    await attendrePanneau();
    const vide = (await page.locator("[data-gd-source-vide]").count()) === 1;
    check("Source : registre absent de la base → état vide explicite, aucune donnée de repli (ou registre déjà chargé)", vide || (await compte.count()) === 1);
    const carte = await page.locator(".gd-carte").boundingBox(), boite = await panneau.boundingBox();
    check("Source : carte existante conservée à gauche, catalogue à droite", !!carte && !!boite && (await page.locator("[data-gd-moteur]").isVisible()) && boite.x >= carte.x + carte.width - 2, JSON.stringify({ carte, boite }));
    const sortieSources = npmApi("geodata:import-reference", ["--registre-sources"]);
    registrePrixEssai();
    check("chaîne administrative : registre universel des sources chargé en base, ou inchangé", /Registre universel des sources : (chargé|inchangé)/.test(sortieSources), sortieSources.split("\n").filter((l) => /Registre universel/.test(l)).join(" | "));
    await ongletPage("cartes", /\/geodata(#.*)?$/);
    await ongletPage("source", /\/geodata\/source$/);
    await ouvrirVueSource(panneau, "registre");
    await attendu(compte.waitFor({ timeout: 15_000 }), "avant « Publications : la famille F03 conserve FeenWay et exclut la couche sans rattachement »");
    await ouvrirVueSource(panneau, "publie");
    const famillePublication = panneau.locator('details[data-gd-source-vue="publie"]').getByLabel("Famille", { exact: true });
    await famillePublication.selectOption("F03");
    const publications = panneau.locator("[data-gd-couche-publiee]");
    const feenway = publications.filter({ hasText: "Prix immobiliers affichés — FeenWay, Casablanca" });
    const publicationSansFamille = panneau.locator(`[data-gd-couche-publiee='${idCoucheSynthetique}']`);
    const attendrePublications = async (presente, exclue) => {
      await presente.first().waitFor({ state: "attached" });
      await exclue.waitFor({ state: "detached" });
    };
    await attendrePublications(feenway, publicationSansFamille);
    check("Publications : la famille F03 conserve FeenWay et exclut la couche sans rattachement",
      (await feenway.count()) === 1 && (await publicationSansFamille.count()) === 0);
    await famillePublication.selectOption("sans-rattachement");
    await attendrePublications(publicationSansFamille, feenway);
    check("Publications : le filtre sans rattachement conserve la couche autorisée sans famille",
      (await feenway.count()) === 0 && (await publicationSansFamille.count()) === 1);
    await famillePublication.selectOption("");
    await ouvrirVueSource(panneau, "registre");
    // Le compteur peut arriver avant les lignes. Attendre les deux dans le même rendu.
    const attendreRegistre = (totalAttendu = null, filtre = false) => page.waitForFunction(
      ({ totalAttendu, filtre }) => {
        const nombres = document.querySelector("[data-gd-source-compte]")?.textContent?.match(/(\d+) \/ (\d+)/);
        if (!nombres) return false;
        const [, n, total] = nombres.map(Number);
        return total > 0 && (totalAttendu === null || total === totalAttendu)
          && (filtre ? n < total : n === total)
          && document.querySelectorAll("[data-gd-source-id]").length === n;
      }, { totalAttendu, filtre }, { timeout: 15_000 });
    await attendreRegistre();
    const lireCompte = async () => ((await compte.textContent()) ?? "").match(/(\d+) \/ (\d+)/)?.slice(1).map(Number) ?? [0, 0];
    const [n, total] = await lireCompte();
    check("Source : registre lu en base, toutes les références affichées sans filtre", n > 0 && n === total && (await page.locator("[data-gd-source-id]").count()) === n, `${n} / ${total}`);
    // Parcours complet d'un plan d'acquisition : deux comptes, un seul rôle GeoData chacun.
    const comptesPlan = [];
    try {
      for (const [nom, role] of [["prepare", "gestionnaire-donnees"], ["autorise", "responsable-publication"]]) {
        const contextePlan = await navigateur.newContext({ serviceWorkers: "block" });
        comptesPlan.push(contextePlan);
        const pagePlan = await contextePlan.newPage();
        const courriel = `gd-plan-${nom}-${suffixe}@example.test`;
        await inscrire(pagePlan, courriel);
        npmApi("geodata:role", ["--email", courriel, "--role", role]);
      }
      const [preparation, autorisation] = comptesPlan.map((c) => c.pages()[0]);
      // La chaîne d'import est lancée à côté du bundle : le travailleur se joue depuis la construction, comme en service.
      const travailler = () => execFileSync(process.execPath, ["apps/api/dist/geodata-terrain.js", "--acquisitions"], { cwd: RACINE, env: process.env, encoding: "utf8" });
      await verifierParcoursPlan({ preparation, autorisation, base: BASE, sortie: OUT, travailler });
      check("Source · plan d'acquisition : refus motivé, activation, autorisation, lancement, exécution, annulation et révocation", true);
    } finally { for (const c of comptesPlan) await c.close(); }
    const ctxGestionSource = await navigateur.newContext({ serviceWorkers: "block" });
    try {
      const gestion = await ctxGestionSource.newPage();
      await connecter(gestion, gestionnaire);
      await verifierRefusSource(gestion, BASE, OUT);
      check("Source · refus simulés : motifs distincts, préférences persistées et restaurées, aucune acquisition", true);
      const urlFournisseurs = `${BASE}/geodata/api/fournisseurs`;
      const lireFournisseurs = async (p) => (await p.request.get(urlFournisseurs)).json();
      const categories = (await lireFournisseurs(gestion)).categories;
      const fournisseurs = categories.flatMap((c) => c.fournisseurs);
      const offreLandsat = fournisseurs.find((x) => x.id === "usgs-earthexplorer")?.types.find((t) => t.id === "imagerie-landsat");
      check("Source · catalogue : trois catégories, treize fournisseurs et quarante types importés",
        categories.length === 3 && fournisseurs.length === 13 && fournisseurs.flatMap((x) => x.types).length === 40);
      check("Source · catalogue : EarthExplorer conserve le producteur du jeu Landsat et son identifiant documentaire",
        offreLandsat?.references.some((r) => r.id === "GL-LANDSAT" && r.producteur === "USGS / NASA"));
      const f = fournisseurs.find((x) => x.id === "opentopography");
      const type = f.types[0].id;
      const urlPreference = `${urlFournisseurs}/${f.id}/preference`;
      const modifier = (p, data) => p.request.put(urlPreference, { data, headers: { Origin: BASE } });
      const initiale = { actif: f.actif, types: f.types.filter((t) => t.selectionne).map((t) => t.id), revision: f.revision };
      const simultanes = await Promise.all([
        modifier(gestion, { actif: true, types: [type], revision: initiale.revision }),
        modifier(gestion, { actif: true, types: [type], revision: initiale.revision }),
      ]);
      check("Source · fournisseurs : une seule écriture à révision égale",
        simultanes.map((r) => r.status()).sort().join(",") === "200,409", simultanes.map((r) => r.status()).join("/"));
      const succes = simultanes.find((r) => r.ok());
      if (!succes) throw new Error("Aucune révision fournisseur enregistrée.");
      let { preference } = await succes.json();
      const suite = await modifier(gestion, { actif: false, types: [type], revision: preference.revision });
      ({ preference } = await suite.json());
      check("Source · fournisseurs : la suspension conserve le type enregistré", !preference.actif && preference.types.includes(type));
      const reactiver = await modifier(gestion, { actif: true, types: [], revision: preference.revision });
      ({ preference } = await reactiver.json());
      check("Source · fournisseurs : activation et zéro type sélectionné", preference.actif && !preference.types.length);
      const ctxTiersSource = await navigateur.newContext();
      try {
        const autre = await ctxTiersSource.newPage();
        await inscrire(autre, `gd-source-tiers-${suffixe}@example.test`);
        const lecture = await lireFournisseurs(autre);
        const offre = lecture.categories.flatMap((c) => c.fournisseurs).find((x) => x.id === f.id);
        const refuse = await modifier(autre, { actif: true, types: [type], revision: 0 });
        check("Source · fournisseurs : isolation d’espace et capacité d’écriture", !lecture.modifiable && !offre.actif && offre.revision === 0 && refuse.status() === 403);
      } finally {
        await ctxTiersSource.close();
        const restauree = await modifier(gestion, { ...initiale, revision: preference.revision });
        check("Source · fournisseurs : réglages initiaux restaurés", restauree.ok());
      }
    } finally {
      await ctxGestionSource.close();
    }
    const options = await page.locator("[data-gd-source-preuve] option").allTextContents();
    check("Source : libellés des niveaux de preuve lus en base (légende du registre)", options.length > 1 && options.slice(1).every((o) => / — .+/.test(o)), options.join(" | "));
    await page.locator("[data-gd-source-preuve]").selectOption({ index: 1 });
    await attendreRegistre(total, true);
    const [nFiltre] = await lireCompte();
    check("Source : filtre par niveau de preuve appliqué par le serveur", nFiltre < total && (await page.locator("[data-gd-source-id]").count()) === nFiltre, `${nFiltre} / ${total}`);
    await page.locator("[data-gd-source-preuve]").selectOption("");
    await attendreRegistre(total);
    // Depuis SU-2, certaines sources ont tous leurs droits qualifiés « autorisé » : le diagnostic porte sur la première
    // source dont un droit reste non autorisé (lue en base par l'API), pour vérifier le motif de droit.
    const sourceNonQualifiee = await page.evaluate(async () => {
      const r = await (await fetch("/geodata/api/registre-sources")).json();
      return r.registre?.sources?.find((s) => s.taxonomie.length && Object.values(s.droits ?? {}).some((d) => d !== "autorise")) ?? null;
    });
    const idNonQualifie = sourceNonQualifiee?.id;
    const premiere = idNonQualifie ? page.locator(`[data-gd-source-id="${idNonQualifie}"]`) : page.locator("[data-gd-source-id]").first();
    await premiere.locator("summary").click();
    await premiere.locator("[data-gd-source-diagnostic]").click();
    const resultat = premiere.locator("[data-gd-source-diagnostic-resultat]");
    await attendu(resultat.waitFor({ timeout: 15_000 }), "avant « Source : diagnostic sur les conditions réelles en base — source non activée, droits non … »");
    check("Source : diagnostic sur les conditions réelles en base — source non activée, droits non qualifiés, aucune exécution", ((await resultat.textContent()) ?? "").includes("Source non activée pour l'exploitation") && ((await resultat.textContent()) ?? "").includes("Droit non autorisé") && ((await resultat.textContent()) ?? "").includes("aucune exécution"));
    // Matrice de disponibilité (SU-4) : calculée par le serveur pour le territoire courant ; correspondances chargées avec le
    // registre (`--registre-sources`) ; cinq états, comptes de sous-familles (jamais un pourcentage), « inconnu » ≠ absent.
    check("chaîne administrative : correspondances de disponibilité chargées en base, ou inchangées", /Correspondances de disponibilité : (chargées|inchangées)/.test(sortieSources), sortieSources.split("\n").filter((l) => /Correspondances/.test(l)).join(" | "));
    await ouvrirVueSource(page, "disponibilite");
    await attendu(page.waitForFunction(() => !!document.querySelector("[data-gd-dispo], [data-gd-dispo-sans-territoire], [data-gd-dispo-vide]"), null, { timeout: 20_000 }), "avant « Disponibilité : légende des cinq états, comptes de sous-familles égaux au nombre de … »");
    if ((await page.locator("[data-gd-dispo]").count()) === 1) {
      const totaux = await page.locator("[data-gd-dispo-total]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-gd-dispo-total"), Number(e.textContent)]));
      const somme = totaux.reduce((a, [, n]) => a + n, 0);
      const cellules = await page.locator("[data-gd-dispo-sous-famille]").count();
      check("Disponibilité : légende des cinq états, comptes de sous-familles égaux au nombre de sous-familles, aucun pourcentage",
        totaux.map(([e]) => e).join(",") === "publie,verifie,declare,candidat,aucun" && somme === cellules && cellules > 0 && !((await page.locator("[data-gd-dispo]").textContent()) ?? "").includes("%"), JSON.stringify({ totaux, cellules }));
      const sousFamilleL1 = sourceNonQualifiee?.taxonomie[0];
      check("Source : référence et sous-famille disponibles pour la navigation", !!sousFamilleL1);
      if (sousFamilleL1) {
        const cellule = panneau.locator(`[data-gd-dispo-sous-famille="${sousFamilleL1}"]`);
        const famille = cellule.locator("xpath=ancestor::details[@data-gd-dispo-famille]");
        const domaine = cellule.locator("xpath=ancestor::details[@data-gd-dispo-domaine]");
        await domaine.locator(":scope > summary").click();
        await famille.locator(":scope > summary").click();
        await cellule.click();
        const origine = panneau.locator(`[data-gd-dispo-entree="${idNonQualifie}"] button`);
        await origine.press("Enter");
        await panneau.locator(`details[open][data-gd-source-id="${idNonQualifie}"]`).waitFor();
        const retour = panneau.getByRole("button", { name: "Revenir aux résultats" });
        check("Source : ouverture au clavier de la fiche liée", await retour.evaluate((el) => document.activeElement === el));
        await retour.press("Enter");
        await origine.waitFor();
        check("Source : retour à la même sous-famille et au lien d’origine", await origine.evaluate((el) => document.activeElement === el)
          && await cellule.getAttribute("aria-pressed") === "true");
        await famille.locator(":scope > summary").click();
        await domaine.locator(":scope > summary").click();
      }
      const classement = page.getByLabel("Classement des domaines");
      const metier = await page.evaluate(async () => (await fetch("/geodata/api/registre/metier")).json());
      await classement.selectOption("metier");
      const idsMetier = await page.locator("[data-gd-dispo-metier]").evaluateAll((els) => els.map((e) => e.getAttribute("data-gd-dispo-metier")));
      const codesMetier = await page.locator("[data-gd-dispo-metier] [data-gd-dispo-sous-famille]").evaluateAll((els) => els.map((e) => e.getAttribute("data-gd-dispo-sous-famille")));
      check("Disponibilité : la projection métier validée restitue les domaines et liens de l’API sans doubler les sous-familles",
        metier.statut === "validee" && idsMetier.length > 0 && idsMetier.join() === metier.domaines.map((d) => d.code).join()
        && codesMetier.length === metier.domaines.reduce((n, d) => n + d.rattachements.length, 0) && new Set(codesMetier).size === cellules);
      const domaineNatif = page.locator("[data-gd-source-domaine]");
      const codeDomaine = await domaineNatif.locator("option").nth(1).getAttribute("value");
      await domaineNatif.selectOption(codeDomaine);
      const { matrice } = await reponseMatrice.json();
      const cellulesDomaine = matrice.domaines.find((d) => d.code === codeDomaine).familles.flatMap((f) => f.cellules);
      const entrees = cellulesDomaine.flatMap((c) => c.entrees);
      const compteurs = [
        new Set(entrees.filter((e) => e.type === "registre").map((e) => e.ref)).size,
        cellulesDomaine.length,
        new Set(entrees.filter((e) => e.type === "publication" && e.etat === "publie").map((e) => e.ref)).size,
      ];
      const lus = (await page.locator("[data-gd-dispo-comptes]").textContent()).match(/\d+/g)?.map(Number);
      check("Disponibilité : compteurs distincts du filtre natif sur la projection métier conformes à la matrice de l’API",
        JSON.stringify(lus) === JSON.stringify(compteurs), JSON.stringify({ lus, compteurs }));
      await domaineNatif.selectOption("");
      await classement.selectOption("natif");
      const inconnue = page.locator("[data-gd-dispo-sous-famille][data-etat='aucun']").first();
      if (await inconnue.count()) {
        await inconnue.locator("xpath=ancestor::details[1]/ancestor::details[1]/summary").click().catch(() => undefined);
        await inconnue.locator("xpath=ancestor::details[1]/summary").click().catch(() => undefined);
        await inconnue.click();
        check("Disponibilité : fiche d'une sous-famille sans source — disponibilité « inconnue, pas absente »", ((await page.locator("[data-gd-dispo-fiche]").textContent()) ?? "").includes("inconnue, pas absente"));
      }
    } else check("Disponibilité : sans territoire ou sans registre, état explicite (aucune donnée de repli)", (await page.locator("[data-gd-dispo-sans-territoire], [data-gd-dispo-vide]").count()) === 1);
    const taille = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const carteTel = await page.locator(".gd-carte").boundingBox(), boiteTel = await panneau.boundingBox();
    const debordement = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check("Source (téléphone 390 px) : carte au-dessus, catalogue dessous, aucun défilement horizontal", !!carteTel && !!boiteTel && boiteTel.y >= carteTel.y + carteTel.height - 2 && boiteTel.width <= 391 && !debordement, JSON.stringify({ carteTel, boiteTel, debordement }));
    if (taille) await page.setViewportSize(taille);
    await ongletPage("cartes", /\/geodata(#.*)?$/);
    await page.waitForFunction((zoom) => document.querySelector("[data-gd-zoom]")?.getAttribute("data-gd-zoom") === zoom,
      zoomAvantSource, { timeout: 5000 }).catch(() => undefined);
    page.off("response", releverMatrice);
    const zoomRestaure = await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
    check("Source : retour au zoom de la carte avant le globe", zoomRestaure === zoomAvantSource,
      `avant Source : ${zoomAvantSource}, après Source : ${zoomRestaure}`);
  }
  const zoomAvant = await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
  await ongletPage("chiffres-cles", /\/geodata\/chiffres-cles$/);
  await attendreZone("1:1");
  await attendu(page.locator('[data-gd-chiffre="population-legale"]').waitFor({ timeout: 15_000 }), "avant « onglets : la région sélectionnée sur la carte ouvre Chiffres clés sur cette zone »");
  check("onglets : la région sélectionnée sur la carte ouvre Chiffres clés sur cette zone", (await zoneBord()) === "1:1" && (await bord.getAttribute("data-gd-zone-nom")) === "Région synthétique Nord", await zoneBord());
  check("onglets : valeur absente de la zone → « Donnée non disponible », jamais zéro", ((await page.locator('[data-gd-chiffre="population-legale"]').textContent()) ?? "").includes("Donnée non disponible"));
  await page.locator('[data-gd-filtre-niveau="1"]').selectOption("");
  await attendreZone("0:ZZ");
  await attendu(page.waitForFunction(() => document.querySelector('[data-gd-chiffre="population-legale"]')?.getAttribute("data-gd-chiffre-valeur") === "1000", null, { timeout: 15_000 }), "avant « onglets : filtre de zone → pays ; valeurs lues en base, rapport calculé marqué « * » »");
  const urb = await page.locator('[data-gd-chiffre="taux-urbanisation"]').textContent();
  check("onglets : filtre de zone → pays ; valeurs lues en base, rapport calculé marqué « * »", (await page.locator('[data-gd-chiffre="population-legale"]').getAttribute("data-gd-chiffre-valeur")) === "1000" && /60,0\*/.test(urb ?? "") && (await page.locator("[data-gd-compteur]").count()) === 1, urb);
  const bloc = page.locator('[data-gd-bloc="population-evolution"]');
  check("onglets : graphique d'une seule série — une couleur et une entrée de légende par catégorie",
    (await bloc.locator(".gd-legende-graphique li").allTextContents()).join("|") === "2014|2024"
    && (await bloc.locator(".gd-legende-graphique li span").evaluateAll((ss) => new Set(ss.map((x) => getComputedStyle(x).backgroundColor)).size)) === 2);
  check("onglets : bloc tableau + graphique SVG, source citée, série absente « Donnée non disponible »", (await bloc.locator("svg[role='img']").count()) === 1 && ((await bloc.locator("[data-gd-source]").textContent()) ?? "").startsWith("Source") && (await bloc.locator("[data-gd-nd]").count()) >= 1);
  await bloc.locator("[data-gd-bloc-menu]").click();
  const [telechargement] = await Promise.all([page.waitForEvent("download"), bloc.locator("[data-gd-bloc-csv]").click()]);
  const csv = readFileSync(await telechargement.path(), "utf8");
  check("onglets : ⋮ → export CSV (zone, source, absent vide)", /^\uFEFFRecensement;Population légale\r\n2014;\r\n2024;1000\r\nZone : Pays synthétique/.test(csv), JSON.stringify(csv.slice(0, 120)));
  await bloc.locator("[data-gd-bloc-menu]").click(); await bloc.locator("[data-gd-bloc-plein]").click();
  const plein = (await bloc.getAttribute("data-gd-plein-ecran")) === "oui";
  await page.keyboard.press("Escape");
  check("onglets : ⋮ → plein écran, Échap en sort", plein && (await bloc.getAttribute("data-gd-plein-ecran")) === "non");
  await bloc.locator('[data-gd-tri="0"]').click();
  check("onglets : tableau triable (en-tête de colonne)", (await bloc.locator('th[aria-sort="descending"]').count()) === 1);
  await ongletPage("tableaux", /\/geodata\/tableaux$/);
  await attendu(page.locator('[data-gd-bloc^="theme-"]').first().waitFor({ timeout: 15_000 }), "avant « onglets : Tableaux RGPH — un tableau par thème, la CEE servie par son onglet »");
  const themes = await page.locator('[data-gd-bloc^="theme-"] h3').allTextContents();
  check("onglets : Tableaux RGPH — un tableau par thème, la CEE servie par son onglet", themes.length === 1 && themes[0].startsWith("Démographie"), themes.join(" | "));
  // Adresse partageable : ouverte dans un nouvel onglet du navigateur, elle mène au même onglet de GeoData.
  const autre = await page.context().newPage();
  await autre.goto(`${BASE}/geodata/tableaux`);
  await attendu(autre.locator('[data-gd-bloc^="theme-"]').first().waitFor({ timeout: 20_000 }), "avant « onglets : l'adresse de l'onglet s'ouvre telle quelle (rechargement, partage) »");
  check("onglets : l'adresse de l'onglet s'ouvre telle quelle (rechargement, partage)", (await autre.locator('[data-gd-onglet-page="tableaux"]').getAttribute("aria-current")) === "page" && (await autre.locator('[data-gd-bloc^="theme-"]').count()) >= 1);
  await autre.close();
  await ongletPage("cee", /\/geodata\/cee$/);
  await attendu(page.locator('[data-gd-bloc="cee-type"]').waitFor({ timeout: 15_000 }), "avant « onglets : CEE 2024 — tableaux de la définition en base, absent « Donnée non disponible » »");
  check("onglets : CEE 2024 — tableaux de la définition en base, absent « Donnée non disponible »", ((await page.locator('[data-gd-bloc="cee-type"] td').first().textContent()) ?? "").includes("Donnée non disponible"));
  await ongletPage("concepts", /\/geodata\/concepts$/);
  await attendu(page.locator("[data-gd-concept]").first().waitFor({ timeout: 15_000 }), "avant « onglets : Concepts — sous-onglets Arabe / Français, texte lu en base, arabe absent « … »");
  const conceptsFr = await page.locator("[data-gd-concept] dt").allTextContents();
  await page.locator('[data-gd-concepts-langue="ar"]').click();
  await attendu(page.locator("[data-gd-concepts-vide]").waitFor({ timeout: 10_000 }), "avant « onglets : Concepts — sous-onglets Arabe / Français, texte lu en base, arabe absent « … »");
  check("onglets : Concepts — sous-onglets Arabe / Français, texte lu en base, arabe absent « Donnée non disponible »", conceptsFr.join("|") === "Concept synthétique" && (await page.locator("[data-gd-concepts-vide]").count()) === 1);
  await page.goBack(); await page.waitForURL(/\/geodata\/cee$/);
  check("onglets : bouton Retour du navigateur → onglet précédent", (await page.locator('[data-gd-onglet-page="cee"]').getAttribute("aria-current")) === "page");
  await ongletPage("cartes", /\/geodata(#.*)?$/);
  await page.waitForTimeout(600);
  check("onglets : retour aux cartes — sélection, zoom, carte et fil déplié (D-GD-38) conservés", (await page.locator("[data-gd-mini-navigation]").getAttribute("aria-expanded")) === "true" && (await page.locator("[data-gd-tableau-bord]").isHidden()) && (await selectionCourante()) === "1:1" && (await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom")) === zoomAvant && (await page.locator(".maplibregl-canvas").isVisible()), `${await selectionCourante()} ${zoomAvant}`);
  await page.screenshot({ path: join(OUT, "07c-retour-cartes.png") });
}
// Clic hors du découpage du pays courant (carte recentrée loin des unités synthétiques) : la sélection est effacée.
await ouvrirRecherche(page);
await page.locator("[data-gd-recherche]").fill("lon -7 lat 32.5");
await page.locator("[data-gd-recherche]").press("Enter");
await page.locator("[data-gd-resultat='coordonnees']").click();
await page.waitForTimeout(1500);
// La recherche flottante peut recouvrir le point de clic (mini-barre plus haute depuis SU-3) : on la referme et on vérifie que le clic tombe sur la carte.
if (await page.locator("[data-gd-recherche]").count()) { await page.locator("[data-gd-loupe]").click(); await page.locator("[data-gd-recherche]").waitFor({ state: "detached" }); }
const cibleHors = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.classList.contains("maplibregl-canvas") ?? false, [canevas.x + canevas.width * 0.5, canevas.y + canevas.height * 0.6]);
check("clics : le point de clic hors entité tombe sur la carte", cibleHors);
await page.mouse.click(canevas.x + canevas.width * 0.5, canevas.y + canevas.height * 0.6);
await attendreSelection("");
check("clics : un clic hors de toute entité efface la sélection", (await selectionCourante()) === "");
await deplierFil(page);
await page.locator("[data-gd-retour]").click();
await page.locator("[data-gd-territoires][data-gd-niveaux='0']").waitFor({ state: "attached" });

// --- Navigation par niveaux (lot B) : descendre depuis la fiche, barre territoriale à jour, couche du niveau inférieur ajoutée, Alt+↑ ---
await onglet(page, "catalogue");
await page.locator("[data-gd-type='vecteurs']").click();
const carteRegions = page.locator("[data-gd-couche-catalogue]").filter({ hasText: "Régions synthétiques (test)" });
if (!(await carteRegions.count())) await page.locator("[data-gd-entete-categorie='test']").click();
await carteRegions.locator("[data-gd-ajouter]").click();
// L'onglet Couches n'est pas monté pendant que le Catalogue est ouvert : c'est la carte du Catalogue qui dit la couche posée.
await attendu(carteRegions.locator("[data-gd-ajouter]:disabled").waitFor({ timeout: 20_000 }), "avant « niveaux : au pays, Retour inactif »");
check("niveaux : au pays, Retour inactif", (await page.locator("[data-gd-retour]").isDisabled()) === true);
await ouvrirRecherche(page);
await page.locator("[data-gd-recherche]").fill("Région synthétique Nord");
await page.locator("[data-gd-recherche]").press("Enter");
await page.locator("[data-gd-resultat='1']").click();
const descendreBouton = page.locator("[data-gd-fiche='1'] [data-gd-descendre]");
await descendreBouton.waitFor();
// Le nom du niveau inférieur vient du découpage en base (pays ZZ : « Provinces »), jamais d'un référentiel du code.
check("niveaux : la fiche d'une région propose « Voir ses provinces » (nom du niveau lu en base, Alt+↓)", ((await descendreBouton.textContent()) ?? "").includes("Voir ses provinces") && !((await descendreBouton.textContent()) ?? "").includes("préfectures") && (await descendreBouton.getAttribute("aria-keyshortcuts")) === "Alt+ArrowDown");
await descendreBouton.click();
await page.locator("[data-gd-niveaux='1']").waitFor({ state: "attached" });
check("niveaux : la barre territoriale passe à « Pays synthétique (test) › Région synthétique Nord »", (await page.locator("[data-gd-niveau-select='1']").inputValue()) === "1");
await onglet(page, "couches");
check("niveaux : la couche des provinces du même producteur est ajoutée à la carte", (await page.locator("[data-gd-couche-active]").filter({ hasText: "Provinces synthétiques (test)" }).count()) === 1);
// Sélection par clics avec couches chargées (D-GD-34) : régions et provinces sur la carte → 1 clic province, 2 clics
// région (parent par les codes HCP, lu en base), 3e clic sans effet ; le double-clic ne zoome pas.
await page.locator("[data-gd-fermer-panneau]").click();
await page.waitForTimeout(1500);
const canevas2 = await page.locator(".maplibregl-canvas").boundingBox();
const xC = canevas2.x + canevas2.width * 0.35, yC = canevas2.y + canevas2.height * 0.5;
const zoomAvant2 = await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom");
await page.mouse.click(xC, yC);
await attendreSelection("2:1001");
await attendu(page.locator("[data-gd-fiche='1001']").waitFor({ timeout: 10_000 }), "avant « clics, couches chargées : 1 clic sélectionne la province touchée (plus petit niveau … »");
check("clics, couches chargées : 1 clic sélectionne la province touchée (plus petit niveau chargé)", (await selectionCourante()) === "2:1001" && (await page.locator("[data-gd-fiche='1001']").count()) === 1, await selectionCourante());
await page.waitForTimeout(500);
await page.mouse.dblclick(xC, yC);
await attendreSelection("1:1");
await attendu(page.locator("[data-gd-fiche='1']").waitFor({ timeout: 10_000 }), "avant « clics, couches chargées : 2 clics sélectionnent la région de la couche chargée »");
check("clics, couches chargées : 2 clics sélectionnent la région de la couche chargée", (await selectionCourante()) === "1:1" && (await page.locator("[data-gd-fiche='1']").count()) === 1 && (await page.locator("[data-gd-zoom]").getAttribute("data-gd-zoom")) === zoomAvant2, await selectionCourante());
await page.waitForTimeout(500);
await page.mouse.click(xC, yC); await page.mouse.click(xC, yC); await page.mouse.click(xC, yC);
await page.waitForTimeout(600);
await attendreSelection("1:1"); // le premier clic repasse par la province ; machine chargée, la région revient après plus de 600 ms
check("clics, couches chargées : un 3e clic ne change rien (deux niveaux chargés)", (await selectionCourante()) === "1:1", await selectionCourante());
await page.waitForTimeout(500);
// Fiche territoriale (lot E) : impression de la fiche seule (bouton et Alt+P) dans une fenêtre d'impression, sections
// dépliées, sans boutons ; la page n'est pas modifiée. L'impression est interceptée (aucune boîte de dialogue en recette).
await page.evaluate(() => {
  window.__impressions = [];
  const ouvrir = window.open.bind(window);
  window.open = (...a) => {
    const w = ouvrir(...a);
    w.print = () => { const d = w.document; const liseré = d.querySelector(".gd-croise th[data-gd-categorie='urbain']"); window.__impressions.push({ titre: d.querySelector(".gd-fiche h3")?.textContent ?? "", fermees: d.querySelectorAll("details:not([open])").length, boutons: w.getComputedStyle(d.querySelector("[data-gd-imprimer]")).display, croise: d.querySelectorAll(".gd-croise").length, couleurUrbain: liseré ? w.getComputedStyle(liseré).borderLeftColor : "" }); };
    return w;
  };
});
// Tableau croisé Milieu × Sexe (D-GD-39) : lignes Urbain, Rural, Ensemble ; colonnes Ensemble, Masculin, Féminin ;
// couleurs = palette partagée des légendes des graphiques ; sans défilement horizontal ; cohérence contrôlée.
const croise = page.locator("[data-gd-fiche='1'] [data-gd-ventilation='Population municipale']");
const couleursCroiseUrbain = await page.evaluate(() => getComputedStyle(document.querySelector("[data-gd-fiche='1'] .gd-croise th[data-gd-categorie='urbain']")).borderLeftColor);
const couleursCroise = await page.evaluate(() => {
  const racine = getComputedStyle(document.querySelector("[data-geodata-page]"));
  const jeton = (c) => { const e = document.createElement("span"); e.style.color = `var(--gd-cat-${c})`; document.querySelector("[data-geodata-page]").appendChild(e); const v = getComputedStyle(e).color; e.remove(); return v; };
  const t = document.querySelector("[data-gd-fiche='1'] [data-gd-ventilation='Population municipale']");
  return {
    lignes: ["urbain", "rural", "ensemble"].map((c) => getComputedStyle(t.querySelector(`tbody th[data-gd-categorie='${c}']`)).borderLeftColor === jeton(c)),
    colonnes: ["ensemble", "masculin", "feminin"].map((c) => getComputedStyle(t.querySelector(`thead [data-gd-categorie='${c}'] .gd-pastille-cat`)).backgroundColor === jeton(c)),
    serie1: racine.getPropertyValue("--gd-serie-1").trim() === racine.getPropertyValue("--gd-cat-urbain").trim(), deborde: t.closest(".gd-ventilation-bloc").scrollWidth > t.closest(".gd-ventilation-bloc").clientWidth,
  };
});
check("fiche (D-GD-39) : Population municipale en tableau croisé — lignes Urbain, Rural, Ensemble (en gras) ; colonnes Ensemble, Masculin, Féminin ; sans défilement ni écart",
  (await croise.getAttribute("data-gd-croise")) === "urbain,rural,ensemble|ensemble,masculin,feminin" && (await croise.locator("tr.gd-ligne-total th").textContent()) === "Ensemble"
  && (await page.locator("[data-gd-fiche='1'] [data-gd-ecart]").count()) === 0 && !couleursCroise.deborde && (await croise.locator("[data-gd-part]").count()) === 6, JSON.stringify(couleursCroise));
check("fiche (D-GD-39) : couleurs des catégories = palette partagée des graphiques (liseré des lignes, pastille des colonnes)", couleursCroise.lignes.every(Boolean) && couleursCroise.colonnes.every(Boolean) && couleursCroise.serie1 === true, JSON.stringify(couleursCroise));
await page.screenshot({ path: join(OUT, "07b-fiche-croise.png") });
await page.locator("[data-gd-imprimer]").click();
await page.locator("body").press("Alt+p");
const impressions = await page.evaluate(() => window.__impressions);
check("fiche (D-GD-39) : l'impression reprend le tableau croisé et ses couleurs (palette relue, non recopiée)", impressions.length === 2 && impressions.every((x) => x.croise >= 1 && x.couleurUrbain !== "" && x.couleurUrbain !== "rgba(0, 0, 0, 0)" && x.couleurUrbain === couleursCroiseUrbain), JSON.stringify(impressions));
check("fiche territoriale : « Imprimer la fiche » (et Alt+P) imprime la fiche seule, sections dépliées, sans boutons", impressions.length === 2 && impressions.every((x) => x.titre === "Région synthétique Nord" && x.fermees === 0 && x.boutons === "none"), JSON.stringify(impressions));
// X-202 : la même fiche à 390 px se lit sans défiler de côté, chiffres d'au moins 12 px.
const tailleBureau = page.viewportSize();
await page.setViewportSize({ width: 390, height: 844 });
await croise.scrollIntoViewIfNeeded();
const fiche390 = await croise.evaluate((t) => {
  const bloc = t.closest(".gd-ventilation-bloc"), cadre = bloc.getBoundingClientRect();
  return { deborde: bloc.scrollWidth - bloc.clientWidth, droite: Math.max(...[...t.querySelectorAll("th, td")].map((c) => c.getBoundingClientRect().right)) - cadre.right,
    ecran: cadre.right <= innerWidth && cadre.left >= 0, taille: Math.min(...[...t.querySelectorAll("th, td")].map((c) => parseFloat(getComputedStyle(c).fontSize))) };
});
check("fiche territoriale (X-202) : tableau croisé entier à 390 px, sans défilement de côté, texte d'au moins 12 px",
  fiche390.deborde <= 0 && fiche390.droite <= 1 && fiche390.ecran && fiche390.taille >= 12, JSON.stringify(fiche390));
await page.screenshot({ path: join(OUT, "07d-fiche-390.png") });
await page.setViewportSize(tailleBureau);
await page.locator("body").press("Alt+ArrowUp");
await page.locator("[data-gd-niveaux='0']").waitFor({ state: "attached" });
check("niveaux : Alt+↑ remonte au pays", (await page.locator("[data-gd-retour]").isDisabled()) === true);
await page.screenshot({ path: join(OUT, "07-niveaux.png") });

// --- Menu ☰ → Données : catégories et couches (D-GD-14) ---
await volet(page, "donnees");
await page.locator("[data-gd-gestion]").waitFor();
check("Données : lecture seule sans rôle de gestionnaire", (await page.locator("[data-gd-lecture-seule]").count()) === 1 && (await page.locator("[data-gd-creer-categorie]").count()) === 0);
npmApi("geodata:role", ["--email", alice, "--role", "gestionnaire-donnees"]);
await page.reload();
await page.locator("[data-geodata-page]").waitFor();
await volet(page, "donnees");
const nomCategorie = `Recette ${suffixe}`;
await page.locator("[data-gd-nouvelle-categorie]").fill(nomCategorie);
await page.locator("[data-gd-creer-categorie]").click();
const blocCategorie = page.locator("[data-gd-gestion-categorie]").filter({ hasText: nomCategorie });
await blocCategorie.waitFor();
check("Données : catégorie créée par le gestionnaire", (await blocCategorie.count()) === 1);
const idCategorie = (await blocCategorie.getAttribute("data-gd-gestion-categorie")) ?? "";
const blocRenomme = page.locator(`[data-gd-gestion-categorie='${idCategorie}']`);
await blocRenomme.locator("[data-gd-renommer-categorie]").click();
await blocRenomme.locator("[data-gd-libelle-categorie]").fill(`${nomCategorie} bis`);
await blocRenomme.locator("[data-gd-valider-libelle]").click();
await blocRenomme.filter({ hasText: `${nomCategorie} bis` }).waitFor();
check("Données : catégorie renommée", (await blocRenomme.count()) === 1);
await blocRenomme.locator("[data-gd-ouvrir-categorie]").click();
const choixCouche = blocRenomme.locator("[data-gd-ajouter-couche-categorie]");
const valeurUnites = await choixCouche.locator("option").filter({ hasText: "Unités synthétiques (test)" }).getAttribute("value");
await choixCouche.selectOption(valeurUnites ?? "");
await blocRenomme.locator(`[data-gd-gestion-couche='${valeurUnites}']`).waitFor();
check("Données : couche rangée dans la catégorie", (await blocRenomme.locator("[data-gd-gestion-couche]").count()) === 1);
await page.locator("[data-gd-donnees]").click();
await onglet(page, "catalogue");
await page.locator(`[data-gd-entete-categorie='${idCategorie}']`).click();
check("catalogue : la couche apparaît sous la catégorie gérée", (await page.locator(`[data-gd-categorie='${idCategorie}'] [data-gd-couche-catalogue='${valeurUnites}']`).count()) === 1);
await volet(page, "donnees");
await blocRenomme.locator("[data-gd-supprimer-categorie]").click();
await blocRenomme.locator("[data-gd-confirmer-suppression]").click();
await blocRenomme.waitFor({ state: "detached" });
const testOuvert = page.locator("[data-gd-gestion-categorie='test']");
await testOuvert.locator("[data-gd-ouvrir-categorie]").click();
check("Données : catégorie supprimée, sa couche revient à son thème (aucune couche supprimée)", (await testOuvert.locator(`[data-gd-gestion-couche='${valeurUnites}']`).count()) === 1);
await page.locator(".gd-volet .gd-ligne-titre button").filter({ hasText: "Fermer" }).click();

// --- Accessibilité (axe-core), clavier ---
await page.addScriptTag({ path: AXE });
const violations = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-geodata-page]"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, cibles: v.nodes.slice(0, 3).map((x) => x.target) })));
writeFileSync(join(OUT, "axe-geodata.json"), JSON.stringify(violations, null, 2));
const graves = violations.filter((v) => v.impact === "critical" || v.impact === "serious");
check("GEO 12 · axe-core : aucune violation critique ou sérieuse", graves.length === 0, graves.map((v) => `${v.id} ${JSON.stringify(v.cibles)}`).join(" ; "));
await ouvrirRecherche(page);
await page.locator("[data-gd-recherche]").focus();
await page.keyboard.press("Tab");
const focusApres = await page.evaluate(() => document.activeElement?.textContent?.trim());
check("GEO 12 · clavier : la recherche mène au bouton « Rechercher »", focusApres === "Rechercher", focusApres);

// --- Design L1 : bascule téléphone à 700 px (barre du bas globale, brief Design Fadi, arbitrage 1) et « Carte » pressé lisible ---
/** Rapport de contraste WCAG entre deux couleurs CSS calculées (rgb / rgba opaque). */
const contraste = (a, b) => {
  const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
for (const [largeur, attendue] of [[700, true], [701, false]]) {
  await page.setViewportSize({ width: largeur, height: 839 });
  await page.goto(`${BASE}/geodata`);
  await page.locator("[data-geodata-page]").waitFor();
  const visible = await page.locator("[data-gd-barre-bas-nav]").isVisible();
  check(`DESIGN L1 · ${largeur} px : barre du bas GeoData ${attendue ? "affichée" : "absente"}`, visible === attendue, `visible=${visible}`);
}
await page.setViewportSize({ width: 412, height: 839 });
await page.goto(`${BASE}/geodata`);
await page.locator("[data-geodata-page]").waitFor();
const carteBas = page.locator("[data-gd-barre-bas='carte']");
for (const survol of [false, true]) {
  if (survol) await carteBas.hover();
  // Fond effectif : les fonds translucides (L7 : voile blanc sur le vert de la barre) sont composés sur ceux des parents.
  const { pressed, couleur, fond } = await carteBas.evaluate((b) => {
    const rgba = (c) => { const v = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
    const couches = [];
    for (let e = b; e && couches.at(-1)?.[3] !== 1; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) couches.push(c); }
    let [r, g, bl] = [255, 255, 255];
    for (const [cr, cg, cb, a] of couches.reverse()) [r, g, bl] = [cr * a + r * (1 - a), cg * a + g * (1 - a), cb * a + bl * (1 - a)];
    return { pressed: b.getAttribute("aria-pressed"), couleur: getComputedStyle(b).color, fond: `rgb(${r.toFixed(1)}, ${g.toFixed(1)}, ${bl.toFixed(1)})` };
  });
  const r = contraste(couleur, fond);
  check(`DESIGN L1 · « Carte » pressé${survol ? " et survolé" : ""} : libellé ≥ 4,5:1 (WCAG 1.4.3)`, pressed === "true" && r >= 4.5, `${r.toFixed(2)}:1 (${couleur} sur ${fond})`);
}
await page.screenshot({ path: join(OUT, "design-l1-carte-pressee-412.png") });

// --- Design L2 : au téléphone (Pixel 7, tactile), la colonne d'outils s'arrête au-dessus de la barre du bas et défile au doigt ---
{
  const { devices } = await import("playwright");
  const tactile = await navigateur.newContext({ ...devices["Pixel 7"], storageState: await contexte.storageState(), permissions: ["clipboard-read", "clipboard-write"] });
  const tel = await tactile.newPage();
  await tel.goto(`${BASE}/geodata`);
  await tel.locator("[data-gd-barre-outils]").waitFor();
  await tel.waitForTimeout(500);
  // Carte d'arrivée au téléphone (P1, E-03) : carte vide (aucune dernière carte), consigne ≤ 25 % de la hauteur de la
  // carte, hors de la colonne d'outils.
  const tel0 = await tactile.newPage();
  await tel0.addInitScript(() => { try { localStorage.removeItem("geodata.derniere-carte"); } catch { /* sans stockage */ } });
  await tel0.goto(`${BASE}/geodata`);
  await attendu(tel0.locator("[data-gd-accueil]").waitFor({ timeout: 15_000 }), "avant « ARRIVÉE · téléphone : consigne ≤ 25 % de la carte, sans recouvrir la colonne (≤ 56 px) ; … »");
  await tel0.waitForTimeout(800);
  const a = await tel0.evaluate(() => {
    const c = document.querySelector("[data-gd-accueil]")?.getBoundingClientRect(), m = document.querySelector("main.gd-carte").getBoundingClientRect();
    const o = document.querySelector("[data-gd-barre-outils]").getBoundingClientRect();
    return c ? { part: c.height / m.height, chevauche: c.right > o.left && c.left < o.right && c.bottom > o.top && c.top < o.bottom, largeurCarte: m.width / window.innerWidth, colonne: o.width } : null;
  });
  check("ARRIVÉE · téléphone : consigne ≤ 25 % de la carte, sans recouvrir la colonne (≤ 56 px) ; carte ≥ 75 % de la largeur", !!a && a.part <= 0.25 && !a.chevauche && a.largeurCarte >= 0.75 && a.colonne <= 56, JSON.stringify(a));
  await tel0.screenshot({ path: join(OUT, "arrivee-pixel7.png") });
  await tel0.close();
  const g = await tel.evaluate(() => {
    const col = document.querySelector("[data-gd-barre-outils]"), poignee = document.querySelector("[data-gd-poignee]");
    const r = col.getBoundingClientRect(), barre = document.querySelector("[data-gd-barre-bas-nav]").getBoundingClientRect();
    const mini = document.querySelector("[data-gd-barre-recherche]").getBoundingClientRect();
    return { bas: r.bottom, miniBas: mini.bottom, barreHaut: barre.top, defile: col.scrollHeight > col.clientHeight, ta: getComputedStyle(col).touchAction, taPoignee: getComputedStyle(poignee).touchAction, hPoignee: poignee.getBoundingClientRect().height };
  });
  check("DESIGN L2 · téléphone : colonne d'outils et mini-barre au-dessus de la barre du bas (aucun outil caché dessous)", g.bas <= g.barreHaut && g.miniBas <= g.barreHaut, JSON.stringify(g));
  check("DESIGN L2 · téléphone : la colonne défile au doigt (pan-y), la poignée seule capte le glisser (≥ 24 px)", g.ta === "pan-y" && g.taPoignee === "none" && g.hPoignee >= 24, JSON.stringify(g));
  // Geste tactile réel (événements tactiles CDP) : un balayage vers le haut dans la colonne la fait défiler. Avec
  // `touch-action: none` (avant le lot), le même geste ne la fait pas bouger.
  const col = await tel.locator("[data-gd-barre-outils]").boundingBox();
  const cdp = await tactile.newCDPSession(tel);
  const x = Math.round(col.x + col.width / 2), y0 = Math.round(col.y + col.height - 30);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
  for (let y = y0 - 10; y >= y0 - 200; y -= 10) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }); await tel.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await tel.waitForTimeout(400);
  const defilement = await tel.locator("[data-gd-barre-outils]").evaluate((c) => c.scrollTop);
  check("DESIGN L2 · téléphone : un balayage du doigt fait défiler la colonne d'outils", !g.defile || defilement > 0, `scrollTop=${defilement}`);
  // Le dernier outil (« Copier l'adresse de cette vue ») est atteignable et répond au toucher.
  const lien = tel.locator("[data-gd-barre-outil='lien']");
  await lien.scrollIntoViewIfNeeded();
  const bl = await lien.boundingBox();
  await lien.tap();
  const choixCopie = tel.locator("[data-gd-copier-adresse]");
  await choixCopie.waitFor();
  await tel.screenshot({ path: join(OUT, "copier-adresse-412.png") });
  await choixCopie.locator("[data-gd-copier='sans']").tap();
  await choixCopie.getByText(/Adresse copiée, sans la position|copiez l'adresse ci-dessous/).waitFor();
  const annonce = await choixCopie.count();
  await choixCopie.locator("[data-gd-copier-fermer]").tap();
  check("DESIGN L2 · téléphone : « Copier l'adresse de cette vue » visible au-dessus de la barre et activé par tap()", !!bl && bl.y + bl.height <= g.barreHaut && annonce > 0, JSON.stringify(bl));
  await tel.screenshot({ path: join(OUT, "design-l2-outils-defiles-412.png") });
  await tactile.close();
}

// --- GEO 12 : téléphone, un seul panneau ouvert à la fois ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/geodata`);
await page.locator("[data-geodata-page]").waitFor();
await page.locator("[data-gd-donnees]").click();
await page.locator("[data-gd-menu]").click();
const boiteMenu = await page.locator("#gd-menu-liste").boundingBox();
check("GEO 12 · téléphone : le menu ☰ reste dans l'écran, à droite", !!boiteMenu && boiteMenu.x >= 60 && boiteMenu.x + boiteMenu.width <= 391, JSON.stringify(boiteMenu));
await menuCartes(page);
const boiteMenuCartes = await page.locator("#gd-menu-liste").boundingBox();
check("GEO 12 · téléphone : la rubrique « Cartes » dépliée reste dans l'écran", boiteMenuCartes.x >= 0 && boiteMenuCartes.x + boiteMenuCartes.width <= 391 && boiteMenuCartes.y + boiteMenuCartes.height <= 845, JSON.stringify(boiteMenuCartes));
await page.locator("[data-gd-menu]").click();
const barreMiniTel = await page.locator("[data-gd-barre-recherche]").boundingBox(), basTel = await page.locator(".maplibregl-ctrl-bottom-right").boundingBox();
check("GEO 12 · téléphone : mini-barre (Loupe, Enregistrer, ≡, Fond, Emplacements Projets, Site de projet, Champs et récits) entière, sans chevaucher l'échelle ni les sources", (await page.locator("[data-gd-barre-recherche] button").count()) === 7 && barreMiniTel.x >= 0 && barreMiniTel.x + barreMiniTel.width <= 391 && (!basTel || barreMiniTel.y + barreMiniTel.height <= basTel.y || barreMiniTel.x + barreMiniTel.width <= basTel.x), `${JSON.stringify(barreMiniTel)} / ${JSON.stringify(basTel)}`);
// Téléphone : le panneau Données (posé en bas) est refermé avant de déplier le fil.
if (await page.locator("[data-gd-panneau]").count()) await page.locator("[data-gd-fermer-panneau]").click();
await deplierFil(page);
const filTel = await page.locator("[data-gd-navigation-flottante]").boundingBox(), outilsTel = await page.locator("[data-gd-barre-outils]").boundingBox();
check("GEO 12 · téléphone : fil déplié sur la largeur disponible, à gauche de la mini-barre, sans masquer les barres d'outils", filTel.x >= 0 && filTel.x + filTel.width <= barreMiniTel.x && (filTel.x + filTel.width <= outilsTel.x || filTel.y >= outilsTel.y + outilsTel.height || filTel.y + filTel.height <= outilsTel.y), JSON.stringify({ filTel, barreMiniTel, outilsTel }));
await page.screenshot({ path: join(OUT, "02c-telephone-fil.png") });
await page.locator("[data-gd-mini-navigation]").click();
await volet(page, "cartes");
const ouverts = await page.evaluate(() => [document.querySelector(".gd-panneau.gd-ouvert"), document.querySelector("[data-gd-volet-ouvert]")].filter(Boolean).length);
check("GEO 12 · téléphone : un seul panneau principal ouvert", ouverts === 1);
check("GEO 12 · téléphone : aucun débordement horizontal", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
// Barre du bas (D-GD-52, chantier Design L7) : Carte · Chercher · Couches · Enregistrer · Plus, seule barre en bas de l'écran.
const barreBas = page.locator("[data-gd-barre-bas-nav]");
const boiteBas = await barreBas.boundingBox();
check("barre du bas (D-GD-52, L7) : au téléphone, cinq boutons nommés en bas de l'écran, panneaux au-dessus", !!boiteBas && Math.abs(boiteBas.y + boiteBas.height - 844) <= 2 && (await barreBas.locator("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("data-gd-barre-bas")).join(","))) === "carte,chercher,couches,enregistrer,plus"
  && await page.evaluate(() => { const v = document.querySelector("[data-gd-volet-ouvert], .gd-panneau.gd-ouvert")?.getBoundingClientRect(); const b = document.querySelector("[data-gd-barre-bas-nav]")?.getBoundingClientRect(); return !v || !b || v.bottom <= b.top + 1; }), JSON.stringify(boiteBas));
// L7 : une seule barre (la barre de l'application n'est pas rendue sur GeoData), au moins 64 px, cibles d'au moins 48 px ;
// « Plus » ouvre la feuille de l'application avec la navigation principale en tête, Échap la ferme et rend le focus.
check("L7 · GeoData : une seule barre du bas (pas de barre de l'application), hauteur ≥ 64 px, boutons ≥ 48 px", (await page.locator("[data-fd-barre-bas]").count()) === 0 && (boiteBas?.height ?? 0) >= 63.5
  && (await barreBas.locator("button").evaluateAll((bs) => bs.every((b) => b.getBoundingClientRect().height >= 48))), JSON.stringify(boiteBas));
if (await page.locator("[data-gd-volet-ouvert]").count()) await page.locator("[data-gd-volet-ouvert] .gd-ligne-titre").getByRole("button", { name: "Fermer" }).click();
const plusGd = barreBas.locator("[data-gd-barre-bas='plus']");
// Survol d'un bouton non pressé : le fond reste sur le vert de la barre (la règle générique du survol, presque blanche, ne
// s'applique pas), le libellé blanc reste lisible.
await barreBas.locator("[data-gd-barre-bas='chercher']").hover();
const survolBas = await barreBas.locator("[data-gd-barre-bas='chercher']").evaluate((b) => ({ fond: getComputedStyle(b).backgroundColor, texte: getComputedStyle(b).color }));
check("L7 · survol de « Chercher » : fond translucide sur le vert, libellé blanc", survolBas.texte === "rgb(255, 255, 255)" && /^rgba\(255, 255, 255, 0\.0\d+\)$/.test(survolBas.fond), JSON.stringify(survolBas));
await plusGd.click();
const feuilleGd = page.locator("[data-fd-feuille-plus]");
await feuilleGd.waitFor({ state: "visible", timeout: 5_000 });
await page.waitForTimeout(400);
check("L7 · « Plus » de GeoData : feuille ouverte, navigation principale en tête (Accueil, Projets, Studio, GeoData courant), aria-expanded", (await plusGd.getAttribute("aria-expanded")) === "true"
  && (await feuilleGd.locator("section").first().locator("[data-fd-entree]").evaluateAll((as) => as.map((a) => a.getAttribute("data-fd-entree")).join(","))) === "accueil,projets,studio,geodata"
  && (await feuilleGd.locator("[data-fd-entree='geodata']").getAttribute("aria-current")) === "page"
  && await page.evaluate(() => document.activeElement?.id === "fd-feuille-plus-titre"));
await page.screenshot({ path: join(OUT, "02d-telephone-plus.png") });
await page.keyboard.press("Escape");
await feuilleGd.waitFor({ state: "hidden", timeout: 5_000 });
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-barre-bas='plus']")?.getAttribute("aria-expanded") === "false" && document.activeElement?.getAttribute("data-gd-barre-bas") === "plus", null, { timeout: 5_000 }), "avant « L7 · Échap ferme la feuille, rend le focus à « Plus » et remet aria-expanded à false »");
check("L7 · Échap ferme la feuille, rend le focus à « Plus » et remet aria-expanded à false", (await plusGd.getAttribute("aria-expanded")) === "false" && await page.evaluate(() => document.activeElement?.getAttribute("data-gd-barre-bas") === "plus"));
await barreBas.locator("[data-gd-barre-bas='carte']").click();
check("barre du bas : « Carte » ferme panneaux et volets", (await page.locator("[data-gd-volet-ouvert], .gd-panneau.gd-ouvert").count()) === 0 && (await barreBas.locator("[data-gd-barre-bas='carte']").getAttribute("aria-pressed")) === "true");
await barreBas.locator("[data-gd-barre-bas='couches']").click();
check("barre du bas : « Couches » ouvre l'onglet Couches", (await page.locator("[data-gd-onglet='couches'][aria-pressed='true'], [data-gd-onglet='couches'].gd-actif, [data-gd-couches], [data-gd-panneau] .gd-etat").count()) > 0 && (await barreBas.locator("[data-gd-barre-bas='couches']").getAttribute("aria-pressed")) === "true");
await page.locator("body").press("Alt+x");
check("barre du bas : Alt+X revient à la carte seule", (await page.locator("[data-gd-volet-ouvert], .gd-panneau.gd-ouvert").count()) === 0);
await volet(page, "cartes");
await page.screenshot({ path: join(OUT, "02-telephone.png") });
// Mini-carte au téléphone, panneau Données ouvert (posé en bas) : elle reste visible au-dessus du panneau, cliquable.
if (await page.locator("[data-gd-volet-ouvert]").count()) await page.locator("[data-gd-volet-ouvert] .gd-ligne-titre").getByRole("button", { name: "Fermer" }).click();
if (!(await page.locator("[data-gd-panneau]").count())) await page.locator("[data-gd-donnees]").click();
await page.locator("body").press("Alt+m");
await page.locator("[data-gd-mini-carte] canvas").waitFor({ timeout: 15_000 });
const miniTel = await page.locator("[data-gd-mini-carte]").boundingBox();
const panneauTel = await page.locator("[data-gd-panneau]").boundingBox();
const auDessus = await page.evaluate(() => { const m = document.querySelector("[data-gd-mini-carte]").getBoundingClientRect(); return document.elementFromPoint(m.x + m.width / 2, m.y + m.height / 2)?.closest("[data-gd-mini-carte]") !== null; });
check("GEO 12 · téléphone : mini-carte au-dessus du panneau ouvert, visible et cliquable", !!miniTel && !!panneauTel && miniTel.y + miniTel.height <= panneauTel.y + 1 && auDessus, JSON.stringify({ miniTel, panneauTel }));
await page.screenshot({ path: join(OUT, "02b-telephone-mini-carte.png") });
await page.locator("body").press("Alt+m");
await page.setViewportSize({ width: 1440, height: 900 });

// --- Fournisseurs de fonds (D-GD-15) : saisis dans Paramètres, MapTiler par défaut, proposés par GeoData ---
const ctxFonds = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
const pf = await ctxFonds.newPage();
const erreursFonds = [];
pf.on("pageerror", (e) => erreursFonds.push(e.message));
// Aucune requête réelle vers le fournisseur : ses tuiles sont refusées ici, comme une clé invalide.
await pf.route("https://api.maptiler.com/**", (r) => r.fulfill({ status: 403, body: "" }));
await pf.route("https://tuiles.example.org/**", (r) => r.fulfill({ status: 403, body: "" }));
await connecter(pf, alice);
await pf.goto(`${BASE}/parametres`);
const sectionFonds = pf.locator("[data-settings-fournisseurs]");
await sectionFonds.waitFor();
check("Paramètres : fournisseurs de fonds, MapTiler intégré et par défaut", (await pf.locator("[data-fournisseur-defaut='maptiler']").isChecked()) && ((await sectionFonds.textContent()) ?? "").includes("clé MapTiler absente"));
await pf.goto(`${BASE}/geodata`);
await pf.locator("[data-gd-mini-fond]").waitFor();
const fondsSansCle = await choixFonds(pf);
check("GeoData sans clé MapTiler : fond neutre, MapTiler signalé « clé absente » (aucun fond inventé)", (await fondActif(pf)) === "neutre" && fondsSansCle.filter((c) => c.desactive && c.texte.includes("clé absente")).length === 1, JSON.stringify(fondsSansCle));
await pf.goto(`${BASE}/parametres`);
await pf.fill("#settings-maptiler-key", "cle-recette-geodata");
await pf.locator("#settings-maptiler-key").press("Enter");
await pf.locator("[data-fournisseur-ajouter]").click();
await pf.locator("[data-fournisseur-nom]").fill("Fournisseur recette");
await pf.locator("[data-fournisseur-modele]").fill("http://tuiles.example.org/{z}/{x}/{y}.png");
await pf.locator("[data-fournisseur-attribution]").fill("© Recette");
await pf.locator("[data-fournisseur-enregistrer]").click();
check("Paramètres : adresse de tuiles non https refusée", ((await pf.locator(".settings-erreurs").textContent()) ?? "").includes("https"));
await pf.locator("[data-fournisseur-modele]").fill("https://tuiles.example.org/{z}/{x}/{y}.png?k={cle}");
await pf.locator("[data-fournisseur-cle]").fill("cle-xyz");
await pf.locator("[data-fournisseur-enregistrer]").click();
await pf.locator("[data-fournisseur='fournisseur-recette']").waitFor();
await pf.locator("[data-fournisseur-modifier='fournisseur-recette']").click();
await pf.locator("[data-fournisseur-nom]").fill("Fournisseur recette modifié");
await pf.locator("[data-fournisseur-enregistrer]").click();
check("Paramètres : fournisseur saisi puis modifié", ((await pf.locator("[data-fournisseur='fournisseur-recette']").textContent()) ?? "").includes("Fournisseur recette modifié"));
const stockage = await pf.evaluate(() => localStorage.getItem("fadi.fournisseurs-carte.v1") ?? "");
await pf.goto(`${BASE}/geodata`);
await pf.locator("[data-gd-mini-fond]").waitFor();
// Les fournisseurs saisis sont relus après le montage : attendre le fond MapTiler par défaut avant de lire la liste (sans changer le critère).
await attendu(pf.waitForFunction(() => document.querySelector("[data-gd-mini-fond]")?.getAttribute("data-gd-fond-actif") === "navigateur:maptiler:satellite", null, { timeout: 15_000 }), "avant « GeoData : fonds MapTiler et fournisseur saisi proposés ; nouvelle carte sur le fond … »");
const optionsFond = (await choixFonds(pf, true)).map((c) => c.texte);
check("GeoData : fonds MapTiler et fournisseur saisi proposés ; nouvelle carte sur le fond MapTiler par défaut", optionsFond.includes("MapTiler — Satellite") && optionsFond.includes("Fournisseur recette modifié") && (await fondActif(pf)) === "navigateur:maptiler:satellite", optionsFond.join(" | "));
await pf.locator("[data-gd-avis-fond]").waitFor({ timeout: 15_000 });
check("GeoData : tuiles du fond refusées → avis non bloquant, outils de la carte disponibles", (await pf.locator("[data-gd-erreur-carte]").count()) === 0 && !(await pf.locator("[data-gd-barre-outil='zoom-plus']").isDisabled()));
await pf.locator("[data-gd-avis-fond] button").filter({ hasText: "Fond neutre" }).click();
check("GeoData : retour au fond neutre en un geste", (await fondActif(pf)) === "neutre");
const appelsApi = [];
pf.on("request", (r) => { if (r.url().startsWith(`${BASE}/geodata/api`) && /cle-recette-geodata|cle-xyz/.test(`${r.url()} ${r.postData() ?? ""}`)) appelsApi.push(r.url()); });
await choisirFond(pf, "navigateur:fournisseur-recette:fond");
await volet(pf, "cartes");
await pf.locator("[data-gd-nom-carte]").fill(`Fond fournisseur ${suffixe}`);
await pf.locator("[data-gd-enregistrer-sous]").click();
await pf.locator("[data-gd-etat-enregistrement='enregistree']").waitFor();
check("carte enregistrée sur un fond de fournisseur : ni adresse ni clé envoyées à l'API Fadi", appelsApi.length === 0 && !stockage.includes("cle-recette-geodata"), appelsApi.join(", "));
await pf.goto(`${BASE}/parametres`);
await pf.locator("[data-fournisseur-supprimer='fournisseur-recette']").click();
check("Paramètres : fournisseur supprimé, MapTiler reste", (await pf.locator("[data-fournisseur='fournisseur-recette']").count()) === 0 && (await pf.locator("[data-fournisseur='maptiler']").count()) === 1);
check("fournisseurs de fonds : aucune erreur JavaScript", erreursFonds.length === 0, erreursFonds.slice(0, 3).join(" | "));
await ctxFonds.close();

// --- GEO 08 : un tiers ---
const tiers = await (await navigateur.newContext()).newPage();
await inscrire(tiers, `gd-bob-${suffixe}@example.test`);
const statutCarte = (await tiers.request.get(`${BASE}/geodata/api/cartes/${compositionAvant.id}`)).status();
const statutCouche = (await tiers.request.get(`${BASE}/geodata/api/couches/${coucheImportee.id}`)).status();
const statutFiche = (await tiers.request.get(`${BASE}${lienFiche}`)).status();
check("GEO 08 · un tiers : carte, couche privée et fiche d'export refusées (404)", statutCarte === 404 && statutCouche === 404 && statutFiche === 404, `${statutCarte}/${statutCouche}/${statutFiche}`);

// --- Carte robuste (P2) : tuiles d'une couche refusées → avis sur cette couche, la carte et ses outils restent ---
{
  const ctxRefus = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
  const pr = await ctxRefus.newPage();
  pr.on("pageerror", (e) => erreurs.push(e.message));
  await connecter(pr, alice);
  await pr.addInitScript(() => { try { localStorage.removeItem("geodata.derniere-carte"); } catch { /* sans stockage */ } });
  // Toutes les tuiles vectorielles des couches (et du contour d'arrivée) refusées par « le serveur ».
  await pr.route("**/geodata/api/tuiles/**", (r) => r.fulfill({ status: 403, body: "" }));
  await pr.goto(`${BASE}/geodata`);
  await pr.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
  await attendu(pr.waitForFunction(() => document.querySelector("[data-gd-moteur]")?.getAttribute("data-gd-etat-moteur") === "pret", null, { timeout: 20_000 }), "avant « P2 · contour d'arrivée refusé : aucune panne de la carte »");
  check("P2 · contour d'arrivée refusé : aucune panne de la carte", (await pr.locator("[data-gd-erreur-carte]").count()) === 0);
  await onglet(pr, "catalogue");
  await pr.locator("[data-gd-entete-categorie='test']").click();
  const carteRefus = pr.locator("[data-gd-couche-catalogue]").filter({ hasText: "Unités synthétiques (test)" });
  await carteRefus.waitFor();
  await carteRefus.locator("[data-gd-ajouter]").click();
  await attendu(pr.locator("[data-gd-avis-couches]").waitFor({ timeout: 15_000 }), "avant « P2 · tuiles d'une couche refusées : avis non bloquant qui nomme la couche, moteur prêt, … »");
  const etatMoteur = await pr.locator("[data-gd-moteur]").getAttribute("data-gd-etat-moteur");
  check("P2 · tuiles d'une couche refusées : avis non bloquant qui nomme la couche, moteur prêt, outils disponibles",
    (await pr.locator("[data-gd-avis-couches]").count()) === 1 && ((await pr.locator("[data-gd-avis-couches]").textContent()) ?? "").includes("Unités synthétiques") &&
    (await pr.locator("[data-gd-erreur-carte]").count()) === 0 && etatMoteur === "pret" && !(await pr.locator("[data-gd-barre-outil='zoom-plus']").isDisabled()), `moteur ${etatMoteur}`);
  await onglet(pr, "couches");
  check("P2 · panneau Couches : état « refusée » sur la couche", (await pr.locator("[data-gd-etat-couche='refusee']").count()) === 1);
  await pr.screenshot({ path: join(OUT, "p2-couche-refusee-1440.png") });
  await pr.locator("[data-gd-couche-active]").first().getByRole("button", { name: "Retirer", exact: true }).click().catch(() => undefined);
  await pr.waitForTimeout(300);
  check("P2 · avis oublié quand la couche quitte la carte", (await pr.locator("[data-gd-avis-couches]").count()) === 0);
  await ctxRefus.close();
}

// --- GEO 11 : sans WebGL ---
const sansGl = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--disable-gpu", "--disable-software-rasterizer", "--disable-webgl", "--disable-3d-apis"] }));
const p2 = await (await sansGl.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await connecter(p2, alice);
await p2.goto(`${BASE}/geodata`);
await p2.locator("[data-gd-erreur-carte]").waitFor({ timeout: 20_000 });
check("GEO 11 · sans WebGL : message explicite, pas d'animation de chargement sans fin", ((await p2.locator("[data-gd-erreur-carte]").textContent()) ?? "").includes("WebGL") && (await p2.getByText("Chargement de la carte…").count()) === 0);
await ouvrirRecherche(p2);
await p2.locator("[data-gd-recherche]").fill("Unité synthétique B");
await p2.locator("[data-gd-recherche]").press("Enter");
await p2.locator("[data-gd-resultat='002']").click();
await p2.locator("[data-gd-fiche='002']").waitFor();
check("GEO 11 · sans WebGL : recherche et fiche restent utilisables", true);
// Correction de la porte dev → tests (P2) : sans WebGL, une couche s'ajoute et sa table liste ses lignes.
await onglet(p2, "catalogue");
await p2.locator("[data-gd-entete-categorie='test']").click();
const ajouterSansGl = p2.locator("[data-gd-couche-catalogue]").filter({ hasText: "Unités synthétiques (test)" }).locator("[data-gd-ajouter]");
await ajouterSansGl.waitFor();
// La dernière carte rouverte peut déjà porter la couche (« Déjà sur la carte ») : l'ajout n'est fait que s'il est offert.
if (await ajouterSansGl.isEnabled()) await ajouterSansGl.click();
await onglet(p2, "couches");
await p2.locator("[data-gd-couche-active]").filter({ hasText: "Unités synthétiques" }).first().getByRole("button", { name: "Table" }).click();
await attendu(p2.waitForFunction(() => document.querySelectorAll("[data-gd-table] [data-gd-ligne]").length > 0, null, { timeout: 10_000 }), "avant « GEO 11 · sans WebGL : catalogue, ajout d'une couche et table de ses lignes utilisables »");
check("GEO 11 · sans WebGL : catalogue, ajout d'une couche et table de ses lignes utilisables", (await p2.locator("[data-gd-table] [data-gd-ligne]").count()) > 0 && (await p2.locator("[data-gd-moteur]").getAttribute("data-gd-etat-moteur")) === "sans-webgl");
// P7 : sans carte, Alt+O ouvre l'altitude au point avec le focus sur la longitude ; la lecture se fait par coordonnées.
await p2.locator("[data-gd-table]").getByRole("button", { name: "Fermer la table" }).click().catch(() => undefined);
await p2.locator("body").press("Alt+o");
await attendu(p2.waitForFunction(() => document.activeElement?.hasAttribute("data-gd-saisie-lon"), null, { timeout: 5000 }), "avant « P7 · sans WebGL : Alt+O met le focus sur la longitude de la saisie »");
check("P7 · sans WebGL : Alt+O met le focus sur la longitude de la saisie", await p2.evaluate(() => !!document.activeElement?.hasAttribute("data-gd-saisie-lon")));
// Une liste de jeux vide qui arrive après la demande efface la lecture (règle G14, geodata-terrain.mjs) : l'attendre d'abord.
await attendu(p2.locator("[data-gd-terrain-aucun], [data-gd-terrain-jeu]").first().waitFor({ state: "attached", timeout: 30_000 }), "avant « P7 · sans WebGL : l'altitude par coordonnées répond (valeur ou motif, jamais estimée) »");
await p2.keyboard.type("-7.6");
await p2.locator("[data-gd-saisie-lat]").fill("33.5");
await p2.keyboard.press("Enter");
await attendu(p2.locator("[data-gd-terrain-point]").waitFor({ timeout: 10_000 }), "avant « P7 · sans WebGL : l'altitude par coordonnées répond (valeur ou motif, jamais estimée) »");
check("P7 · sans WebGL : l'altitude par coordonnées répond (valeur ou motif, jamais estimée)", (await p2.locator("[data-gd-terrain-point]").count()) === 1);
await p2.screenshot({ path: join(OUT, "p7-sans-webgl-altitude.png") });
// P13 sans WebGL : l'analyse de site se fait par la fiche ou par coordonnées saisies.
await p2.evaluate(() => document.activeElement?.blur());
await p2.locator("body").press("Alt+q");
await attendu(p2.locator("[data-gd-site-lon]").waitFor({ state: "attached", timeout: 5000 }), "avant « P13 · sans WebGL : lecture de site par coordonnées saisies (sept rubriques) »");
await ouvrirLireLieu(p2);
await p2.locator("[data-gd-site-lon]").fill("-8.9");
await p2.locator("[data-gd-site-lat]").fill("30.1");
await p2.locator("[data-gd-site-coordonnees] button[type='submit']").click();
await attendu(p2.locator("[data-gd-site='ok']").waitFor({ timeout: 20_000 }), "avant « P13 · sans WebGL : lecture de site par coordonnées saisies (sept rubriques) »");
check("P13 · sans WebGL : lecture de site par coordonnées saisies (sept rubriques)", (await p2.locator("[data-gd-site-rubrique]").count()) === 7);
await sansGl.close();

// --- Prix immobiliers (lot P7, Concept Prix v1.1 §4–§6) : panneau du catalogue et section de la fiche ---
// Joué contre ce que la base contient : états et registre comparés aux réponses de l'API ; la section de la fiche n'est
// contrôlée que si la couche des prix affichés est publiée (relevé FeenWay de la commune, chargé par la chaîne
// d'import) — sinon le scénario le dit, sans rien inventer.
let routesPrix = false;
{
  const ctxPrix = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
  const pp = await ctxPrix.newPage();
  pp.on("pageerror", (e) => erreurs.push(e.message));
  const comptePrix = `gd-prix-${suffixe}@example.test`;
  await inscrire(pp, comptePrix);
  const lire = async (c) => { const r = await pp.request.get(`${BASE}/geodata/api${c}`); return { status: r.status(), body: await r.json().catch(() => null) }; };
  const espaces = (t) => (t ?? "").replace(/[  ]/g, " ").replace(/\s+/g, " ").trim();
  const etatPrix = await lire("/prix/couches");
  routesPrix = etatPrix.status === 200;
  // Scénario obligatoire (lot P8) : routes absentes, couche non publiée ou fiche sans prix = échec, jamais « non joué ».
  check("prix · API : GET /geodata/api/prix/couches servi", routesPrix, `statut ${etatPrix.status}`);
  if (routesPrix) {
    const sourcesPrix = (await lire("/prix/sources")).body?.sources ?? [];
    check("prix · API : registre réel en base, 9 sources (FeenWay active)", sourcesPrix.length === 9 && sourcesPrix.some((s) => s.cle === "feenway-barometre" && s.statut === "active"), `${sourcesPrix.length} source(s)`);
    const couchePrix = ((await lire("/catalogue")).body?.couches ?? []).find((c) => c.version?.source?.theme === "prix-immobiliers") ?? null;
    check("prix · catalogue : couche « Prix immobiliers affichés — FeenWay, Casablanca » publiée", couchePrix?.titre === "Prix immobiliers affichés — FeenWay, Casablanca", couchePrix ? couchePrix.titre : "aucune couche « prix-immobiliers »");
    await pp.goto(`${BASE}/geodata`);
    await pp.locator("[data-geodata-page]").waitFor();
    await onglet(pp, "catalogue");
    // Avec la couche publiée, le panneau vit dans sa catégorie (ouverte par le filtre) ; sinon dans la rubrique dédiée.
    if (couchePrix) await pp.locator("[data-gd-filtre-catalogue]").fill("prix-immobiliers");
    else await pp.locator("[data-gd-entete-categorie='prix']").click();
    await pp.locator("[data-gd-prix-panneau='pret']").waitFor({ timeout: 15_000 });
    check("prix · catalogue : panneau « Prix immobiliers »", (await pp.locator("section[aria-label='Prix immobiliers'][data-gd-prix-panneau='pret']").count()) === 1);
    const etatsAffiches = await pp.locator("[data-gd-prix-couche]").evaluateAll((as) => Object.fromEntries(as.map((a) => [a.getAttribute("data-gd-prix-couche"), a.getAttribute("data-gd-prix-couche-etat")])));
    const etatsApi = Object.fromEntries(etatPrix.body.couches.map((c) => [c.couche, c.etat]));
    check("prix · catalogue : les deux couches et leur état lu sur le serveur (icône + texte)", etatsAffiches.annonces === (etatsApi.annonces ?? "indisponible") && etatsAffiches.officielle === (etatsApi.officielle ?? "indisponible") && (await pp.locator("[data-gd-prix-couche] [data-gd-etat-prix] .gd-etat-prix-icone").count()) >= 2, JSON.stringify(etatsAffiches));
    const officielle = pp.locator("[data-gd-prix-couche='officielle']");
    const motifsOff = await officielle.locator(".gd-prix-motifs [data-gd-prix-motif]").evaluateAll((ms) => ms.map((m) => `${m.getAttribute("data-gd-prix-motif")}=${m.textContent}`));
    check("prix · catalogue : couche officielle « non autorisée », avec ses motifs (source bloquée)", etatsAffiches.officielle === "non-autorise" && ((await officielle.locator("[data-gd-etat-prix='non-autorise']").first().textContent()) ?? "").trim().length > 0 && motifsOff.some((m) => m.startsWith("source-bloquee=") && m.length > "source-bloquee=".length), motifsOff.join(" | "));
    const bloqueesOff = sourcesPrix.filter((s) => s.couche === "officielle" && !["active", "autorisee"].includes(s.statut)).length;
    const blocages = officielle.locator("[data-gd-prix-blocage]");
    const textesBlocages = (await blocages.allTextContents()).map(espaces);
    check("prix · catalogue : couche officielle — chaque source bloquée avec son motif et sa prochaine action", bloqueesOff === 4 && textesBlocages.length === bloqueesOff && textesBlocages.every((t) => t.includes("Motif :") && t.includes("Prochaine action :")), `${textesBlocages.length} affichée(s), ${bloqueesOff} attendue(s)`);
    await pp.locator("[data-gd-prix-sources-bouton]").click();
    await pp.locator("[data-gd-prix-sources]").waitFor();
    check("prix · « Sources et dossiers » : le registre en base, 9 sources, chaque source avec son statut", (await pp.locator("[data-gd-prix-source]").count()) === 9 && (await pp.locator("[data-gd-prix-source] [data-gd-prix-statut]").count()) === 9 && (await pp.locator("[data-gd-prix-source='feenway-barometre'][data-gd-prix-source-statut='active']").count()) === 1, `${await pp.locator("[data-gd-prix-source]").count()} source(s) affichée(s)`);
    const ficheApi = couchePrix ? (await lire(`/couches/${encodeURIComponent(couchePrix.id)}/objets/6141010`)).body : null;
    check("prix · API : la fiche de la commune 6141010 porte les prix publiés (16 rattachées + 50 quartiers)", ficheApi?.prixPublies?.lignes?.length === 16 && ficheApi?.prixPublies?.nonRattaches?.length === 50 &&!!ficheApi?.prixPublies?.editions?.length, ficheApi?.prixPublies ? `${ficheApi.prixPublies.lignes?.length} ligne(s), ${ficheApi.prixPublies.nonRattaches?.length} non rattachée(s)` : "aucun prixPublies");
    if (couchePrix && ficheApi?.prixPublies) {
      await pp.locator(`[data-gd-ajouter='${couchePrix.id}']`).click();
      await onglet(pp, "couches");
      await pp.locator(`[data-gd-couche-active='${couchePrix.id}']`).getByRole("button", { name: "Table" }).click();
      await pp.locator("[data-gd-table] [data-gd-ligne='6141010']").getByRole("button", { name: /Fiche|Voir la fiche/ }).click();
      const section = pp.locator("[data-gd-prix-section='6141010']");
      await section.waitFor({ timeout: 15_000 });
      check("prix · fiche : objet « Commune de Casablanca » (6141010) de la couche FeenWay, section « Prix immobiliers affichés »", ((await pp.locator("[data-gd-fiche='6141010']").textContent()) ?? "").includes("Commune de Casablanca") && espaces(await section.locator("h4").first().textContent()) === "Prix immobiliers affichés");
      const venteApp = espaces(await section.locator("[data-gd-prix-ville='vente'] [data-gd-prix-ligne='vente|appartement']").textContent().catch(() => ""));
      const locApp = espaces(await section.locator("[data-gd-prix-ville='location'] [data-gd-prix-ligne='location|appartement']").textContent().catch(() => ""));
      const enteteVente = espaces(await section.locator("[data-gd-prix-ville='vente'] thead").textContent().catch(() => ""));
      const enteteLoc = espaces(await section.locator("[data-gd-prix-ville='location'] thead").textContent().catch(() => ""));
      check("prix · fiche : commune — appartements à vendre 14 000 MAD/m², 16 802 annonces", venteApp.includes("14 000") && venteApp.includes("16 802") && enteteVente.includes("MAD/m²"), `${venteApp} [${enteteVente}]`);
      check("prix · fiche : commune — appartements à louer 8 500 MAD/mois, 25 431 annonces", locApp.includes("8 500") && locApp.includes("25 431") && enteteLoc.includes("MAD/mois"), `${locApp} [${enteteLoc}]`);
      const enTete = espaces(await section.locator("[data-gd-prix-edition]").first().textContent());
      const texteSection = espaces(await section.textContent());
      check("prix · fiche : en-tête — éditeur FeenWay, attribution « Source : FeenWay » avec lien, prix demandés et effectifs = annonces", (await section.locator("[data-gd-prix-attribution] a[href^='https://www.feenway.com/']").count()) >= 1 && enTete.includes("FeenWay") && espaces(await section.locator("[data-gd-prix-attribution]").first().textContent()).includes("Source : FeenWay") && texteSection.includes("pas des prix de transaction") && texteSection.includes("pas des biens distincts"), enTete.slice(0, 160));
      // La même fiche sur un écran en anglais : milliers à la virgule, décimales au point, valeurs identiques.
      const pa = await ctxPrix.newPage();
      pa.on("pageerror", (e) => erreurs.push(e.message));
      await pa.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
      await pa.goto(`${BASE}/geodata`);
      await pa.locator("[data-geodata-page]").waitFor();
      await onglet(pa, "catalogue");
      await pa.locator("[data-gd-filtre-catalogue]").fill("prix-immobiliers");
      await pa.locator(`[data-gd-ajouter='${couchePrix.id}']`).click();
      await onglet(pa, "couches");
      await pa.locator(`[data-gd-couche-active='${couchePrix.id}']`).getByRole("button", { name: "Table" }).click();
      await pa.locator("[data-gd-table] [data-gd-ligne='6141010'] button").last().click();
      const fiche = pa.locator("[data-gd-prix-section='6141010']");
      await fiche.waitFor({ timeout: 15_000 });
      const lignesEn = (await fiche.locator("[data-gd-prix-ville] tbody tr").allTextContents()).map(espaces).join(" | ");
      check("prix · anglais : milliers à la virgule, tendances au point décimal", lignesEn.includes("16,802") && lignesEn.includes("14,000") && /\d\.\d %/.test(lignesEn) && !/\d,\d{1,2}(?!\d)/.test(lignesEn), lignesEn.slice(0, 240));
      await pa.screenshot({ path: join(OUT, "20c-prix-anglais.png") });
      await pa.close();
      await pp.evaluate(() => localStorage.setItem("fadi.langue", "fr"));
      const nV = await section.locator("[data-gd-prix-quartiers='vente'] tbody [data-gd-prix-quartier]").count();
      const nL = await section.locator("[data-gd-prix-quartiers='location'] tbody [data-gd-prix-quartier]").count();
      check("prix · fiche : quartiers commerciaux non rattachés — 25 à la vente + 25 à la location, sans polygone", nV === 25 && nL === 25, `${nV} + ${nL}`);
      // Montant abrégé par l'éditeur (Racine, « 3,3M DH ») : marque ≈ et texte d'origine au survol.
      const racine = section.locator("[data-gd-prix-quartiers='vente'] tbody [data-gd-prix-quartier='Racine'] td[data-gd-prix-approximatif]").first();
      const racineTexte = espaces(await racine.textContent().catch(() => ""));
      const racineTitre = (await racine.locator("abbr").getAttribute("title").catch(() => null)) ?? "";
      check("prix · fiche : montant abrégé marqué ≈ (Racine, 3,3M à l'origine)", racineTexte.startsWith("≈") && racineTexte.includes("3 300 000") && racineTitre.includes("3,3M"), `${racineTexte} — ${racineTitre}`);
      const sidiMoumen = section.locator("[data-gd-prix-quartiers='vente'] tbody [data-gd-prix-quartier='Sidi Moumen'] td").last();
      check("prix · fiche : tendance non publiée par FeenWay (Sidi Moumen, vente) écrite « non publiée », jamais 0", espaces(await sidiMoumen.textContent().catch(() => "")) === "non publiée" && (await sidiMoumen.getAttribute("data-absente").catch(() => null)) === "", espaces(await sidiMoumen.textContent().catch(() => "")));
      const absents = await section.locator("[data-gd-prix-quartiers] td[data-absente]").allTextContents();
      check("prix · fiche : valeur non publiée écrite en toutes lettres, jamais 0", absents.length >= 1 && absents.every((t) => /non publiée?/.test(t)), `${absents.length} : ${absents.slice(0, 3).join(" | ")}`);
      const nomFiltre = espaces(await section.locator("[data-gd-prix-quartiers='vente'] tbody [data-gd-prix-quartier] th").first().textContent());
      await section.locator("[data-gd-prix-filtre]").fill(nomFiltre);
      check("prix · fiche : le filtre texte réduit les deux tableaux", (await section.locator("[data-gd-prix-quartiers='vente'] tbody [data-gd-prix-quartier]").count()) >= 1 && (await section.locator("[data-gd-prix-quartiers='vente'] tbody [data-gd-prix-quartier]").count()) < 25, nomFiltre);
      await section.locator("[data-gd-prix-filtre]").fill("");
      const triM2 = section.locator("[data-gd-prix-quartiers='vente'] [data-gd-prix-tri='prixM2']");
      await triM2.focus();
      await pp.keyboard.press("Enter");
      const sens1 = await triM2.locator("xpath=..").getAttribute("aria-sort");
      await pp.keyboard.press("Enter");
      const sens2 = await triM2.locator("xpath=..").getAttribute("aria-sort");
      check("prix · fiche : tri au clavier, sens annoncé (aria-sort)", sens1 === "descending" && sens2 === "ascending", `${sens1} → ${sens2}`);
      // Comparaison : aucune référence officielle autorisée (couche officielle non autorisée) → impossible, raison donnée.
      const compApi = (await lire("/prix/comparaison?code=6141010&type=appartement&transaction=vente")).body;
      await attendu(pp.waitForFunction(() => !["chargement", null].includes(document.querySelector("[data-gd-prix-comparaison]")?.getAttribute("data-gd-prix-comparaison") ?? null), null, { timeout: 15_000 }), "avant « prix · comparaison : « Comparaison impossible » (aucune référence officielle) »");
      const comp = await section.locator("[data-gd-prix-comparaison]").getAttribute("data-gd-prix-comparaison");
      const texteComp = espaces(await section.locator("[data-gd-prix-comparaison-impossible]").textContent().catch(() => ""));
      check("prix · comparaison : « Comparaison impossible » (aucune référence officielle)", comp === "impossible" && texteComp.includes("Comparaison impossible") && compApi?.comparable === false, `${comp} ; API ${JSON.stringify({ comparable: compApi?.comparable, motif: compApi?.motif, dimensions: compApi?.dimensionsIncompatibles })}`);
      const dimensions = await section.locator("[data-gd-prix-dimension]").count();
      check("prix · comparaison : la raison est affichée (dimensions en cause ou motif du serveur, ici l'absence de référence officielle)", dimensions >= 1 || /référence officielle/i.test(texteComp.replace("Comparaison impossible", "")), texteComp);
      await attendu(pp.waitForFunction(() => document.querySelector("[data-gd-prix-cellules]")?.getAttribute("data-gd-prix-cellules") !== "chargement", null, { timeout: 15_000 }), "avant « prix · instantané : « Aucun instantané publié » avec son état »");
      const cel = await section.locator("[data-gd-prix-cellules]").getAttribute("data-gd-prix-cellules");
      check("prix · instantané : « Aucun instantané publié » avec son état", cel === "aucun" && (await section.locator("[data-gd-prix-sans-instantane] [data-gd-etat-prix]").count()) === 1 && espaces(await section.locator("[data-gd-prix-sans-instantane]").textContent()).includes("Aucun instantané publié"), cel ?? "");
      // Export : le lien n'est offert qu'aux comptes qui ont la capacité serveur « prix-exporter » (un rôle GeoData).
      const capacitesPrix = etatPrix.body.capacites ?? [];
      const lienExport = await section.locator("[data-gd-prix-export]").count();
      const statutSansRole = lienExport ? (await pp.request.get(`${BASE}${await section.locator("[data-gd-prix-export]").first().getAttribute("href")}`)).status() : null;
      check("prix · export : lien offert seulement si le serveur l'autorise (compte sans rôle GeoData)", capacitesPrix.includes("prix-exporter") ? lienExport >= 1 : lienExport === 0, `capacités ${JSON.stringify(capacitesPrix)} ; lien ${lienExport ? `affiché → ${statutSansRole}` : "absent"}`);
      // Compte doté d'un rôle (capacité « prix-exporter ») : CSV de l'agrégat publié, attribution dans chaque ligne.
      npmApi("geodata:role", ["--email", comptePrix, "--role", "gestionnaire-donnees"]);
      const versionPrix = ficheApi.prixPublies.editions[0].versionId;
      const csv = await pp.request.get(`${BASE}/geodata/api/prix/export?format=csv&versionId=${encodeURIComponent(versionPrix)}`);
      const lignesCsv = csv.status() === 200 ? (await csv.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/) : [];
      check("prix · export CSV de l'agrégat publié (66 lignes), attribution « Source : FeenWay » incluse", csv.status() === 200 && /text\/csv/.test(csv.headers()["content-type"] ?? "") && lignesCsv.length === 67 && lignesCsv.slice(1).every((l) => l.includes("Source : FeenWay")), `${csv.status()} ; ${lignesCsv.length} ligne(s) ; ${(lignesCsv[1] ?? "").slice(0, 120)}`);
      await pp.screenshot({ path: join(OUT, "20-prix-fiche.png") });
      // Téléphone (390 px) : détails en feuille pleine largeur, aucun défilement horizontal (page ni feuille).
      await pp.setViewportSize({ width: 390, height: 844 });
      await pp.waitForTimeout(400);
      // Pleine largeur = largeur de l'espace GeoData (le rail de navigation générale de Fadi, 60 px, reste au téléphone).
      const debord = await pp.evaluate(() => { const v = document.querySelector("[data-gd-prix-section]")?.closest(".gd-volet"); const d = document.scrollingElement; const g = document.querySelector("[data-geodata-page]")?.getBoundingClientRect(); return v && g ? { sw: v.scrollWidth, cw: v.clientWidth, l: Math.round(v.getBoundingClientRect().width), espace: Math.round(g.width), page: d.scrollWidth, vue: window.innerWidth } : null; });
      check("prix · téléphone 390 px : feuille sur toute la largeur de l'espace GeoData, tableaux et page sans défilement horizontal", !!debord && debord.sw <= debord.cw + 1 && debord.l >= debord.espace - 2 && debord.page <= debord.vue, JSON.stringify(debord));
      await pp.screenshot({ path: join(OUT, "20b-prix-telephone.png") });
    }
  }
  await ctxPrix.close();
}

// --- Interface anglaise : aucun résidu français hors données ---
const en = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await en.goto(`${BASE}/inscription`);
await en.locator("[data-choix-langue]").selectOption("en");
await en.waitForFunction(() => document.documentElement.lang === "en");
await inscrireDansLaPage(en, `gd-en-${suffixe}@example.test`, MDP, BASE, { dejaSurLaPage: true });
await en.waitForURL(/\/(accueil|projets)/);
const FR = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|est|sont|pour|avec|aucun|aucune|sans|dans|sur|au|aux|et|ou|ce|cette|vos|votre|carte|couche|valeur)\b/i;
const residus = new Set();
async function releve() {
  await en.waitForTimeout(800);
  for (const t of await en.evaluate(() => {
    const out = [];
    const exclu = (n) => { for (let e = n.parentElement; e; e = e.parentElement) { if (e.getAttribute("translate") === "no" || ["SCRIPT", "STYLE", "TEXTAREA", "CODE", "OPTION"].includes(e.tagName) || e.classList.contains("maplibregl-ctrl-attrib")) return true; const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden") return true; } return false; };
    const w = document.createTreeWalker(document.querySelector("[data-geodata-page]"), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.replace(/\s+/g, " ").trim(); if (t.length >= 3 && !exclu(n)) out.push(t); }
    for (const e of document.querySelectorAll("[data-geodata-page] [aria-label], [data-geodata-page] [placeholder], [data-geodata-page] [title]")) for (const a of ["aria-label", "placeholder", "title"]) { const v = e.getAttribute(a); if (v && v.length >= 3) out.push(v); }
    return out;
  })) if (FR.test(t)) residus.add(t);
}
await en.goto(`${BASE}/geodata`);
await en.locator("[data-geodata-page]").waitFor();
await attendu(en.locator("[data-gd-accueil]").waitFor({ timeout: 10_000 }), "avant « interface anglaise : consigne d'arrivée traduite (P1) »");
if (await en.locator("[data-gd-accueil]").count()) check("interface anglaise : consigne d'arrivée traduite (P1)", ((await en.locator("[data-gd-accueil] h2").textContent()) ?? "") === "Welcome to GeoData" && ((await en.locator("[data-gd-accueil-catalogue]").textContent()) ?? "").trim() === "Open the catalogue");
await releve();
for (const v of ["donnees", "cartes", "etudes", "import", "export"]) { await volet(en, v); await releve(); }
for (const e of ["collection:nouveau", "collection:ouvrir"]) { await entreeMenu(en, e); await en.locator("[data-gd-collection-panneau]").waitFor(); await releve(); }
await en.locator("[data-gd-mini-fond]").click(); await releve(); await en.keyboard.press("Escape");
await deplierFil(en); await releve();
check("interface anglaise (D-GD-38) : ≡ et son panneau nommés en anglais", (await en.locator("[data-gd-mini-navigation]").getAttribute("title")) === "Administrative navigation" && (await en.locator("[data-gd-navigation-flottante]").getAttribute("aria-label")) === "Administrative navigation");
await en.locator("[data-gd-mini-navigation]").click();
await en.locator("[data-gd-mini-champs]").click(); await attendu(en.locator("[data-gd-champs]").waitFor({ timeout: 10_000 }), "avant « interface anglaise : panneau « Prix immobiliers » relevé (couches, motifs, sources et … »"); await releve(); await en.locator("[data-gd-mini-champs]").click();
await menuCartes(en); await releve(); await en.locator("[data-gd-menu]").click();
for (const o of ["chiffres-cles", "tableaux", "cee", "concepts"]) { await en.locator(`[data-gd-onglet-page="${o}"]`).click(); await en.locator(`[data-gd-tableau-bord="${o}"]`).waitFor(); await en.waitForTimeout(1200); await releve(); }
await en.locator("[data-gd-concepts-langue='ar']").click(); await releve();
await en.locator('[data-gd-onglet-page="cartes"]').click();
await onglet(en, "catalogue"); await en.locator("[data-gd-type='imagerie']").click(); await releve(); await en.locator("[data-gd-type='vecteurs']").click();
for (const o of ["couches", "legende"]) { await onglet(en, o); await releve(); }
// Prix immobiliers (lots P7–P8) : panneau du catalogue (couches, motifs, sources bloquées) et registre des sources, en
// anglais ; obligatoire (routes absentes : déjà en échec plus haut).
if (routesPrix) {
  await onglet(en, "catalogue");
  await en.locator("[data-gd-filtre-catalogue]").fill("prix-immobiliers");
  const entetePrix = en.locator("[data-gd-entete-categorie='prix']");
  if (!(await en.locator("[data-gd-prix-panneau='pret']").count()) && (await entetePrix.count())) await entetePrix.click();
  await en.locator("[data-gd-prix-panneau='pret']").waitFor({ timeout: 15_000 });
  const residusAvant = residus.size;
  await releve();
  await en.locator("[data-gd-prix-sources-bouton]").click();
  await en.locator("[data-gd-prix-sources]").waitFor();
  await releve();
  check("interface anglaise : panneau « Prix immobiliers » relevé (couches, motifs, sources et dossiers) sans résidu français", (await en.locator("[data-gd-prix-panneau='pret']").getAttribute("aria-label")) === "Property prices" && residus.size === residusAvant, `aria-label ${await en.locator("[data-gd-prix-panneau='pret']").getAttribute("aria-label")} ; ${[...residus].slice(residusAvant, residusAvant + 5).join(" | ")}`);
}
writeFileSync(join(OUT, "residus-anglais.txt"), [...residus].join("\n"));
check("interface anglaise : aucun texte d'interface resté en français", residus.size === 0, [...residus].slice(0, 8).join(" | "));

await en.setViewportSize({ width: 390, height: 844 });
await en.goto(`${BASE}/geodata/source`);
const boutonGuideEn = en.getByRole("button", { name: "User guide", exact: true });
await boutonGuideEn.click();
const guideEn = en.getByRole("dialog", { name: "User guide" });
await ouvrirVueSource(en, "registre");
const boiteGuideEn = await guideEn.boundingBox();
check("Guide Source anglais sur téléphone : onglets accessibles et aide du registre dans la fenêtre",
  (await guideEn.locator("article h3").textContent()) === "Source registry"
  && boiteGuideEn && boiteGuideEn.x >= 0 && boiteGuideEn.x + boiteGuideEn.width <= 391);
const [fichierGuideEn] = await Promise.all([
  en.waitForEvent("download"),
  guideEn.getByRole("button", { name: "Download the guide (.md)" }).click(),
]);
const nomGuideEn = "Fadi-GeoData-Source-Guide-Utilisateur.en.md";
check("Guide Source anglais : le téléchargement reprend le document livré en anglais",
  fichierGuideEn.suggestedFilename() === nomGuideEn
  && readFileSync(await fichierGuideEn.path()).equals(readFileSync(join(RACINE, "apps/web/src/modules/geodata/panneaux", nomGuideEn))));
await en.keyboard.press("Escape");
check("Guide Source anglais sur téléphone : retour du focus", await boutonGuideEn.evaluate((b) => b === document.activeElement));

// E57 : champs réels lus depuis leur version publiée (pluie mensuelle CHIRPS, vent Global Wind Atlas), par la chaîne de livraison.
{
  for (const fiche of ["chirps-mar-precipitations-mensuelles-2025", "gwa-mar-vent-100m"]) npmApi("geodata:import-reference", ["--fiche", fiche, "--livraison"]);
  const bilan = npmApi("geodata:import-reference", ["--archiver"]).split("\n").find((l) => l.startsWith("Champs (SU-6b)")) ?? "";
  check("E57 · la chaîne charge les champs dont la source a une version publiée", /couches 2 chargées|\b[23] inchangées/.test(bilan), bilan);
  const p = await en.context().newPage();
  p.on("pageerror", (e) => erreurs.push(e.message));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto(`${BASE}/geodata?lat=31.5&lon=-7&z=5`);
  await p.locator("[data-gd-moteur]").waitFor({ timeout: 40_000 });
  const basculer = async () => { await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press("Alt+f"); };
  const ouvrir = async (id) => { await basculer(); await p.locator(`[data-gd-champ="${id}"]`).click({ timeout: 15_000 }); await p.locator(`[data-gd-champ-ouvert="${id}"]`).waitFor({ timeout: 20_000 }); };
  await ouvrir("pluie-mensuelle-2025");
  check("E57 · la grandeur, le mois et la mention se lisent en anglais", /Monthly precipitation total/.test(await p.locator("[data-gd-champ-ouvert]").innerText()) && (await p.locator("[data-gd-champ-instant] option").first().textContent()) === "January 2025");
  await basculer();
  const carte = p.locator("[data-gd-champ-sur-carte]");
  await carte.waitFor();
  check("E57 · volet fermé, le champ reste sur la carte ; au téléphone sa légende tient en une ligne, mois et mention visibles",
    (await p.locator("[data-gd-champ-deplier]").count()) === 1 && /January 2025\s*estimate \(E1\)/.test(await carte.innerText()) && (await carte.boundingBox()).height < 60
    && (await p.locator("[data-gd-moteur]").getAttribute("data-gd-champ-carte")) === "valeurs");
  await p.locator("[data-gd-champ-deplier]").click();
  const bornes = () => p.locator("[data-gd-champ-legende]").innerText();
  const [avant, mois] = [await bornes(), p.locator("[data-gd-champ-periode]")];
  await p.waitForTimeout(1300);
  check("E57 · la lecture ne démarre jamais seule", (await mois.innerText()) === "January 2025");
  await p.locator("[data-gd-champ-animation]").click();
  await p.waitForFunction(() => document.querySelector("[data-gd-champ-periode]")?.textContent !== "January 2025", null, { timeout: 10_000 });
  check("E57 · animation : la mention reste, l'échelle ne change pas", (await bornes()) === avant && (await carte.locator("[data-gd-champ-mention]").innerText()) === "estimate (E1)");
  await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  check("E57 · page cachée : la lecture s'arrête", (await p.locator("[data-gd-champ-animation]").getAttribute("aria-pressed")) === "false");
  await p.evaluate(() => { delete document.hidden; });
  const boite = await p.locator("[data-gd-moteur]").boundingBox();
  const toucher = (x, y) => p.mouse.click(boite.x + boite.width * x, boite.y + boite.height * y);
  await toucher(0.5, 0.4);
  await attendu(p.locator("[data-gd-champ-point-touche='valeur']").waitFor({ timeout: 5000 }), "avant « E57 · toucher la carte lit la valeur du champ »");
  check("E57 · toucher la carte lit la valeur du champ", /At the touched point: [\d.]+ mm/.test(await carte.innerText()), await carte.innerText());
  await toucher(0.1, 0.35);
  check("E57 · hors couverture : « not evaluated », jamais zéro", (await p.locator("[data-gd-champ-point-touche='non-evalue']").count()) === 1);
  await ouvrir("vent-moyen-100m");
  check("E57 · une seule moyenne : rien à animer", (await p.locator("[data-gd-champ-un-instant]").count()) === 1 && (await p.locator("[data-gd-champ-animation]").count()) === 0);
  await basculer();
  await p.locator("[data-gd-champ-deplier]").click();
  await p.locator("[data-gd-champ-retirer]").click();
  check("E57 · le champ se retire de la carte", (await carte.count()) === 0 && !(await p.locator("[data-gd-moteur]").getAttribute("data-gd-champ-carte")));
  await p.close();
}

check("aucun appel à l'API d'un projet depuis GeoData", appelsProjet.length === 0, appelsProjet.slice(0, 3).join(", "));
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.slice(0, 3).join(" | "));
await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : "\nRecette GeoData : tout est conforme.");
process.exit(echecs ? 1 : 0);
