#!/usr/bin/env node
/**
 * GDE-L12d · adresse directe vers un diagramme publié de GeoData (Studio 05 › Présenter › Vues, Portfolio).
 * API réelle et base JETABLE seulement : deux comptes de recette, une zone dessinée, un diagramme publié sans couche.
 * Vérifie : le lien ouvre le diagramme et sa révision ; le retour ramène à la page d'origine ; un lecteur sans droit
 * reçoit un message clair et rien ne s'ouvre ; une zone changée depuis la publication est dite, sans substitution ;
 * un bouton rouvre alors la composition avec la zone de l'époque (PLA-517) ;
 * un diagramme absent reçoit le même avis que les droits, sans dialogue (r1). Le retour ne passe par l'historique
 * qu'avec l'état posé par Fadi (onglet neuf, autre site, page rechargée). Aucune donnée réelle : la zone est un carré.
 *
 *   FADI_RECETTE_JETABLE=oui BASE_URL=http://localhost:3001 OUT=atelier-captures/geodata-diagramme-adresse \
 *     node apps/web/e2e/geodata-diagramme-adresse.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname) || process.env.FADI_RECETTE_JETABLE !== "oui") {
  throw new Error("Une API locale de recette jetable est requise (FADI_RECETTE_JETABLE=oui).");
}
const OUT = process.env.OUT ? resolve(process.env.OUT) : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// Modèle pur lu par Vite, comme les recettes GDE : composition initiale et adresse du domaine (même fonction que l'UI).
const vite = await createServer({ root: join(RACINE, "apps/web"), configFile: false, logLevel: "error",
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const { COMPOSITION_INITIALE } = await vite.ssrLoadModule(join(RACINE, "packages/geodata-model/src/composition.ts"));
const { adresseDiagrammeGeoData } = await vite.ssrLoadModule(join(RACINE, "packages/domain-model/src/studio-etude.ts"));
await vite.close();

const T = {
  acces: "Diagramme indisponible : il n’existe plus, ou vos droits ne permettent pas de le lire.",
  zone: "Diagramme indisponible : la zone a changé depuis sa publication.",
  retourEtude: "Retour à l’étude", retourPortfolio: "Retour au Portfolio",
  ouverte: "Révision ouverte",
};
const ORIGINE_ETUDE = "/studio/analyse-sites?onglet=presenter";
const carre = [[0.1, 0.1], [0.101, 0.1], [0.101, 0.101], [0.1, 0.101], [0.1, 0.1]];

async function compte(browser, nom, viewport) {
  const contexte = await browser.newContext({ viewport, ...(viewport.width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  const page = await contexte.newPage();
  const r = await inscrireAvecContexte(page.request, BASE, { email: `${nom}-${Date.now()}@example.test`, password: "geodata-recette-123" });
  assert.equal(r.status, 201, `inscription ${nom}`);
  const lectures = [];
  page.on("request", (q) => { const u = new URL(q.url()); if (u.pathname.startsWith("/geodata/api/diagrammes")) lectures.push(q.method() + " " + u.pathname); });
  return { contexte, page, lectures };
}
async function api(page, methode, chemin, data) {
  const r = await page.request.fetch(BASE + "/geodata/api/" + chemin, { method: methode, headers: { origin: BASE }, ...(data ? { data } : {}) });
  assert.ok(r.ok(), `${methode} ${chemin} : ${r.status()} ${await r.text()}`);
  return r.json();
}
const avis = (page) => page.locator("[data-gd-diagramme-adresse]");
const dialogue = (page) => page.locator("dialog.gd-diagramme");
// La carte est cachée par une feuille de style, pas par un masque : un masque se peint par-dessus le panneau Études
// et la barre du bas, qui recouvrent la carte sur téléphone (captures 390 « zone » et « absent » du 22.12).
async function capturer(page, nom) {
  if (OUT) await page.screenshot({ path: join(OUT, nom), style: "canvas, .maplibregl-map, dialog.gd-diagramme svg { visibility: hidden !important; }" });
}
/** Le motif est à l'écran, sans défilement, et rien ne le recouvre (contrôle à 390 comme à 1280). */
async function motifVisible(page, texte) {
  const motif = avis(page).getByText(texte, { exact: true });
  await motif.waitFor();
  const visible = await motif.evaluate((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return false;
    const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!dessus && (el === dessus || el.contains(dessus) || dessus.contains(el));
  });
  assert.ok(visible, `motif visible à l'écran : ${texte}`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const largeur = viewport.width;
    // Auteur : une zone, un diagramme publié (sans couche : aucune source requise, aucun calcul).
    const a = await compte(browser, "l12d-auteur", viewport);
    const zone = await api(a.page, "POST", "zones", { nature: "zone", nom: "Zone L12d", provenance: "dessin", texte: "",
      geometrie: { type: "Polygon", coordinates: [carre] } });
    const brouillon = await api(a.page, "POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "Diagramme L12d",
      mode: "cercle", carte: { ...COMPOSITION_INITIALE, couches: [] }, traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })) });
    await api(a.page, "POST", `diagrammes/${brouillon.id}/publier`, { attendue: 1 });
    const { publies } = await api(a.page, "GET", `diagrammes/publies?zoneId=${zone.id}`);
    const reference = publies[0].reference;
    const etude = adresseDiagrammeGeoData(reference, "etude"), portfolio = adresseDiagrammeGeoData(reference, "portfolio");
    assert.doesNotMatch(etude, /[#&](v|c|carte|i)=/, "aucune position dans l'adresse");

    const toucher = (l) => (largeur < 500 ? l.tap() : l.click());
    const lectureDiagramme = `GET /geodata/api/diagrammes/${reference.id}/${reference.revision}`;

    // 1. Lien ouvert (sans état de Fadi, comme un lien collé) : la révision est relue par sa route avant le dialogue,
    //    puis ouverte ; l'adresse garde le diagramme, sans position. Échap ferme le dialogue, le volet Études reste visible.
    await a.page.goto(BASE + ORIGINE_ETUDE);
    await a.page.goto(BASE + etude);
    await dialogue(a.page).waitFor();
    await dialogue(a.page).getByText(T.ouverte, { exact: true }).waitFor();
    assert.ok(a.lectures.includes(lectureDiagramme), "révision relue par sa route");
    assert.equal(await avis(a.page).getAttribute("data-gd-diagramme-adresse"), "ouvrir");
    await dialogue(a.page).getByRole("button", { name: T.retourEtude }).waitFor();
    assert.doesNotMatch(new URL(a.page.url()).hash, /[#&](v|c|carte)=/, "aucune position écrite pendant l'ouverture");
    await capturer(a.page, `l12d-${largeur}-ouvert.png`);
    await a.page.keyboard.press("Escape");
    await dialogue(a.page).waitFor({ state: "hidden" });
    await avis(a.page).getByRole("button", { name: T.retourEtude }).waitFor();

    // R1-064 : autre volet, puis retour dans Études : le volet est remonté, le dialogue ne se rouvre pas. Son bouton est
    // là, donc la zone et son diagramme sont lus : une réouverture aurait déjà eu lieu.
    const voletParMenu = async (v) => {
      await toucher(a.page.locator("[data-gd-menu]"));
      if (!(await a.page.locator(`[data-gd-volet="${v}"]`).isVisible())) await toucher(a.page.locator("[data-gd-menu-cartes]"));
      await toucher(a.page.locator(`[data-gd-volet="${v}"]`));
      await a.page.locator(`[data-gd-volet-ouvert='${v}']`).waitFor();
    };
    await voletParMenu("import");
    await voletParMenu("etudes");
    await avis(a.page).getByRole("button", { name: T.retourEtude }).waitFor();
    await a.page.locator("[data-gd-diagramme]").first().waitFor({ state: "attached" });
    assert.equal(await dialogue(a.page).isVisible(), false, "R1-064 : le dialogue ne se rouvre pas au retour dans Études");

    // 2. Arrivée depuis l'étude : navigation interne avec l'état que pose le lien (react-router le range dans
    //    history.state.usr ; le lien réel est vérifié par studio-gde.mjs). Page rechargée : diagramme et état gardés ;
    //    le retour de l'en-tête du dialogue revient par l'historique, à l'étude.
    await a.page.goto(BASE + ORIGINE_ETUDE);
    await a.page.evaluate((cible) => {
      window.history.pushState({ usr: { diagrammeGeoData: "etude" }, key: "l12d", idx: (window.history.state?.idx ?? 0) + 1 }, "", cible);
      window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    }, etude);
    await dialogue(a.page).getByText(T.ouverte, { exact: true }).waitFor();
    await a.page.reload();
    await dialogue(a.page).getByRole("button", { name: T.retourEtude }).waitFor();
    await capturer(a.page, `l12d-${largeur}-retour.png`);
    await toucher(dialogue(a.page).getByRole("button", { name: T.retourEtude }));
    await a.page.waitForURL((u) => u.pathname + u.search === ORIGINE_ETUDE);

    // 3. Droits insuffisants, onglet neuf : avis visible sans rien ouvrir, aucun dialogue, diagramme jamais demandé ;
    //    « Retour au Portfolio » sans état de Fadi mène à l'accueil, jamais à about:blank.
    const b = await compte(browser, "l12d-lecteur", viewport);
    await b.page.goto(BASE + portfolio);
    await avis(b.page).getByText(T.acces, { exact: true }).waitFor();
    assert.equal(await avis(b.page).getAttribute("data-gd-diagramme-adresse"), "acces");
    assert.equal(await dialogue(b.page).count(), 0, "aucun dialogue pour un lecteur sans droit");
    assert.ok(!b.lectures.some((l) => l.includes(reference.id)), "le diagramme n'est pas demandé sans zone lisible");
    await motifVisible(b.page, T.acces);
    await capturer(b.page, `l12d-${largeur}-droits.png`);
    // Zone illisible pour ce lecteur : l'adresse garde le diagramme, y compris après un rechargement (relecture E-27 de L12d-r1).
    const diagrammeDe = (url) => { const h = new URLSearchParams(new URL(url).hash.slice(1)); return [h.get("z"), h.get("d")].join(" "); };
    const attendu = diagrammeDe(BASE + portfolio);
    assert.equal(diagrammeDe(b.page.url()), attendu, "adresse gardée, zone illisible");
    await b.page.reload();
    await avis(b.page).getByText(T.acces, { exact: true }).waitFor();
    assert.equal(diagrammeDe(b.page.url()), attendu, "adresse gardée après rechargement");
    await toucher(avis(b.page).getByRole("button", { name: T.retourPortfolio }));
    await b.page.waitForURL((u) => u.origin === BASE && u.pathname === "/");
    // Arrivée depuis un autre site : même retour par défaut, on ne sort pas vers ce site.
    await b.page.setContent(`<a id="lien" href="${BASE + portfolio}">GeoData</a>`);
    await toucher(b.page.locator("#lien"));
    await avis(b.page).getByRole("button", { name: T.retourPortfolio }).waitFor();
    await toucher(avis(b.page).getByRole("button", { name: T.retourPortfolio }));
    await b.page.waitForURL((u) => u.origin === BASE && u.pathname === "/");
    await b.contexte.close();

    // 4. Zone changée depuis la publication : avis visible sans rien ouvrir, aucune relecture, aucun dialogue.
    await api(a.page, "PUT", `zones/${zone.id}`, { revisionAttendue: zone.revision, nom: "Zone L12d modifiée" });
    a.lectures.length = 0;
    await a.page.goto(BASE + etude);
    await a.page.reload();
    await avis(a.page).getByText(T.zone, { exact: true }).waitFor();
    assert.equal(await avis(a.page).getAttribute("data-gd-diagramme-adresse"), "zone");
    assert.equal(await dialogue(a.page).count(), 0, "aucun dialogue quand la zone a changé");
    assert.ok(!a.lectures.some((l) => l.includes(reference.id)), "le diagramme n'est pas relu sur une autre zone");
    await avis(a.page).getByRole("button", { name: T.retourEtude }).waitFor();
    await motifVisible(a.page, T.zone);
    await capturer(a.page, `l12d-${largeur}-zone.png`);

    // PLA-517 : la composition se rouvre avec la zone de l'époque, sur demande, en lecture seule ; Échap revient à l'éditeur.
    await toucher(avis(a.page).locator("[data-gd-voir-epoque]"));
    await dialogue(a.page).locator("[data-gd-epoque=disponible]").waitFor();
    assert.equal(await dialogue(a.page).locator("footer, aside").count(), 0, "aucune commande d'édition sur la composition d'époque");
    await a.page.keyboard.press("Escape");
    await dialogue(a.page).locator("[data-gd-voir-epoque]").waitFor();
    await a.page.goto("about:blank");

    // 5. Diagramme absent, zone lisible à sa révision : même avis que les droits (on ne révèle pas lequel), aucun dialogue.
    const absent = adresseDiagrammeGeoData({ id: "absent-l12d", revision: 1, zone: { id: zone.id, revision: zone.revision + 1 } }, "etude");
    await a.page.goto(BASE + absent);
    await a.page.reload();
    await avis(a.page).getByText(T.acces, { exact: true }).waitFor();
    assert.equal(await avis(a.page).getAttribute("data-gd-diagramme-adresse"), "acces");
    assert.equal(await dialogue(a.page).count(), 0, "aucun dialogue pour un diagramme absent");
    await avis(a.page).getByRole("button", { name: T.retourEtude }).waitFor();
    await motifVisible(a.page, T.acces);
    await capturer(a.page, `l12d-${largeur}-absent.png`);
    await a.contexte.close();

    console.log(`GDE-L12d ${largeur} : lien ouvert, retour, droits insuffisants, zone changée et diagramme absent vérifiés.`);
  }
} finally {
  await browser.close();
}
