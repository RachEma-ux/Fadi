#!/usr/bin/env node
/**
 * Remises d'une étude de site pour consultation, sur la vraie API et la vraie base, sans réponse simulée : une publication
 * part de Livrer vers une Planche du compte (00), vers un dessin (01) et vers un dossier de conception (04) du projet ; le reçu
 * se lit dans la Planche, sur la page du dessin et dans « Feuilles et dossier », sans changer l'empreinte du dossier ; un membre sans droit d'export n'en reçoit ni le nom ni la question ; une révision plus récente est dite ;
 * l'auteur retire sa remise puis la renvoie ; des couches retirées suspendent le lien. Joué en français à 1280 px et en
 * anglais à 390 px ;
 * `ECRANS=tout` y ajoute les deux autres combinaisons (captures). La base (`DATABASE_URL`, locale et jetable) ne sert qu'à
 * poser les membres du projet et à retirer les couches.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… OUT=atelier-captures/studio05-remises \
 *     node apps/web/e2e/studio05-remises.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import pg from "pg";
import { chromium } from "playwright";
import { appelant, etudeDeSitePubliee } from "./lib-envoi-mesures.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase } from "./lib-partage-sql.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-remises";
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
mkdirSync(OUT, { recursive: true });

const NOM = "Étude de site fictive", QUESTION = "Question fictive ?", DESSIN = "Étude de plan, exemple", DOSSIER = "Dossier fictif";
const TEXTES = {
  fr: {
    ouvrir: "Ouvrir", videPlanche: "Aucune Planche à choisir.", videDessin: "Aucun dessin modifiable dans ce projet.", videDossier: "Aucun dossier de conception modifiable dans ce projet.", partent: /^Partent\s: le nom de l’étude/, lecteurs: /Les membres du projet qui peuvent exporter liront/,
    ordre: ["Parcours", "00 · Sandbox", "01 · Dessin et modélisation", "04 · Documentation, métrés et collaboration", "06 · Analyse économique"],
    ferme: "Une source n’autorise plus la consultation ou l’export", nouvelle: (r) => `La révision ${r} est publiée, pas encore envoyée.`,
    sansNom: "Une étude de site a été reçue", droit: "Son nom et sa question se lisent avec le droit d’export du projet.", autre: "Seul l’auteur de l’étude peut l’ouvrir.", deux: "Les 2 révisions remises sur ce dessin seront retirées.", retiree: "Retirée par l’auteur", retireeLe: /\. Retirée le \d/,
  },
  en: {
    ouvrir: "Open", videPlanche: "No Planche to choose.", videDessin: "No editable drawing in this project.", videDossier: "No editable design dossier in this project.", partent: /^Sent: the study’s name/, lecteurs: /Project members who can export will read/,
    ordre: ["Journey", "00 · Sandbox", "01 · Drawing and modelling", "04 · Documentation, quantity take-offs and collaboration", "06 · Economic analysis"],
    ferme: "A source no longer allows viewing or export", nouvelle: (r) => `Revision ${r} is published but not sent.`,
    sansNom: "A site study has been received", droit: "Its name and question can be read with the project’s export right.", autre: "Only the study’s author can open it.", deux: "The 2 revisions sent to this drawing will be withdrawn.", retiree: "Withdrawn by the author", retireeLe: /\. Withdrawn on \d/,
  },
};

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }));

async function jouer(langue, largeur) {
  const T = TEXTES[langue];
  const essai = `${langue}-${largeur}-${randomUUID().slice(0, 8)}`;
  const anomalies = [];
  const compte = async (nom) => {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: process.env.ECRANS === "tout" ? 2 : 1, serviceWorkers: "block" });
    const email = `${nom}-${essai}@example.test`;
    assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email, password: randomBytes(18).toString("hex") })).status, 201);
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const page = await contexte.newPage();
    page.on("pageerror", (e) => anomalies.push(`${nom} : ${e.message}`));
    page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${nom} : ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
    const { rows: [{ id }] } = await sql.query("SELECT id FROM users WHERE email = $1", [email]);
    return { contexte, page, id, api: appelant({ request: contexte.request }, BASE) };
  };
  const capture = async (page, nom, bloc) => {
    await page.setViewportSize({ width: largeur, height: 2600 });
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    await bloc.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nom} : la page ne défile pas de côté`);
    await page.setViewportSize({ width: largeur, height: 900 });
  };

  const auteur = await compte("auteur"), membre = await compte("membre"), lecteur = await compte("lecteur");
  const { page } = auteur;
  const site = await etudeDeSitePubliee(auteur.api, "REM-" + essai.slice(-6));
  const p1 = await site.publier(0);
  await partagerEnBase(sql, site.projet.id, membre.id, "editeur");
  await partagerEnBase(sql, site.projet.id, lecteur.id, "lecteur");

  const module05 = page.locator(".analyse-sites");
  const destinataires = module05.locator('details[data-livrer-section="destinataires"]');
  const bloc = (n) => destinataires.locator(`[data-livrer-remise="${n}"]`);
  const livrer = async () => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    const etudes = module05.locator("[data-etudes-section]");
    await etudes.locator(":scope > summary").click();
    const choix = etudes.locator("select");
    await choix.locator("option").filter({ hasText: NOM }).waitFor({ state: "attached" });
    await choix.selectOption({ label: NOM });
    await etudes.getByRole("button", { name: T.ouvrir, exact: true }).first().click();
    await module05.locator("header").getByText(NOM, { exact: true }).waitFor();
    await module05.locator('nav a[href*="onglet=livrer"]').click();
    await destinataires.waitFor();
    if (!await destinataires.evaluate((d) => d.open)) await destinataires.locator(":scope > summary").click();
  };
  const etat = (n, e) => destinataires.locator(`[data-livrer-remise="${n}"][data-etat="${e}"]`).waitFor();

  // --- Rien à choisir encore : l'écran le dit ; les destinataires sont dans l'ordre et nommés de la même façon.
  await livrer();
  await etat("00", "sans-destinataire");
  await bloc("00").getByText(T.videPlanche).waitFor();
  await bloc("01").getByText(T.videDessin).waitFor();
  assert.deepEqual(await destinataires.locator(".as-destinataire > p:first-child > strong").allInnerTexts(), T.ordre);
  await bloc("04").getByText(T.videDossier).waitFor();
  await capture(page, "1-livrer-vide", destinataires);

  // --- Une Planche du compte, enregistrée par la page elle-même, et un dessin du projet.
  await page.goto(BASE + "/sandbox");
  await page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname.startsWith("/sandbox/planches/") && r.ok());
  const [planche] = (await auteur.api("GET", "/sandbox/planches")).planches;
  const { study } = await auteur.api("POST", `/projects/${site.projet.id}/studio/studies`, { name: DESSIN }, 201);
  const pageDessin = `${BASE}/studio/projets/${site.projet.id}/etudes/${study.id}`;

  // --- Avant l'envoi : ce qui part et qui le lira, au-dessus du bouton. Puis les deux envois.
  await livrer();
  await etat("00", "non-envoyee");
  await etat("01", "non-envoyee");
  const haut = async (l) => (await l.boundingBox()).y;
  for (const n of ["00", "01"]) assert.ok(await haut(bloc(n).getByText(T.partent)) < await haut(bloc(n).locator("[data-livrer-remise-envoyer]")), "ce qui part : dit avant le geste");
  assert.ok(await haut(bloc("01").getByText(T.lecteurs)) < await haut(bloc("01").locator("[data-livrer-remise-envoyer]")), "qui le lira : dit avant le geste");
  await capture(page, "2-livrer-avant", destinataires);
  for (const n of ["00", "01"]) {
    await bloc(n).locator("[data-livrer-remise-envoyer]").click();
    await etat(n, "recue");
  }
  await capture(page, "3-livrer-recu", destinataires);

  // --- Dans la Planche : la carte paraît, et ouvre l'étude.
  await bloc("00").locator(`a[href="/sandbox?planche=${planche.id}"]`).click();
  const carte = page.locator('[data-planche-info-carte^="etude-"]');
  const ouvrirMenu = async () => {
    await page.locator('[data-planche-brouillon][data-serveur="enregistre"]').waitFor({ state: "attached" });
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='informations']").click();
  };
  const ouvrirCarte = async () => {
    await ouvrirMenu();
    await carte.first().waitFor();
  };
  await ouvrirCarte();
  const texteCarte = await carte.innerText();
  for (const attendu of [NOM, QUESTION]) assert.ok(texteCarte.includes(attendu), texteCarte);
  await capture(page, "4-planche", page.locator(".planche-info-cartes"));
  await carte.locator("button").click();
  await module05.locator("header").getByText(NOM, { exact: true }).waitFor();

  // --- Sur la page du dessin : l'auteur, un membre qui peut exporter, un membre qui ne le peut pas.
  const recues = (p) => p.locator("[data-studio-etudes-recues]");
  const voir = async (qui, nom, attendus, absents) => {
    const [reponse] = await Promise.all([
      qui.page.waitForResponse((r) => new URL(r.url()).pathname === `/projects/${site.projet.id}/etudes-recues/${study.id}`),
      qui.page.goto(pageDessin),
    ]);
    const brut = await reponse.text();
    await recues(qui.page).waitFor();
    const lu = await recues(qui.page).innerText();
    for (const a of attendus) assert.ok(lu.includes(a), `${nom} : « ${a} » attendu dans ${lu}`);
    for (const a of absents) assert.ok(!brut.includes(a) && !lu.includes(a), `${nom} : « ${a} » ne sort pas du serveur`);
    await capture(qui.page, nom, recues(qui.page));
  };
  await voir(auteur, "5-dessin-auteur", [NOM, QUESTION], []);
  assert.equal(await recues(page).locator("a").count(), 1);
  await voir(membre, "6-dessin-membre", [NOM, QUESTION, T.autre], [`"etude":"${site.id}"`]);
  assert.equal(await recues(membre.page).locator("a").count(), 0);
  await voir(lecteur, "7-dessin-sans-export", [T.sansNom, T.droit], [NOM, QUESTION, `"etude":"${site.id}"`]);

  // --- Retrait par l'auteur : confirmé, puis le reçu ne garde pour les autres que la révision et les dates. Il peut renvoyer.
  await livrer();
  await etat("01", "recue");
  await bloc("01").locator("[data-livrer-remise-retirer]").click();
  const fenetre = page.locator("dialog[open]");
  await fenetre.locator("[data-annuler]:focus").waitFor();
  await fenetre.screenshot({ path: `${OUT}/8-retrait-${langue}-${largeur}.png` });
  await fenetre.locator("[data-confirm]").click();
  await etat("01", "retiree");
  await bloc("01").getByText(T.retireeLe).waitFor();
  await capture(page, "9-livrer-retiree", destinataires);
  await voir(membre, "10-dessin-retiree", [T.retiree], [NOM, QUESTION]);
  await voir(lecteur, "10-dessin-retiree-sans-export", [T.retiree], [NOM, QUESTION]);
  await bloc("01").locator("[data-livrer-remise-envoyer]").click();
  await etat("01", "recue");

  // --- Révision plus récente : dite dans Livrer et dans la Planche, puis envoyée à la Planche ; l'ancien reçu reste.
  const p2 = await site.publier(1);
  await livrer();
  await etat("00", "nouvelle-revision");
  await etat("01", "nouvelle-revision");
  await capture(page, "11-livrer-nouvelle-revision", destinataires);
  await page.goto(BASE + "/sandbox");
  await ouvrirCarte();
  await carte.getByText(T.nouvelle(p2.revision)).waitFor();
  await capture(page, "11-planche-nouvelle-revision", carte);
  await livrer();
  await etat("00", "nouvelle-revision");
  await bloc("00").locator("[data-livrer-remise-envoyer]").click();
  await etat("00", "recue");
  // Le dessin a deux révisions reçues : un seul retrait ferme les deux, puis l'auteur renvoie la dernière.
  await bloc("01").locator("[data-livrer-remise-envoyer]").click();
  await etat("01", "recue");
  await voir(membre, "11-dessin-deux-revisions", [NOM, QUESTION], []);
  assert.equal(await recues(membre.page).getByText(NOM).count(), 2);
  await livrer();
  await bloc("01").locator("[data-livrer-remise-retirer]").click();
  await fenetre.getByText(T.deux, { exact: true }).waitFor();
  await fenetre.screenshot({ path: `${OUT}/11-retrait-deux-${langue}-${largeur}.png` });
  await fenetre.locator("[data-confirm]").click();
  await etat("01", "retiree");
  await voir(membre, "11-dessin-deux-retirees", [T.retiree], [NOM, QUESTION]);
  await bloc("01").locator("[data-livrer-remise-envoyer]").click();
  await etat("01", "recue");
  const recuesPlanche = (await auteur.api("GET", `/sandbox/planches/${planche.id}/etudes-recues`)).recues;
  assert.deepEqual(recuesPlanche.map((r) => [r.revision, r.revisionPubliee]), [[p2.revision, null], [p1.revision, null]]);

  // --- Lecture en échec dans la Planche : dite, avec un geste pour réessayer.
  await page.route("**/etudes-recues", (r) => r.abort());
  await page.goto(BASE + "/sandbox");
  await ouvrirMenu();
  const illisible = page.locator('[data-planche-info-carte="etudes-illisibles"]');
  await illisible.waitFor();
  await capture(page, "11-planche-illisible", illisible);
  await page.unroute("**/etudes-recues");
  await illisible.locator("button").click();
  await carte.first().waitFor();
  assert.equal(await illisible.count(), 0);

  // --- Un dossier de conception (04) : ce qui part est dit avant ; le reçu se lit dans « Feuilles et dossier » et sur la page
  // de l'étude ; l'empreinte du dossier ne change pas ; le retrait ne touche pas le dessin.
  const etudeDessin = `/projects/${site.projet.id}/studio/studies/${study.id}`;
  const { variants: [variante] } = await auteur.api("GET", etudeDessin);
  const feuille = await auteur.api("POST", `${etudeDessin}/variants/${variante.id}/sheets`, { number: "F-01", title: "Feuille fictive", format: "A4", orientation: "portrait", scale: 100 }, 201);
  const dossier = await auteur.api("POST", `${etudeDessin}/dossiers`, { title: DOSSIER, sheetIds: [feuille.id] }, 201);
  const empreinte = async () => (await auteur.api("GET", `${etudeDessin}/dossiers/${dossier.id}`)).assembly.empreinte;
  const avant = await empreinte();
  await livrer();
  await etat("04", "non-envoyee");
  for (const dit of [T.partent, T.lecteurs]) assert.ok(await haut(bloc("04").getByText(dit)) < await haut(bloc("04").locator("[data-livrer-remise-envoyer]")), "04 : dit avant le geste");
  await capture(page, "15-dossier-avant", bloc("04"));
  await bloc("04").locator("[data-livrer-remise-envoyer]").click();
  await etat("04", "recue");
  await capture(page, "16-dossier-recu", bloc("04"));
  await bloc("04").locator(`a[href$="/etudes/${study.id}"]`).click();
  const auDossier = (l) => l.locator("[data-studio-etude-recue]").filter({ hasText: DOSSIER });
  await auDossier(recues(page)).waitFor();
  const boite = async (qui, nom) => {
    await qui.page.goto(`${pageDessin}/variantes/${variante.id}?domaine=documentation`);
    await qui.page.locator('[data-studio-palette-outils="documentation"]').first().waitFor({ state: "attached" });
    await qui.page.evaluate(() => document.activeElement?.blur());
    await qui.page.keyboard.press("Control+Shift+D");
    const recu = auDossier(qui.page.locator("[data-studio-dossier]"));
    await recu.waitFor();
    assert.equal(await qui.page.locator("[data-studio-dossier] [data-studio-etude-recue]").count(), 1, "le dossier ne montre que ses reçus");
    await recu.scrollIntoViewIfNeeded();
    await qui.page.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
    return recu.innerText();
  };
  assert.ok((await boite(auteur, "17-dossier-auteur")).includes(NOM));
  const luSansNom = await boite(lecteur, "18-dossier-sans-export");
  assert.ok(luSansNom.includes(T.sansNom) && !luSansNom.includes(NOM) && !luSansNom.includes(QUESTION), luSansNom);
  assert.equal(await empreinte(), avant, "une remise ne change pas le dossier");
  await livrer();
  await bloc("04").locator("[data-livrer-remise-retirer]").click();
  await page.locator("dialog[open]").screenshot({ path: `${OUT}/19-dossier-retrait-${langue}-${largeur}.png` });
  await page.locator("dialog[open] [data-confirm]").click();
  await etat("04", "retiree");
  await etat("01", "recue");
  await bloc("04").locator("[data-livrer-remise-envoyer]").click();
  await etat("04", "recue");

  // --- L'étude avance sans ses couches, puis elles sont retirées de la consultation : la publication remise les cite
  // toujours. Le reçu reste, le lien se ferme partout.
  const { configuration, revision } = await auteur.api("GET", site.chemin);
  await auteur.api("PUT", site.chemin, { requestId: randomUUID(), expectedRevision: revision, configuration: { ...configuration, references: [], recit: [] }, sources: [] });
  await sql.query(`UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Recette'
    WHERE etat = 'publiee' AND espace_id IN (SELECT id FROM geodata_espaces WHERE proprietaire_id = $1)`, [auteur.id]);
  await livrer();
  await etat("00", "suspendue");
  await etat("01", "suspendue");
  await etat("04", "suspendue");
  await capture(page, "12-livrer-suspendue", destinataires);
  await voir(auteur, "13-dessin-suspendue", [NOM, T.ferme], []);
  assert.equal(await recues(page).locator("a").count(), 0);
  await page.goto(BASE + "/sandbox");
  await ouvrirCarte();
  assert.ok(await carte.first().locator("button").isDisabled(), "un lien fermé ne s'ouvre pas");
  await capture(page, "14-planche-suspendue", page.locator(".planche-info-cartes"));

  // Une Planche neuve lit son historique avant son premier enregistrement : ce 404 précède la recette.
  assert.deepEqual(anomalies.filter((a) => a !== "auteur : 404 GET /sandbox/planches/brouillon/versions"), []);
  for (const c of [auteur, membre, lecteur]) await c.contexte.close();
}

const cas = process.env.ECRANS === "tout" ? [["fr", 1280], ["en", 390], ["fr", 390], ["en", 1280]] : [["fr", 1280], ["en", 390]];
try {
  await Promise.all(cas.slice(0, 2).map(async ([l, w]) => { await jouer(l, w); console.log(`${l}, ${w} px : remises envoyées, lues, suspendues et retirées.`); }));
  await Promise.all(cas.slice(2).map(async ([l, w]) => { await jouer(l, w); console.log(`${l}, ${w} px : remises envoyées, lues, suspendues et retirées.`); }));
} finally {
  await navigateur.close();
  await sql.end();
}
