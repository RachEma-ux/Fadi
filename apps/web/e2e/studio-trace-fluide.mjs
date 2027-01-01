#!/usr/bin/env node
/**
 * Recette Studio — tracer dans une grande étude ne redessine ni le tableau des quantités ni la vue du niveau
 * (B7-étendu). L'application compilée tourne dans Chromium avec une API simulée en mémoire et une étude fictive de
 * 360 murs, baies et dalles sur trois niveaux, copiée d'une Planche. La recette COMPTE des redessins, jamais un temps :
 * elle donne le même résultat sur une machine chargée.
 *   1. vingt mouvements pendant un tracé : le même document reste affiché, le tableau n'est pas redessiné ;
 *   2. le document change (mur modifié) : le plan et le tableau suivent ;
 *   3. le niveau change : le plan suit ;
 *   4. le droit d'écrire change : la saisie d'ajustement disparaît pendant l'enregistrement, puis revient ; un compte
 *      en lecture seule ne l'a pas ;
 *   5. la langue change : tableau en anglais, nombres compris.
 *
 * node apps/web/e2e/studio-trace-fluide.mjs (STUDIO_WEB_DIST : une compilation déjà faite)
 */
import { readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";

const dist = process.env.STUDIO_WEB_DIST ? resolve(process.env.STUDIO_WEB_DIST) : fileURLToPath(new URL("../dist", import.meta.url));
const html = await readFile(resolve(dist, "index.html"), "utf8");
const origine = "https://studio-fluide.invalid";
const { applyStudioCommands, newStudioDocument } = await tsImport("@parcours/atelier-model", import.meta.url);
const { studioEffetsCommande } = await tsImport("@parcours/atelier-model/studio-cmd", import.meta.url);
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail !== "" ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

/** Étude fictive : `nx` × `ny` petits bâtiments par niveau, de trois murs, une porte, une fenêtre et une dalle. */
function etudeFictive(nx = 5, ny = 4, niveaux = 3) {
  const c = [];
  for (let k = 0; k < niveaux; k++) c.push(
    { toolId: "studio.niveau.definir", params: { id: `n${k}`, nom: `Niveau ${k + 1}`, cote: k * 3 } },
    { toolId: "studio.calque.creer", params: { id: `c${k}`, name: `Niveau ${k + 1}`, visible: true, locked: false } },
  );
  for (let k = 0; k < niveaux; k++) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const id = `${k}-${i}-${j}`, x = i * 14, y = j * 14, commun = { layerId: `c${k}`, niveauId: `n${k}` };
    const mur = (nom, a, b) => ({ toolId: "studio.architecture.mur", params: { id: `${nom}-${id}`, type: "wall", ...commun, axis: [a, b], thickness: 0.2, height: 2.8, base: k * 3, justification: "center" } });
    c.push(mur("sud", { x, y }, { x: x + 8, y }), mur("est", { x: x + 8, y }, { x: x + 8, y: y + 6 }), mur("refend", { x: x + 3, y: y + 0.1 }, { x: x + 3, y: y + 5 }),
      { toolId: "studio.architecture.ouverture", params: { id: `porte-${id}`, type: "opening", hostId: `sud-${id}`, position: 1, width: 0.9, height: 2.1, sill: 0, kind: "porte" } },
      { toolId: "studio.architecture.ouverture", params: { id: `fenetre-${id}`, type: "opening", hostId: `est-${id}`, position: 2, width: 1.2, height: 1.2, sill: 0.9, kind: "fenetre" } },
      { toolId: "studio.structure.element", params: { id: `dalle-${id}`, type: "slab", ...commun, contour: [{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }, { x, y: y + 10 }], thickness: 0.2, base: k * 3 - 0.2 } });
  }
  let d = newStudioDocument("doc-fluide");
  for (let i = 0; i < c.length; i += 200) d = applyStudioCommands(d, c.slice(i, i + 200));
  return { ...d, sources: [{
    id: "src", type: "source", format: "planche", versionFormat: "planche-studio/1", nomFichier: "Planche fictive", empreinteSha256: "0".repeat(64), recuLe: "2026-12-22T00:00:00.000Z",
    auteur: null, uniteLue: "m", uniteRetenue: "m", facteur: 1, repereSource: null, transformation: "identite", restrictions: null, objets: 360,
    planche: { id: "fictive", version: 1, enregistreeLe: "2026-12-22T00:00:00.000Z", convertisseur: "planche-studio/1" },
  }] };
}

