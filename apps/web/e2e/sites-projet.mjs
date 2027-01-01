/**
 * Recette « Sites de projet » (27 novembre 2026) : la même base dédiée (`/sites/api`) sert GeoData (bouton « Sites » à
 * côté de « Thèmes ») et la Planche du Sandbox (menu « Sites » du bandeau, après Fenêtres).
 *
 * GeoData : Nouveau site de projet… depuis le centre de la carte. Planche : Ouvrir un site de projet… pose sa position
 * comme Emplacement (nord non évalué signalé) ; Sauvegarder écrit l'Emplacement dans le site ; Sauvegarder sous… le
 * copie ; Exporter le site… et Importer un site… font l'aller-retour du fichier d'échange. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log node apps/web/e2e/sites-projet.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireAvecContexte, inscrireDansLaPage } from "./lib-inscription.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";
import { attendu } from "./lib-attente.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/sites-projet";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`); if (!ok) echecs++; };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1, acceptDownloads: true });
const page = await ctx.newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `sites-${Date.now()}@example.com`, "sites-projet-pass-123", BASE);
await page.waitForURL(/\/(projets|accueil)/);
const api = async (chemin) => (await page.request.get(`${BASE}/sites/api${chemin}`)).json();

// --- GeoData : bouton « Sites » à côté de « Thèmes », Nouveau site depuis le centre de la carte ----------------------
await page.goto(`${BASE}/geodata`);
const bouton = page.locator("[data-gd-sites]");
await bouton.waitFor({ timeout: 60000 });
await attendu(page.locator("[data-gd-carte], .gd-carte, canvas").first().waitFor({ timeout: 60000 }), "avant « GeoData : six articles dans l'ordre de la maquette »");
await page.waitForTimeout(1500);
await bouton.click();
const articles = await page.locator("[data-gd-sites-menu] [role='menuitem']").allTextContents();
check("GeoData : six articles dans l'ordre de la maquette", JSON.stringify(articles) === JSON.stringify(["Nouveau site de projet…", "Ouvrir un site de projet…", "Sauvegarder", "Sauvegarder sous…", "Importer un site…", "Exporter le site…"]), articles.join(" | "));
check("GeoData : un séparateur après « Sauvegarder sous… »", (await page.locator("[data-gd-sites-menu] [role='separator']").count()) === 1);
check("GeoData : sans site ouvert, Sauvegarder sous et Exporter sont inactifs", (await page.locator("[data-gd-sites-article='exporter']").getAttribute("aria-disabled")) === "true" && (await page.locator("[data-gd-sites-article='sauvegarderSous']").getAttribute("aria-disabled")) === "true");
await page.screenshot({ path: `${OUT}/geodata-menu-sites.png` });
await page.locator("[data-gd-sites-article='nouveau']").click();
await page.locator("[data-sites-fenetre]").waitFor();
await page.locator("[data-sites-nom]").fill("Villa Anfa");
await page.locator("[data-sites-nature]").selectOption("construction");
await page.locator("[data-sites-lieu]").fill("Casablanca");
await page.screenshot({ path: `${OUT}/geodata-nouveau-site.png` });
await page.locator("[data-sites-valider]").click();
await page.locator("[data-sites-fenetre]").waitFor({ state: "detached" });
let liste = (await api("/sites")).sites;
check("GeoData : le site est créé dans la base dédiée", liste.length === 1 && liste[0].nom === "Villa Anfa" && liste[0].nature === "construction" && liste[0].lieu === "Casablanca", JSON.stringify(liste));
const cree = await api(`/sites/${liste[0].id}`);
check("GeoData : position = centre de la carte, déclarée avec sa source ; nord non évalué", cree.position !== null && cree.observations.geographic?.source === "Centre de la carte GeoData" && cree.observations.nord === null, JSON.stringify(cree.position));

// --- Planche : menu « Sites » après Fenêtres ------------------------------------------------------------------------
await page.goto(`${BASE}/sandbox`);
await page.locator("[data-sandbox-page] [data-planche-menus-bandeau]").waitFor({ timeout: 60000 });
await page.waitForTimeout(1200);
const titres = await page.locator("[data-planche-menu-bandeau]").evaluateAll((els) => els.map((e) => e.getAttribute("data-planche-menu-bandeau")));
check("Planche : « Sites » vient juste après Fenêtres", titres.indexOf("sites") === titres.indexOf("fenetres") + 1, titres.join(","));
const ouvrirMenu = async () => { await page.locator('[data-planche-menu-bandeau="sites"]').click(); await page.waitForTimeout(150); };
const article = (id) => page.locator(`[data-planche-menu-entree="sites-${id}"], [data-planche-menu-bandeau-entree="sites-${id}"]`).first();
await ouvrirMenu();
const libelles = await page.locator(".planche-bandeau-menu-liste .planche-bandeau-menu-libelle").allTextContents();
check("Planche : mêmes articles que GeoData", JSON.stringify(libelles) === JSON.stringify(articles), libelles.join(" | "));
await page.screenshot({ path: `${OUT}/planche-menu-sites.png` });
await page.locator(".planche-bandeau-menu-liste [role^='menuitem']", { hasText: "Ouvrir un site de projet…" }).click();
await page.locator("[data-sites-fenetre]").waitFor();
await page.locator("[data-sites-ligne]").first().click();
await page.screenshot({ path: `${OUT}/planche-ouvrir-site.png` });
await page.locator("[data-sites-ouvrir]").click();
await page.locator("[data-sites-fenetre]").waitFor({ state: "detached" });
await page.locator("[data-planche-lieu]").waitFor({ timeout: 30000 });
const valeur = async (c) => page.locator(`[data-planche-lieu-champ='${c}']`).inputValue();
const lat = Number((await valeur("latitude")).replace(",", "."));
const lon = Number((await valeur("longitude")).replace(",", "."));
check("Planche : la position du site devient l'Emplacement", Math.abs(lat - cree.position.latitude) < 1e-4 && Math.abs(lon - cree.position.longitude) < 1e-4 && (await valeur("lieu")) === "Casablanca", `${lat} ${lon}`);
const statut = (await page.locator("body").textContent()) ?? "";
check("Planche : le nord non évalué est dit, pas supposé en silence", statut.includes("nord vrai non évalué"));
await page.screenshot({ path: `${OUT}/planche-site-ouvert.png` });

// E93 : le contrôle avant émission ne tient pas le 0° laissé par l'ouverture pour un nord déclaré.
const etatsDuSite = async () => {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+F12");
  const pieces = page.locator("[data-planche-controle-vue='pieces']");
  await pieces.waitFor();
  const etats = {};
  for (const l of ["rattache", "nord", "altitude"]) etats[l] = ((await pieces.locator(`[data-planche-site='${l}']`).textContent()) ?? "").trim();
  await pieces.screenshot({ path: `${OUT}/planche-controle-site-${etats.nord === "déclaré" ? "nord" : "sans-nord"}.png` });
  await page.locator('[data-planche-panneau-icone="emplacement"]').click();
  await page.locator("[data-planche-lieu]").waitFor();
  return etats;
};
await page.locator("[data-planche-menu-ouvrir]").first().click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="controle"]').click();
await page.locator('[data-planche-extension-interrupteur="controle"][aria-checked="true"]').waitFor({ state: "attached" });
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
const avantNord = await etatsDuSite();
check("contrôle avant émission : site rattaché, nord et altitude « non évalués »", avantNord.rattache === "oui" && avantNord.nord === "non évalué" && avantNord.altitude === "non évaluée", JSON.stringify(avantNord));

const lieSite = (await api(`/sites?genre=planche&cible=brouillon`)).sites;
check("Planche : ouvrir un site le rattache en base à la Planche", lieSite.length === 1 && lieSite[0].id === cree.id, JSON.stringify(lieSite));
// Sauvegarder sans toucher au nord : le 0° des ombres n'est pas écrit comme un nord déclaré.
await ouvrirMenu();
await page.locator(".planche-bandeau-menu-liste [role^='menuitem']", { hasText: /^Sauvegarder$/ }).click();
await page.waitForTimeout(1200);
const sansNord = await api(`/sites/${cree.id}`);
check("Planche : Sauvegarder garde le nord non évalué tant qu'il n'est pas saisi", sansNord.revision === 2 && sansNord.observations.nord === null, JSON.stringify(sansNord.observations.nord));
// Sauvegarder : l'Emplacement (nord saisi compris) est écrit dans le site, révision suivante.
await page.locator("[data-planche-lieu-champ='nord']").fill("12");
await page.locator("[data-planche-lieu-enregistrer], [data-planche-lieu] button[type='submit']").first().click().catch(() => undefined);
await page.waitForTimeout(300);
await ouvrirMenu();
await page.locator(".planche-bandeau-menu-liste [role^='menuitem']", { hasText: /^Sauvegarder$/ }).click();
await page.waitForTimeout(1200);
const sauve = await api(`/sites/${cree.id}`);
check("Planche : Sauvegarder écrit l'Emplacement dans le site, nord saisi compris", sauve.revision === 3 && sauve.observations.nord?.valeur === 12 && sauve.observations.geographic?.source === "Emplacement de la Planche" && sauve.liens.some((l) => l.genre === "planche"), `révision ${sauve.revision}, nord ${JSON.stringify(sauve.observations.nord)}`);

const apresNord = await etatsDuSite();
check("contrôle avant émission : le nord saisi est « déclaré », l'altitude reste « non évaluée »", apresNord.nord === "déclaré" && apresNord.altitude === "non évaluée", JSON.stringify(apresNord));

// Sauvegarder sous… : copie sous un autre nom.
await ouvrirMenu();
await page.locator(".planche-bandeau-menu-liste [role^='menuitem']", { hasText: "Sauvegarder sous…" }).click();
await page.locator("[data-sites-nom]").fill("Villa Anfa — variante");
await page.locator("[data-sites-valider]").click();
await page.locator("[data-sites-fenetre]").waitFor({ state: "detached" });
liste = (await api("/sites")).sites;
check("Planche : Sauvegarder sous… crée une copie", liste.length === 2 && liste.some((s) => s.nom === "Villa Anfa — variante"), liste.map((s) => s.nom).join(" | "));

// Exporter puis importer : aller-retour du fichier d'échange.
await ouvrirMenu();
const [telechargement] = await Promise.all([page.waitForEvent("download"), page.locator(".planche-bandeau-menu-liste [role^='menuitem']", { hasText: "Exporter le site…" }).click()]);
const chemin = await telechargement.path();
const { readFileSync } = await import("node:fs");
const fichier = JSON.parse(readFileSync(chemin, "utf8"));
check("Exporter : fichier de site de projet", fichier.format === "fadi-site-de-projet" && fichier.fiche.nom === "Villa Anfa — variante", telechargement.suggestedFilename());
await page.locator("[data-sites-fichier]").setInputFiles({ name: "villa.site.json", mimeType: "application/json", buffer: readFileSync(chemin) });
await page.waitForTimeout(1500);
liste = (await api("/sites")).sites;
check("Importer : le fichier devient un nouveau site", liste.length === 3, liste.map((s) => s.nom).join(" | "));

// --- Parcours, étape 01 : « Enregistrer comme site de projet » (exemple P.118, parcelle en EPSG:26191) ---------------
await page.goto(`${BASE}/projets`);
await page.locator('.example-card button:has-text("Importer")').first().click();
await page.waitForURL(/\/projets\/proj_/, { timeout: 60000 });
const exemple = page.url().split("?")[0];
// L'exemple de référence est en lecture : on travaille sur sa copie modifiable (même parcelle).
const idExemple = exemple.split("/").pop();
const copie = await page.evaluate(async (id) => (await fetch(`/projects/${id}/copies`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: "{}" })).json(), idExemple);
await page.goto(`${exemple.replace(idExemple, copie.id)}?module=parcours&etape=1`);
// Le panneau Harmonie est d'abord rendu sous l'outil, puis déplacé dans la colonne gauche de l'outil Parcelle (iframe)
// dès qu'elle est prête : on attend cette place définitive, sinon le bloc disparaît sous le clic.
await attendu(page.waitForFunction(() => !!document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("[data-site-projet]"), null, { timeout: 60000 }), "avant « étape 01 : site de projet créé depuis le projet »");
const dansCadre = await page.evaluate(() => !document.querySelector("[data-site-projet]"));
const slot = dansCadre ? page.frameLocator(".parcelle-tool iframe").locator("body") : page.locator("body");
const pli = slot.locator("details.h7-fold:has(> summary:has-text('Données du site, hypothèses'))").first();
// Ouvert par son résumé (le pli garde son état dans React, il ne se referme pas au rendu suivant).
await pli.evaluate((d) => { if (!d.open) d.querySelector(":scope > summary")?.click(); });
const bloc = slot.locator("[data-site-projet]");
await bloc.waitFor({ timeout: 20000 });
await bloc.locator("[data-site-projet-enregistrer]").scrollIntoViewIfNeeded();
await bloc.locator("[data-site-projet-enregistrer]").click();
await attendu(bloc.locator("[role='status'], [role='alert']").first().waitFor({ timeout: 20000 }), "avant « étape 01 : site de projet créé depuis le projet »");
const texteBloc = (await bloc.textContent()) ?? "";
check("étape 01 : site de projet créé depuis le projet", texteBloc.includes("Site de projet créé"), texteBloc);
await bloc.screenshot({ path: `${OUT}/etape01-site-projet.png` }).catch(() => undefined);
liste = (await api("/sites")).sites;
const duProjet = await api(`/sites/${liste[0].id}`);
check("étape 01 : parcelle cadastrale, données du site et lien au projet ; position tirée du contour converti", duProjet.parcelle?.crs === "EPSG:26191" && duProjet.parcelle.vertices.length >= 3 && duProjet.position?.hypothese === false && duProjet.liens.some((l) => l.genre === "projet"), `${duProjet.parcelle?.crs} ${JSON.stringify(duProjet.position)}`);

// --- Étape 01 : « Ouvrir un site… », puis revenir à l'état d'avant (F1-012) ------------------------------------------
const poster = async (chemin, corps) => (await page.request.post(`${BASE}${chemin}`, { data: corps })).json();
const contour = (x, y) => [[x, y], [x + 30, y], [x + 34, y + 22], [x, y + 25]];
const projet = await poster("/projects", { code: "P.SITE", name: "Projet du site" });
const etape01 = async () => (await (await page.request.get(`${BASE}/projects/${projet.id}/steps/1`)).json()).site;
const fichiers = async () => (await (await page.request.get(`${BASE}/projects/${projet.id}/parcels`)).json()).files;
const siteA = await poster("/sites/api/sites", { fiche: { nom: "Terrain des Oliviers", lieu: "Lieu fictif" }, parcelle: { crs: "EPSG:2154", units: "m", vertices: contour(100100, 6000100) }, observations: { note: "Saisie à garder", frontContext: "open" } });
const siteB = await poster("/sites/api/sites", { fiche: { nom: "Colline nord", lieu: "Lieu fictif" }, parcelle: { crs: "EPSG:2154", units: "m", vertices: contour(100600, 6000900) } });
await page.goto(`${BASE}/projets/${projet.id}?module=parcours&etape=1`);
const blocSite = async () => {
  await page.waitForFunction(() => !!document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("[data-site-projet-ouvrir]"), null, { timeout: 60000 });
  const cadre = page.frameLocator(".parcelle-tool iframe");
  await cadre.locator("details:has([data-site-projet])").evaluateAll((ds) => ds.forEach((d) => { if (!d.open) d.querySelector(":scope > summary")?.click(); }));
  return cadre.locator("[data-site-projet]");
};
const choisir = async (id) => {
  await (await blocSite()).locator("[data-site-projet-ouvrir]").click();
  await page.locator(`[data-ouvrir-site="${id}"] input`).check();
  await page.locator("[data-ouvrir-site-bilan], [data-ouvrir-site-deja]").waitFor();
};
const validerOuverture = async (nom) => {
  await page.locator("[data-ouvrir-site-valider]").click();
  await page.locator("[data-site-ouvert]", { hasText: nom }).waitFor({ timeout: 20000 });
};
await choisir(siteA.id);
await validerOuverture("Terrain des Oliviers");
let s01 = await etape01();
check("étape 01 : le site ouvert remplit la parcelle et les données", s01.parcel.vertexCount === 4 && s01.parcel.crs === "EPSG:2154" && s01.observations.note === "Saisie à garder", JSON.stringify(s01.observations));
await choisir(siteA.id);
check("étape 01 : site déjà suivi, sans rien de nouveau : bouton inactif, raison écrite", (await page.locator("[data-ouvrir-site-valider]").isDisabled()) && (await page.locator("[data-ouvrir-site-deja]").isVisible()));
await page.locator(`[data-ouvrir-site="${siteB.id}"] input`).check();
await page.locator("[data-ouvrir-site-videes]").waitFor();
const videes = await page.locator("[data-ouvrir-site-videes] ul").innerText();
check("étape 01 : la fenêtre nomme les saisies qui deviendraient vides", videes.includes("Observation ou hypothèse de contexte") && videes.includes("Contexte côté approche"), videes.replace(/\n/g, " | "));
await page.screenshot({ path: `${OUT}/etape01-ouvrir-site.png` });
await validerOuverture("Colline nord");
s01 = await etape01();
check("étape 01 : un autre site remplace la parcelle et vide ce qu'il ne porte pas ; l'ancienne parcelle reste", s01.observations.note === "" && (await fichiers()).length === 2);
// Rechargée, la page offre encore le retour : l'état d'avant est gardé par le serveur.
await page.reload();
await (await blocSite()).locator("[data-site-projet-revenir]").click();
await page.locator("[data-site-ouvert]", { hasText: "État d'avant remis" }).waitFor({ timeout: 20000 });
s01 = await etape01();
check("étape 01 : revenir remet la saisie, la parcelle et le site suivi", s01.observations.note === "Saisie à garder" && s01.observations.frontContext === "open" && (await fichiers()).length === 1 && (await api(`/sites?genre=projet&cible=${projet.id}`)).sites[0]?.id === siteA.id);
check("étape 01 : aucun site ajouté par ces ouvertures", (await api("/sites")).sites.length === liste.length + 2);
await blocSite();
await page.waitForFunction(() => !document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("[data-site-projet-revenir]"), null, { timeout: 15000 });

// --- Saisie faite depuis l'ouverture : le retour la nomme et se confirme -----------------------------------------------
const noter = async (requetes, note) => {
  const { observedAt: _o, elevation: _e, ...o } = (await etape01()).observations;
  return (await requetes.put(`${BASE}/projects/${projet.id}/steps/1/site`, { data: { ...o, note } })).status();
};
const fenetre = page.locator("[data-revenir-site-bilan]");
await choisir(siteB.id);
await validerOuverture("Colline nord");
await noter(page.request, "Saisie du jour");
// Le bouton de l'avis, au-dessus de l'outil : le panneau a été remonté depuis l'ouverture.
await page.locator("[data-site-revenir]").click();
await fenetre.waitFor({ timeout: 20000 });
check("retour : la fenêtre nomme ce qui a été saisi depuis l'ouverture", (await page.locator("[data-revenir-site-modifiees] ul").innerText()).trim() === "Observation ou hypothèse de contexte");
check("retour : la fenêtre s'ouvre sur « Annuler »", await page.locator("dialog [data-annuler]").evaluate((el) => el === document.activeElement));
await page.screenshot({ path: `${OUT}/etape01-revenir-confirme.png` });
await page.locator("dialog [data-annuler]").click();
await fenetre.waitFor({ state: "detached" });
check("retour : « Annuler » ne change rien", (await etape01()).observations.note === "Saisie du jour");
await (await blocSite()).locator("[data-site-projet-revenir]").click();
await fenetre.waitFor({ timeout: 20000 });
// Une autre page change l'étape 01 pendant que la fenêtre est ouverte : refus, et la fenêtre se met à jour.
await page.request.put(`${BASE}/projects/${projet.id}/steps/1/site`, { data: { ...(({ observedAt, elevation, ...o }) => o)((await etape01()).observations), source: "Relevé fictif" } });
await page.locator("[data-revenir-site-valider]").click();
await page.locator("[data-revenir-site-modifiees] li", { hasText: "Source / date / portée" }).waitFor({ timeout: 20000 });
check("retour : l'étape changée entre-temps est refusée et relue", (await page.locator("dialog [role='alert']").innerText()).includes("changé entre-temps") && (await etape01()).observations.note === "Saisie du jour");
await page.locator("[data-revenir-site-valider]").click();
await page.locator("[data-site-ouvert]", { hasText: "État d'avant remis" }).waitFor({ timeout: 20000 });
check("retour : confirmé, l'état d'avant est remis", (await etape01()).observations.note === "Saisie à garder");

// --- Un autre éditeur du projet défait l'ouverture ----------------------------------------------------------------------
const second = await browser.newContext({ viewport: { width: 1366, height: 800 } });
const adresse2 = `sites-second-${Date.now()}@example.com`;
await inscrireAvecContexte(second.request, BASE, { email: adresse2, password: "sites-second-pass-123" });
const partage = await inviterEtAccepter(appelPlaywright(page.request, BASE), appelPlaywright(second.request, BASE), projet.id, adresse2, "editeur");
check("second compte : éditeur du projet", partage.ok, JSON.stringify(partage.invite.body));
await choisir(siteB.id);
await validerOuverture("Colline nord");
const page2 = await second.newPage();
page2.on("pageerror", (e) => erreurs.push(e.message));
const bloc2 = async () => {
  await page2.waitForFunction(() => !!document.querySelector(".parcelle-tool iframe")?.contentDocument?.querySelector("[data-site-projet-revenir]"), null, { timeout: 60000 });
  const cadre = page2.frameLocator(".parcelle-tool iframe");
  await cadre.locator("details:has([data-site-projet])").evaluateAll((ds) => ds.forEach((d) => { if (!d.open) d.querySelector(":scope > summary")?.click(); }));
  return cadre.locator("[data-site-projet]");
};
await page2.goto(`${BASE}/projets/${projet.id}?module=parcours&etape=1`);
await (await bloc2()).locator("[data-site-projet-revenir]").click();
await page2.locator("[data-revenir-site-bilan]").waitFor({ timeout: 20000 });
const dit = await page2.locator("[data-revenir-site-bilan]").innerText();
check("second compte : la fenêtre dit qu'un autre compte a ouvert le site, et quand", dit.includes("Site ouvert par") && dit.includes("Ce site a été ouvert le"), dit.replace(/\n/g, " | "));
await page2.screenshot({ path: `${OUT}/etape01-revenir-autre-compte.png` });
await page2.locator("[data-revenir-site-valider]").click();
await page2.locator("[data-site-ouvert]", { hasText: "État d'avant remis" }).waitFor({ timeout: 20000 });
check("second compte : l'état d'avant est remis, et le premier compte suit de nouveau son site", (await etape01()).observations.note === "Saisie à garder" && (await api(`/sites?genre=projet&cible=${projet.id}`)).sites[0]?.id === siteA.id);
await page.request.post(`${BASE}/projects/${projet.id}/steps/1/site/site-projet/ouvrir`, { data: { siteId: siteB.id, revisionAttendue: 1 } });
await noter(second.request, "Saisie du second compte");
await page2.reload();
const refuse = await bloc2();
check("second compte : étape changée depuis, bouton inactif et raison écrite", (await refuse.locator("[data-site-projet-revenir]").isDisabled()) && (await refuse.locator("[data-site-projet-retour-refuse]").isVisible()));
await page2.screenshot({ path: `${OUT}/etape01-revenir-refuse.png` });
await second.close();

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Sites de projet : tout est vert.");
process.exit(echecs ? 1 : 0);
