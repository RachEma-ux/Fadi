#!/usr/bin/env node
/**
 * Recette « GeoData en panne » (GWS-300) : base jetable, application construite, seconde API de la recette (PANNES_PORT)
 * branchée sur un fournisseur OpenStreetMap simulé (`lib-osm-simule.mjs`). Chaque cas est lu à l'écran, puis sa reprise :
 *
 * 1. fournisseur en panne (503) : zones « non évaluées » avec le motif, aucun objet ; reprise dès la fin du recul ;
 * 2. deux analyses demandées à la fois par un compte : la seconde est refusée et le dit, puis aboutit ;
 * 3. analyse annulée (onglet fermé) : calcul arrêté en base, rien d'enregistré, le compte peut recalculer ;
 * 4. réseau coupé : lecture et analyse le disent, sans redemander sans fin ; la lecture repart seule au retour ;
 * 5. fournisseur muet : un seul délai pour tout le bloc, puis reprise ;
 * 6. analyse trop longue : « Non évaluée » au bout du délai, rien d'enregistré, puis elle aboutit ;
 * 7. quota du jour atteint : rien ne part, le cache reste servi ; quota relevé par l'exploitant : la zone se lit.
 *
 * Aucune attente au hasard : la recette tient elle-même le verrou de la zone analysée et le comportement du fournisseur.
 *
 *   FADI_RECETTE_JETABLE=oui DATABASE_URL=… BASE_URL=http://localhost:3001 OUT=atelier-captures/geodata-pannes \
 *     node apps/web/e2e/geodata-pannes.mjs
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { ouvrirFournisseur } from "./lib-osm-simule.mjs";
import { garderInterception } from "./lib-interception-stable.mjs";

const RACINE = fileURLToPath(new URL("../../../", import.meta.url));
const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const PORT = Number(process.env.PANNES_PORT ?? 3017);
const SITE = `http://localhost:${PORT}`;
const OUT = process.env.OUT ?? "atelier-captures/geodata-pannes";
const MDP = "geodata-recette-123";
const DELAI_SIMULE_MS = 2_000, RECUL_S = 60, DELAI_CALCUL_S = 10;
/** Requêtes que la recette fait avant le quota : panne 1, zone A 9, zone B 9, silence 1, zone C 9. */
const REQUETES = 29;
assert.equal(process.env.FADI_RECETTE_JETABLE, "oui", "Base jetable exigée (FADI_RECETTE_JETABLE=oui).");
assert([new URL(BASE).hostname, new URL(process.env.DATABASE_URL).hostname].every((h) => ["localhost", "127.0.0.1"].includes(h)));
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`); if (!ok) echecs++; };
const secondes = (ms) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
async function jusqua(quoi, lire, delai = 30_000) {
  for (const fin = Date.now() + delai; Date.now() < fin;) {
    const v = await lire();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Délai dépassé : ${quoi}.`);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const verrou = new pg.Client({ connectionString: process.env.DATABASE_URL });