const jour = new Date(0).toISOString();
const moi = { id: "u", email: "recette@fixture.invalid", displayName: "Recette", platformRole: "user" };
const projet = { id: "p", ownerId: "u", code: "P.FLU", name: "Étude fictive", modelRevision: 1, sourceExampleId: null, exampleMode: null, role: "proprietaire", createdAt: jour };
const etude = { id: "e", name: "Grande étude", projectId: "p", createdAt: jour, updatedAt: null, archived: false, initialVariantId: "v" };
const base = "/projects/p/studio/studies";
const chemin = `${base}/e/variants/v`;

function creerApi({ ecriture = true } = {}) {
  let tete = { id: "r1", parentRevisionId: null, document: etudeFictive() }, liberer = null, retenir = false;
  const contexte = () => ({ study: etude, variant: { id: "v", name: "Principale", studyId: "e", headRevisionId: tete.id, archived: false, derivedFrom: null }, revision: tete, canWrite: ecriture, archived: false, derivedFrom: null });
  const lectures = {
    "/auth/me": moi, "/health": { ok: true }, "/projects": [projet], "/projects/p": projet, "/notifications": { notifications: [], unread: 0 },
    [base]: { studies: [etude], exemple: null }, [`${base}/e/steps`]: { steps: [], available: [], canWrite: false }, [`${base}/e/publications`]: { publications: [] },
    "/projects/p/studio/preferences/catalogue": { droits: { lecture: true, ecriture: true, motif: null }, entrees: [] },
  };
  return {
    retenirEnvoi() { retenir = true; },
    libererEnvoi() { liberer?.(); },
    async servir(methode, adresse, corps) {
      if (methode === "GET" && adresse === chemin) return { json: contexte() };
      if (methode === "GET" && adresse === `${base}/e`) return { json: { study: etude, variants: [contexte().variant], canWrite: ecriture } };
      if (methode === "GET" && adresse in lectures) return { json: lectures[adresse] };
      if (methode === "POST" && adresse === `${chemin}/commands`) {
        if (retenir) { retenir = false; await new Promise((r) => { liberer = r; }); }
        const avant = tete, document = applyStudioCommands(avant.document, corps.commands), id = `r${Number(avant.id.slice(1)) + 1}`;
        const effects = studioEffetsCommande(avant.document, document, corps.commands, { revisionBase: avant.id, revisionSortie: id, source: "authenticated-session", auteurId: "u", requestId: corps.requestId });
        tete = { id, parentRevisionId: avant.id, document };
        return { json: { ...contexte(), replayed: false, effects } };
      }
      return { status: 404, json: { error: "not_found" } };
    },
  };
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const erreurs = [];
async function ouvrir(api, langue = "fr") {
  const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", locale: "fr-CH" });
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  await contexte.routeWebSocket("**/*", (s) => void s.close());
  await contexte.route("**/*", async (route) => {
    const q = route.request(), a = new URL(q.url());
    if (a.origin !== origine) return route.abort();
    if (q.isNavigationRequest()) return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
    const f = resolve(dist, "." + decodeURIComponent(a.pathname));
    if (q.method() === "GET" && f.startsWith(dist + sep) && (await stat(f).catch(() => null))?.isFile()) return route.fulfill({ path: f });
    return route.fulfill(await api.servir(q.method(), a.pathname, q.method() === "POST" ? q.postDataJSON() : null));
  });
  const page = await contexte.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(`${origine}/studio/projets/p/etudes/e/variantes/v?domaine=dessin`);
  await page.locator(MUR).first().waitFor();
  await page.locator(LIGNE).first().waitFor({ state: "attached" });
  await page.waitForTimeout(500);
  return { contexte, page };
}
const PLANCHE = "svg[data-studio-outil-actif]", MUR = '[data-studio-architecture-plan] [data-studio-type="wall"]', LIGNE = "[data-studio-quantites-objet]";
/**
 * Témoins lus dans React, sans rien changer au produit : le document reçu par la planche et le contenu du tableau.
 * Un redessin remet un nouvel objet ; sans redessin, l'objet est le même.
 */
const temoins = (page) => page.evaluate(({ PLANCHE }) => {
  const proprietes = (el) => el[Object.keys(el).find((k) => k.startsWith("__reactProps$"))];
  const plan = proprietes(document.querySelector(PLANCHE)).children.flat().find((x) => x?.props?.doc);
  const corps = document.querySelector("[data-studio-quantites-calque] tbody");
  const vus = (globalThis.__vusRecette ??= { ids: new WeakMap(), n: 0 });
  const id = (o) => { if (!vus.ids.has(o)) vus.ids.set(o, ++vus.n); return vus.ids.get(o); };
  return { document: id(plan.props.doc), tableau: id(proprietes(corps).children) };
}, { PLANCHE });
const bornes = (page) => page.locator("[data-studio-outil-actif]").boundingBox();
async function bouger(page, n = 20) {
  const b = await bornes(page), releves = [];
  for (let i = 0; i < n; i++) {
    await page.mouse.move(b.x + 200 + i * 12, b.y + 150 + i * 6);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    releves.push(await temoins(page));
  }
  return { documents: new Set(releves.map((r) => r.document)).size, tableaux: new Set(releves.map((r) => r.tableau)).size };
}

try {
  const api = creerApi();
  const { page, contexte } = await ouvrir(api);
  check("0. un seul niveau en plan, les 360 éléments au métré", (await page.locator(MUR).count()) === 60 && (await page.locator(LIGNE).count()) >= 300, `${await page.locator(MUR).count()} murs, ${await page.locator(LIGNE).count()} lignes`);

  await page.keyboard.press("l");
  const b = await bornes(page);
  await page.mouse.click(b.x + 200, b.y + 150);
  const trace = await bouger(page);
  const coordonnees = await page.locator("[data-studio-outil-actif='studio.dessin.ligne']").count();
  check("1a. le tracé suit la souris", coordonnees === 1);
  check("1b. vingt mouvements : un seul document affiché", trace.documents === 1, trace.documents);
  check("1c. vingt mouvements : tableau des quantités jamais redessiné", trace.tableaux === 1, trace.tableaux);

  // Second point : la ligne entre dans le brouillon.
  const avant = await temoins(page), lignes = await page.locator(LIGNE).count();
  await page.mouse.click(b.x + 420, b.y + 260);
  await page.locator(LIGNE).nth(lignes).waitFor({ state: "attached" });
  const apres = await temoins(page);
  check("2a. le dessin change : le plan suit", apres.document !== avant.document);
  check("2b. le dessin change : le tableau suit", (await page.locator(LIGNE).count()) === lignes + 1 && apres.tableau !== avant.tableau);
  await page.keyboard.press("Escape");

  api.retenirEnvoi();
  const saisie = page.locator("[data-studio-quantites-ajustement]");
  check("4a. droit d'écrire : saisie d'ajustement présente", (await saisie.count()) === 1);
  await page.keyboard.press("Control+s");
  await saisie.waitFor({ state: "detached" });
  check("4b. pendant l'enregistrement : saisie retirée", true);
  api.libererEnvoi();
  await saisie.waitFor({ state: "attached" });
  check("4c. après l'enregistrement : saisie rendue", true);

  const murs = () => page.locator(MUR).evaluateAll((l) => l.map((x) => x.getAttribute("data-studio-architecture")).sort().join());
  const premier = await murs();
  await page.keyboard.press("Control+F2");
  const choix = page.locator("[data-studio-vue-niveau]");
  await choix.waitFor({ state: "attached" });
  await choix.selectOption("n1");
  await page.locator('[data-studio-architecture-plan] [data-studio-architecture="sud-1-0-0"]').waitFor();
  check("3a. le niveau change : le plan suit", (await murs()) !== premier && (await page.locator(MUR).count()) === 60);
  await choix.selectOption("");
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 180, MUR);
  check("3b. tous les niveaux : les 180 murs", true);
  await contexte.close();

  const lecteur = await ouvrir(creerApi({ ecriture: false }));
  check("4d. lecture seule : aucune saisie, tableau présent", (await lecteur.page.locator("[data-studio-quantites-ajustement]").count()) === 0 && (await lecteur.page.locator(LIGNE).count()) > 0);
  const nombreFr = await lecteur.page.locator("[data-studio-quantites-total] tbody td strong").first().innerText();
  await lecteur.contexte.close();

  const anglais = await ouvrir(creerApi(), "en");
  await anglais.page.locator("#studio-quantites-titre", { hasText: "Quantities" }).waitFor({ state: "attached" });
  const nombreEn = await anglais.page.locator("[data-studio-quantites-total] tbody td strong").first().innerText();
  check("5. en anglais : titre et nombres du tableau", nombreEn !== nombreFr && /^[\d,.]+$/.test(nombreEn), `${nombreFr} / ${nombreEn}`);
  await anglais.contexte.close();
  check("Aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await navigateur.close();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette verte");
process.exit(echecs ? 1 : 0);