const fournisseur = await ouvrirFournisseur();
let api = null, journalApi = "";
async function demarrer(budget) {
  api = spawn(process.execPath, ["--import", join(RACINE, "apps/web/e2e/lib-osm-simule.mjs"), join(RACINE, "apps/api/dist/server.js")], {
    cwd: RACINE, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: String(PORT), WEB_ORIGIN: SITE, APP_PUBLIC_URL: SITE, WEB_DIST: process.env.WEB_DIST ?? "apps/web/dist", GEODATA_IMPORT_AUTO: "non", ACCOUNT_WORKERS: "0",
      OSM_OVERPASS_URL: "https://overpass.private.coffee/api/interpreter", OSM_OVERPASS_BUDGET_JOUR: String(budget),
      FADI_OSM_SIMULE: fournisseur.url, FADI_OSM_SIMULE_DELAI_MS: String(DELAI_SIMULE_MS) },
  });
  for (const flux of [api.stdout, api.stderr]) flux.on("data", (b) => { journalApi = (journalApi + b).slice(-4000); });
  await jusqua("API de la recette démarrée", async () => { assert.equal(api.exitCode, null, journalApi); return fetch(`${SITE}/health`).then((r) => r.ok, () => false); }, 60_000);
}
async function arreter() {
  if (!api || api.exitCode !== null) return;
  const fin = new Promise((r) => api.once("exit", r));
  api.kill("SIGTERM");
  await fin;
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const contexte = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", timezoneId: "Europe/Zurich" });
const erreurs = [];

const ouvrir = async ({ horloge = false, interception = false } = {}) => {
  const p = await contexte.newPage();
  if (interception) await garderInterception(p);
  if (horloge) await p.clock.install();
  p.on("pageerror", (e) => erreurs.push(e.message));
  await p.goto(`${SITE}/geodata`);
  await p.locator(".maplibregl-canvas").waitFor();
  await p.locator("[data-gd-donnees]").click();
  await p.locator("[data-gd-catalogue]").waitFor();
  return p;
};
const etudes = async (p) => {
  await p.locator("[data-gd-menu]").click();
  await p.locator("[data-gd-volet='etudes']").click();
  await p.locator("[data-gd-volet-ouvert='etudes']").waitFor();
  // La liste des zones est une section pliée du volet.
  const zones = p.locator("[data-gd-section-etudes='zones']");
  if (!(await zones.evaluate((e) => e.open))) await zones.locator("> summary").click();
};
const zone = (p, nom) => p.locator("[data-gd-zone]").filter({ hasText: nom });
const centrer = (p, nom) => zone(p, nom).getByRole("button", { name: "Centrer", exact: true }).click();
/** Onglet prêt à analyser : couche synthétique posée, volet Études ouvert. */
const ongletAnalyse = async () => {
  const p = await ouvrir();
  await p.locator("[data-gd-entete-categorie='test']").click();
  await p.locator("[data-gd-couche-catalogue]").filter({ hasText: "Unités synthétiques (test)" }).locator("[data-gd-ajouter]").click();
  await etudes(p);
  await zone(p, "Pré Nord").locator("[data-gd-analyser]").waitFor();
  return p;
};
const analyser = (p) => zone(p, "Pré Nord").locator("[data-gd-analyser]").click();
const issue = async (p, etat, delai = 30_000) => { const l = zone(p, "Pré Nord").locator(`[data-gd-calcul='${etat}']`); await l.waitFor({ timeout: delai }); return (await l.textContent()).trim(); };

const maillesVoirie = (url) => url.origin === SITE && url.pathname === "/geodata/api/osm/voirie/mailles";
const estLectureVoirie = (r) => r.method() === "GET" && maillesVoirie(new URL(r.url()));
const carteOsm = (p) => p.locator("[data-gd-osm='voirie']");
const basculer = (p) => p.locator("[data-gd-osm-basculer='voirie']").click();
/** Lecture finie : résumé, motifs affichés et nombre d'objets. */
const attendreMotif = (p) => carteOsm(p).locator("[data-gd-osm-non-evaluee]").first().waitFor();
const lectureOsm = async (p) => {
  const carte = carteOsm(p);
  await carte.locator("[data-gd-osm-resume]").filter({ hasNotText: "Lecture en cours" }).filter({ hasNotText: "Non lue." }).waitFor();
  return { resume: (await carte.locator("[data-gd-osm-resume]").textContent()).trim(), motifs: (await carte.locator("[data-gd-osm-non-evaluee]").allTextContents()).map((t) => t.trim()) };
};
/** Reprise par le geste de la personne : retirer la couche puis la remettre, jusqu'à ce que tout le bloc se lise. */
const reprendre = (p) => jusqua("reprise de la voirie", async () => {
  await basculer(p);
  await carteOsm(p).getByRole("button", { name: "Ajouter à la carte" }).waitFor();
  await basculer(p);
  const l = await lectureOsm(p);
  return l.motifs.length === 0 && l.resume.startsWith("9 zones lues sur 9") ? l : null;
}, 90_000);

try {
  await db.connect();
  await verrou.connect();
  // Le quota repart à minuit, heure suisse, comme dans l'API (debutJourSuisse).
  const requetesDuJour = async () => (await db.query("SELECT count(*)::int AS n FROM geodata_osm_requetes WHERE faite_le >= date_trunc('day', now() AT TIME ZONE 'Europe/Zurich') AT TIME ZONE 'Europe/Zurich'")).rows[0].n;
  const analyses = async () => (await db.query("SELECT count(*)::int AS n FROM geodata_analyses WHERE auteur_id = (SELECT id FROM users WHERE email = $1)", [compte])).rows[0].n;
  const dejaFaites = await requetesDuJour();

  // --- Amorçage : compte, jeu synthétique publié par la chaîne administrative, deux zones ---
  const compte = `gd-pannes-${Date.now().toString(36)}@example.test`;
  const premiere = await contexte.newPage();
  await inscrireDansLaPage(premiere, compte, MDP, BASE);
  await premiere.waitForURL(/\/(accueil|projets)/);
  await premiere.close();
  const cli = (script, ...args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, encoding: "utf8" });
  for (const role of ["gestionnaire-donnees", "responsable-publication"]) cli("geodata:role", "--email", compte, "--role", role);
  const corpus = join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites");
  cli("geodata:import-reference", "--fiche", `${corpus}.fiche.json`, "--fichier", `${corpus}.geojson`, "--preparateur", compte, "--publier-par", compte);
  await demarrer(dejaFaites + REQUETES);
  // Seule page dont la recette intercepte des demandes (fin de recette). Les deux autres onglets restent comme chez une personne :
  // l'interception retarderait de plusieurs secondes la coupure de la demande à leur fermeture (étape 3).
  const page = await ouvrir({ horloge: true, interception: true });
  await etudes(page);
  const parCoordonnees = page.locator("[data-gd-zone-par-coordonnees]");
  await parCoordonnees.locator("summary").click();
  for (const [nom, ouest, sud] of [["Pré Nord", -8.9, 30.1], ["Pré Sud", -8.7, 30.1], ["Pré Est", -8.5, 30.1], ["Pré Ouest", -8.5, 30.3]]) {
    const champs = parCoordonnees.locator("input");
    for (const [i, v] of [ouest, sud, ouest + 0.004, sud + 0.003, nom].entries()) await champs.nth(i).fill(typeof v === "number" ? v.toFixed(3) : v);
    await parCoordonnees.getByRole("button", { name: "Créer la zone" }).click();
    await zone(page, nom).waitFor();
  }
  const idZoneA = await zone(page, "Pré Nord").getAttribute("data-gd-zone");
  /** Tient la zone A : son analyse s'arrête en base, au milieu de son travail, jusqu'à `rendre`. */
  const tenir = async () => { await verrou.query("BEGIN"); await verrou.query("SELECT id FROM geodata_zones WHERE id = $1 FOR UPDATE", [idZoneA]); };
  const rendre = () => verrou.query("ROLLBACK");
  const retenues = async () => (await verrou.query("SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND locktype = 'transactionid' AND transactionid = pg_current_xact_id_if_assigned()::xid")).rows[0].n;
  const calculRetenu = () => jusqua("calcul retenu en base", async () => (await retenues()) === 1);

  // --- 1. Fournisseur en panne ---
  await centrer(page, "Pré Nord");
  await page.locator("[data-gd-entete-categorie='contexte-osm']").click();
  await page.locator("[data-gd-osm-plier='voirie']").click();
  await carteOsm(page).locator("[data-gd-osm-resume]").filter({ hasText: "Non affichée." }).waitFor();
  fournisseur.mode = "panne";
  await basculer(page);
  const panne = await lectureOsm(page);
  check("panne du fournisseur : dite avec son motif, sans objet ni valeur, une seule requête partie",
    panne.resume === "Non évaluée sur le bloc de la vue." && panne.motifs.length === 2 && panne.motifs[0].includes("Fournisseur Overpass indisponible.") && panne.motifs[1].includes("nouvel essai après un délai") && fournisseur.recues.length === 1,
    panne.motifs.join(" | "));
  await page.screenshot({ path: `${OUT}/1-panne-fournisseur.png` });
  const finPanne = fournisseur.recues.at(-1).t;
  fournisseur.mode = "repond";

  // --- 2. Deux analyses à la fois (pendant le recul du fournisseur) ---
  const [un, deux] = [await ongletAnalyse(), await ongletAnalyse()];
  await tenir();
  await analyser(un);
  const enCours = issue(un, "en-cours");
  await calculRetenu();
  // Le calcul retenu s'arrête au bout de son délai : rien de lent (clic animé, affichage du refus, capture) avant de le rendre.
  const [reponse] = await Promise.all([deux.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/geodata/api/analyses"),
    zone(deux, "Pré Nord").locator("[data-gd-analyser]").dispatchEvent("click"), enCours]);
  assert.equal((await retenues()), 1, "la première analyse est encore en cours quand la seconde reçoit sa réponse");
  await rendre();
  assert.equal(reponse.ok(), false, "la seconde demande est refusée");
  const refus = await issue(deux, "refus");
  check("deux demandes à la fois : la seconde est refusée et dit pourquoi", refus === "Une analyse est déjà en cours pour votre compte. Attendez son résultat.", refus);
  await deux.screenshot({ path: `${OUT}/2-deux-demandes.png` });
  await issue(un, "fait");
  await analyser(deux);
  await issue(deux, "fait");
  check("reprise : la première aboutit, la seconde aussi une fois relancée", (await analyses()) === 2, `${await analyses()} analyses enregistrées`);

  // --- 3. Annulation : l'onglet se ferme pendant le calcul ---
  await tenir();
  await analyser(deux);
  await calculRetenu();
  const t3 = Date.now();
  await deux.close();
  await jusqua("calcul arrêté en base", async () => (await retenues()) === 0, 9_000);
  const annule = Date.now() - t3;
  await analyser(un);
  await calculRetenu();
  check("annulation : calcul arrêté en base bien avant son délai, rien d'enregistré, le compte est libre", annule < 5_000 && (await analyses()) === 2, `arrêté en ${secondes(annule)}`);
  await rendre();
  await issue(un, "fait");
  check("reprise après annulation : le calcul suivant aboutit", (await analyses()) === 3);

  // --- 1 bis. Reprise du fournisseur, à la fin du recul ---
  // La reprise suit le geste de la personne (`reprendre`) : sur une machine lente, les étapes 2 et 3 peuvent finir après
  // le recul (main 480f02cb, 1.1.2027 : 91 s). Le délai permis se compte donc depuis le plus tardif des deux, fin du recul
  // ou premier geste ; la borne basse (rien avant la fin du recul) reste comptée depuis la panne.
  const gesteReprise = Date.now();
  const lue = await reprendre(page);
  const repriseS = (fournisseur.recues[1].t - finPanne) / 1000;
  const apresAttenteS = (fournisseur.recues[1].t - Math.max(finPanne + RECUL_S * 1000, gesteReprise)) / 1000;
  check("reprise du fournisseur : le bloc se lit en entier dès la fin du recul", fournisseur.recues.length === 10 && repriseS >= RECUL_S - 0.5 && apresAttenteS < 30, `${secondes(repriseS * 1000)} après la panne, ${secondes(Math.max(0, gesteReprise - finPanne))} au premier geste ; ${lue.resume}`);

  // --- 4. Réseau coupé ---
  let demandes = 0;
  page.on("request", (r) => { if (r.url().includes("/osm/")) demandes++; });
  await contexte.setOffline(true);
  await centrer(page, "Pré Sud");
  await carteOsm(page).locator("[data-gd-osm-resume]").filter({ hasText: "Lecture impossible" }).waitFor();
  const coupee = await lectureOsm(page);
  await analyser(un);
  const refusReseau = await issue(un, "refus");
  check("réseau coupé : la carte et l'analyse le disent", /^Lecture impossible : Réseau indisponible/.test(coupee.resume) && refusReseau.startsWith("Réseau indisponible"), coupee.resume);
  // Un déplacement peut faire passer la vue par un bloc voisin : quelques demandes au plus, jamais une boucle.
  check("réseau coupé : la page ne redemande pas sans fin", demandes <= 4, `${demandes} demande(s) pendant la coupure`);
  await page.screenshot({ path: `${OUT}/3-reseau-coupe.png` });
  const t4 = Date.now();
  await contexte.setOffline(false);
  await jusqua("bloc redemandé au fournisseur", async () => fournisseur.recues.length === 19);
  await carteOsm(page).locator("[data-gd-osm-resume]").filter({ hasText: "9 zones lues sur 9" }).waitFor();
  check("reprise : la lecture repart seule au retour du réseau", fournisseur.recues.length === 19, `${secondes(Date.now() - t4)} après le retour`);
  await analyser(un);
  await issue(un, "fait");
  check("reprise : l'analyse relancée aboutit", (await analyses()) === 4);

  // --- 5. Fournisseur muet ---
  fournisseur.mode = "muet";
  await centrer(page, "Pré Est");
  await attendreMotif(page);
  // Mesuré chez le fournisseur, quand l'API renonce : sur une machine chargée, l'écran peut le montrer plusieurs secondes après.
  // L'API compte depuis l'envoi, le fournisseur depuis la réception : il lit un peu moins que le délai réglé.
  const attente = fournisseur.recues.at(-1).abandon - fournisseur.recues.at(-1).t;
  const muet = await lectureOsm(page);
  check("fournisseur muet : un seul délai pour tout le bloc, motif affiché, aucun objet",
    muet.resume === "Non évaluée sur le bloc de la vue." && muet.motifs[0].includes("Fournisseur Overpass indisponible.") && fournisseur.recues.length === 20 && attente >= 0.75 * DELAI_SIMULE_MS && attente < 2 * DELAI_SIMULE_MS,
    `${attente} ms pour un délai de ${DELAI_SIMULE_MS} ms`);
  await page.screenshot({ path: `${OUT}/4-fournisseur-muet.png` });
  const finSilence = fournisseur.recues.at(-1).t + DELAI_SIMULE_MS;
  fournisseur.mode = "repond";

  // --- 6. Analyse trop longue (pendant le recul) ---
  await tenir();
  const t6 = Date.now();
  await analyser(un);
  await calculRetenu();
  const retenu6 = Date.now();
  // Mesuré en base : l'écran d'une machine chargée peut le montrer plusieurs secondes après.
  await jusqua("calcul arrêté par son délai", async () => (await retenues()) === 0);
  const fin6 = Date.now(), duree = fin6 - t6;
  const long = await issue(un, "refus");
  check("analyse trop longue : « Non évaluée » au bout du délai, rien d'enregistré",
    long.startsWith("Non évaluée : le calcul dépasse le délai accordé.") && duree >= (DELAI_CALCUL_S - 0.5) * 1000 && fin6 - retenu6 < (DELAI_CALCUL_S + 4) * 1000 && (await analyses()) === 4, `${secondes(duree)} ; ${long}`);
  await un.screenshot({ path: `${OUT}/5-analyse-trop-longue.png` });
  await rendre();
  await analyser(un);
  await issue(un, "fait");
  check("reprise : la même analyse aboutit", (await analyses()) === 5);

  // --- 5 bis. Reprise du fournisseur muet ---
  // Même règle qu'en 1 bis : le délai permis part de la fin du recul, ou du premier geste s'il vient après.
  const gesteMuet = Date.now();
  await reprendre(page);
  const repriseMuet = (fournisseur.recues[20].t - finSilence) / 1000;
  const apresAttenteMuet = (fournisseur.recues[20].t - Math.max(finSilence + RECUL_S * 1000, gesteMuet)) / 1000;
  check("reprise du fournisseur muet : le bloc se lit dès la fin du recul", fournisseur.recues.length === REQUETES && repriseMuet >= RECUL_S - 0.5 && apresAttenteMuet < 30, `${secondes(repriseMuet * 1000)} après la fin du délai, ${secondes(Math.max(0, gesteMuet - finSilence))} au premier geste`);

  // --- 7. Quota du jour ---
  await centrer(page, "Pré Ouest");
  await attendreMotif(page);
  const quota = await lectureOsm(page);
  await page.screenshot({ path: `${OUT}/6-quota-atteint.png` });
  check("quota du jour atteint : dit avec son motif, aucune requête, aucun objet",
    quota.resume === "Non évaluée sur le bloc de la vue." && quota.motifs.length === 1 && quota.motifs[0].includes("Quota du jour vers le fournisseur atteint.") && fournisseur.recues.length === REQUETES && (await requetesDuJour()) === dejaFaites + REQUETES, quota.motifs.join(" | "));
  const enCache = carteOsm(page).locator("[data-gd-osm-resume]").filter({ hasText: "9 zones lues sur 9, dont 9 en cache" });
  await centrer(page, "Pré Nord");
  await enCache.waitFor();
  check("quota atteint : une zone déjà lue reste servie, sans requête", fournisseur.recues.length === REQUETES);
  await arreter();
  await demarrer(dejaFaites + REQUETES + 9);
  await centrer(page, "Pré Ouest");
  const relu = carteOsm(page).locator("[data-gd-osm-resume]").filter({ hasText: "9 zones lues sur 9, dont 0 en cache" });
  await relu.waitFor();
  check("quota relevé par l'exploitant : la zone se lit", fournisseur.recues.length === REQUETES + 9, (await relu.textContent()).trim());
  // Garder la première réponse en vol jusqu'au retour du réseau, puis jouer les reprises avec l'horloge de la page.
  const rejets = Array.from({ length: 4 }, () => Promise.withResolvers());
  let lectures = 0, fini = false;
  const refuserLecture = async (route) => {
    const rejet = rejets[lectures++];
    if (rejet) await rejet.promise;
    // À la fin du bloc, `unroute` rend lui-même les demandes restées en vol ; avant, un refus manqué reste une erreur.
    await route.abort("failed").catch((e) => { if (!fini) throw e; });
  };
  const resume = carteOsm(page).locator("[data-gd-osm-resume]");
  const suite = carteOsm(page).locator("[data-gd-osm-echec='voirie']");
  const online = () => page.evaluate(() => window.dispatchEvent(new Event("online")));
  const rejeterLecture = async (demande, indice) => {
    await resume.filter({ hasText: "Lecture en cours" }).waitFor();
    const rejetee = page.waitForEvent("requestfailed", { predicate: (r) => r === demande });
    rejets[indice].resolve();
    await rejetee;
    await resume.filter({ hasText: "Lecture impossible" }).waitFor();
  };
  await page.route(maillesVoirie, refuserLecture);
  try {
    await basculer(page);
    await carteOsm(page).getByRole("button", { name: "Ajouter à la carte" }).waitFor();
    const [premiere] = await Promise.all([page.waitForRequest(estLectureVoirie), basculer(page)]);
    // L'heure visée peut passer avant que l'arrêt n'arrive à la page (machine chargée) : viser de nouveau, rien d'autre.
    await jusqua("arrêt de l'horloge", async () => {
      const heure = await page.evaluate(() => Date.now() + 1_000);
      return page.clock.pauseAt(heure).then(() => true, (e) => { if (/to the past/.test(e.message)) return null; throw e; });
    });
    const jouerReprise = async (precedente, delai) => {
      const demande = page.waitForRequest((r) => r !== precedente && r.url() === premiere.url());
      const [, suivante] = await Promise.all([page.clock.runFor(delai), demande]);
      return suivante;
    };

    await online();
    await rejeterLecture(premiere, 0);
    const deuxieme = await jouerReprise(premiere, 1);
    await rejeterLecture(deuxieme, 1);
    await page.clock.runFor(5_999);
    assert.equal(lectures, 2, "un seul départ immédiat après le retour du réseau");

    const troisieme = await jouerReprise(deuxieme, 1);
    await rejeterLecture(troisieme, 2);
    await page.clock.runFor(17_999);
    assert.equal(lectures, 3, "le dernier départ attend le délai de 18 s");

    const quatrieme = await jouerReprise(troisieme, 1);
    await rejeterLecture(quatrieme, 3);
    await suite.filter({ hasText: "Aucun nouvel essai automatique ici." }).waitFor();
    await online();
    await page.clock.fastForward(18_001);
    check("le retour du réseau avance une reprise du même bloc et ne permet pas un cinquième essai", lectures === 4, `${lectures} lecture(s)`);
  } finally {
    fini = true;
    for (const rejet of rejets) rejet.resolve();
    await page.unroute(maillesVoirie, refuserLecture);
  }

  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("recette menée à son terme", false, `${e instanceof Error ? e.stack : e}\n${journalApi.slice(-1500)}`);
  for (const [i, p] of contexte.pages().entries()) await p.screenshot({ path: `${OUT}/echec-${i}.png` }).catch(() => {});
} finally {
  await navigateur.close();
  await arreter();
  await fournisseur.fermer();
  await verrou.end();
  await db.end();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette GeoData en panne : tout est vert.");
process.exit(echecs ? 1 : 0);
