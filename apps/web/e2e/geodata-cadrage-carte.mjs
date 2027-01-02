#!/usr/bin/env node
/**
 * F9-010 et X-263 (25.12.2026) : cadrage de la Carte GeoData. Après compilation du web, lancer avec Node et, au besoin,
 * CHROMIUM_PATH et OUT. Application et moteur WebGL réels ; session, API et tuiles simulées par Playwright.
 *  A. La personne déplace la carte avant l'arrivée du site actif : sa vue est gardée (X-263).
 *  B. Sans geste, le site actif cadre la carte ; ajouter ensuite une première couche garde ce cadrage (F9-010).
 *  C. Sans site, la première couche ajoutée cadre la carte sur son étendue (comportement gardé).
 *  D à F. Avant l'arrivée du site, un geste par bouton (zoom avant, nord, « Ma position ») garde aussi la vue.
 *  H. Sans site, une région choisie dans la barre territoriale puis une première couche : la carte reste sur la région.
 *  G. Sans site, un résultat de recherche choisi puis une première couche ajoutée : la carte reste sur le résultat.
 * Contour, couche et étendues SYNTHÉTIQUES (aucune position réelle).
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { cameraGeoData } from "./lib-camera-geodata.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-cadrage-carte");
const html = readFileSync(join(dist, "index.html"), "utf8");
mkdirSync(sortie, { recursive: true });
const base = "https://application.invalid";

const anneau = [[0.10, 0.10], [0.11, 0.10], [0.11, 0.11], [0.10, 0.11], [0.10, 0.10]];
const site = {
  id: "e0201622-ce7b-4aae-9728-1ebb008aaa12", nom: "Cadrage", actif: true, revision: 1, portee: "privee", origine: "kml",
  geometrie: { repere: "geographic", type: "Polygon", coordinates: [anneau] },
  perimetres: [{ echelle: "local", rayonM: null }, { echelle: "urbain", rayonM: null }, { echelle: "territorial", rayonM: null }, { echelle: "regional", rayonM: null }],
  creeLe: "2026-01-01T00:00:00Z", modifieLe: "2026-01-01T00:00:00Z",
};
// Couche synthétique dont l'étendue (centre 30° E, 20° N) est loin du site.
const empriseCouche = { type: "Polygon", coordinates: [[[25, 15], [35, 15], [35, 25], [25, 25], [25, 15]]] };
const couche = {
  id: "c-cadrage", titre: "Couche de cadrage", typeGeometrie: "polygone", raster: null, emprise: empriseCouche, nombreObjets: 1, indicateurs: [], proprietesExposees: [],
  styleDefaut: { mode: "simple", couleur: "#1a6b70" },
  version: { id: "v-cadrage", libelle: "Essai", licence: "ODbL 1.0", attribution: "Essai", privee: false, synthetique: true,
    droits: { consultation: "autorise", export: "autorise", tuiles: "autorise" }, source: { id: "s-cadrage", titre: "Essai", producteur: "Essai", theme: null } },
};
const fonds = [{ id: "neutre", libelle: "Fond neutre", type: "neutre", tuiles: null, attribution: "", export: true, zoomMax: null }];
const reponses = {
  "/auth/me": { id: "cad", email: "cad@example.test", displayName: "Cadrage", platformRole: "user", status: "active", emailVerified: true },
  "/notifications": { seenAt: null, items: [] }, "/projects": [],
  "/geodata/api/espace": { espace: { id: "cad", type: "personnel", creeLe: site.creeLe }, roles: [], capacites: [], fonds, geocodage: { externe: false, message: "" } },
  "/geodata/api/categories": { categories: [], affectations: {}, modifiable: false },
  "/geodata/api/catalogue": { couches: [couche], suivant: null }, "/geodata/api/zones": { zones: [] }, "/geodata/api/analyses": { analyses: [] },
  "/geodata/api/territoires": { pays: [] }, "/geodata/api/territoires/contours-pays": { pays: [] },
  "/geodata/api/registre-sources": { registre: null }, "/geodata/api/registre/projections": { regroupements: null },
  "/geodata/api/source/retenues": { revision: 0, retenues: [] },
  "/geodata/api/registre/natures": { regroupements: null, natures: [] }, "/geodata/api/registre/metier": { regroupements: null, domaines: [], statut: null },
  "/geodata/api/registre/referentiels": { regroupements: null, referentiels: [] }, "/geodata/api/registre/selection": { regroupements: null },
  // Résultat de recherche synthétique (coordonnées loin du site et de l'étendue de la couche).
  "/geodata/api/recherche": { resultats: [{ type: "coordonnees", libelle: "lon -40 lat -30", point: { lon: -40, lat: -30 }, provenance: "Coordonnées saisies" }] },
};

// Découpage synthétique : un pays et une région (centre -50, 41), loin de l'étendue de la couche.
const region = { code: "R1", nom: "Région d'essai", rang: 1, emprise: [-51, 40, -49, 42] };
const decoupage = {
  "/geodata/api/territoires": { pays: [{ code: "ZZ", nom: "Pays d'essai", niveaux: [{ code: "region", rang: 1, singulier: "Région", pluriel: "Régions" }] }] },
  "/geodata/api/territoires/ZZ/unites": { unites: [region] },
  "/geodata/api/territoires/ZZ/unites/R1": { ...region, pays: "ZZ", versionId: "v-decoupage", coucheId: "c-decoupage", ancetres: [], enfants: 0, attribution: "Essai",
    contour: { type: "Polygon", coordinates: [[[-51, 40], [-49, 40], [-49, 42], [-51, 42], [-51, 40]]] } },
};

async function intercepter(contexte, { attente, avecSite, avecDecoupage }) {
  await contexte.routeWebSocket("**/*", (ws) => void ws.close());
  await contexte.route("**/*", async (route) => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    if (req.method() === "GET" && origin === base) {
      if (req.isNavigationRequest() && pathname === "/geodata") return route.fulfill({ contentType: "text/html; charset=utf-8", body: html });
      if (pathname === "/geodata/api/sites") {
        await attente;
        return route.fulfill({ json: avecSite ? { sites: [site], garde: { actif: true, motif: "Cadrage" } } : { sites: [], garde: { actif: false, motif: null } } });
      }
      if (pathname === "/geodata/api/tableau-de-bord") return route.fulfill({ status: 404, json: { error: "not_found", message: "Aucun tableau de bord." } });
      if (avecDecoupage && Object.hasOwn(decoupage, pathname)) return route.fulfill({ json: decoupage[pathname] });
      if (Object.hasOwn(reponses, pathname)) return route.fulfill({ json: reponses[pathname] });
      const fichier = resolve(dist, "." + decodeURIComponent(pathname));
      if (fichier.startsWith(dist + sep) && existsSync(fichier) && statSync(fichier).isFile()) return route.fulfill({ path: fichier });
    }
    // Tuiles et données de la couche : hors sujet ici (le cadrage seul est contrôlé).
    return route.abort("blockedbyclient");
  });
}

const camera = async (page) => (await cameraGeoData(page))?.split(",").map(Number) ?? null;
const proche = (a, b, tol) => !!a && !!b && Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol && Math.abs(a[2] - b[2]) < 0.05;
async function attendreCamera(page, test, ms = 15000) {
  const fin = Date.now() + ms;
  let c = null;
  while (Date.now() < fin) { c = await camera(page); if (c && test(c)) return c; await page.waitForTimeout(250); }
  return c;
}
async function glisser(page) {
  const canvas = page.locator("[data-gd-moteur] canvas.maplibregl-canvas");
  const b = await canvas.boundingBox();
  const x = b.x + b.width * 0.5, y = b.y + b.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + i * 12, y + i * 6);
  await page.mouse.up();
}
async function ajouterCouche(page) {
  if (!(await page.locator("[data-gd-panneau]").count())) await page.locator("[data-gd-donnees]").click();
  await page.locator("[data-gd-onglet='catalogue']").click();
  const filtre = page.locator("[data-gd-filtre-catalogue]");
  await filtre.waitFor({ timeout: 15000 });
  await filtre.fill("cadrage");
  await page.locator("[data-gd-ajouter='c-cadrage']").click();
}

let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`); if (!ok) echecs++; };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });

async function scenario(nom, { avecSite, retenir, geolocalisation, avecDecoupage }, corps) {
  let relacher = () => {};
  const attente = retenir ? new Promise((r) => { relacher = r; }) : Promise.resolve();
  const contexte = await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: base,
    ...(geolocalisation ? { geolocation: geolocalisation, permissions: ["geolocation"] } : {}) });
  await intercepter(contexte, { attente, avecSite, avecDecoupage });
  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(String(e)));
  await page.goto(base + "/geodata");
  await page.locator("[data-gd-moteur] canvas.maplibregl-canvas").waitFor({ timeout: 30000 });
  await attendreCamera(page, () => true);
  try { await corps(page, () => relacher()); }
  catch (e) { check(`${nom} : déroulé`, false, String(e).slice(0, 300)); }
  check(`${nom} : aucune erreur de page`, erreurs.length === 0, erreurs.join(" | ").slice(0, 300));
  await contexte.close();
}

await scenario("A (geste avant le site)", { avecSite: true, retenir: true }, async (page, relacher) => {
  const depart = await camera(page);
  await glisser(page);
  const apresGeste = await attendreCamera(page, (c) => !proche(c, depart, 1e-4));
  check("A : le geste déplace la carte", !proche(apresGeste, depart, 1e-4), `${depart} → ${apresGeste}`);
  relacher();
  const arrive = await page.locator("[data-gd-moteur][data-gd-site-prive-carte]:not([data-gd-site-prive-carte=''])").waitFor({ timeout: 15000 }).then(() => true, () => false);
  check("A : le site est bien arrivé après le geste", arrive);
  await page.waitForTimeout(2500);
  const fin = await camera(page);
  check("A : le site arrive ensuite, la carte garde la vue de la personne (X-263)", proche(fin, apresGeste, 1e-4), `${apresGeste} → ${fin}`);
  await page.screenshot({ path: `${sortie}/X-263-geste-garde-1280.png` });
});

await scenario("B (site sans geste, puis couche)", { avecSite: true, retenir: false }, async (page) => {
  const surSite = await attendreCamera(page, (c) => Math.abs(c[0] - 0.105) < 0.01 && Math.abs(c[1] - 0.105) < 0.01);
  check("B : sans geste, le site actif cadre la carte", !!surSite && Math.abs(surSite[0] - 0.105) < 0.01 && Math.abs(surSite[1] - 0.105) < 0.01, String(surSite));
  await page.waitForTimeout(1500);
  const avant = await camera(page);
  await ajouterCouche(page);
  await page.waitForTimeout(2500);
  const apres = await camera(page);
  check("B : la première couche ajoutée garde le cadrage du site (F9-010)", proche(apres, avant, 1e-4), `${avant} → ${apres}`);
  await page.screenshot({ path: `${sortie}/F9-010-site-garde-1280.png` });
});

await scenario("C (sans site)", { avecSite: false, retenir: false }, async (page) => {
  await page.waitForTimeout(1500);
  await ajouterCouche(page);
  const cadre = await attendreCamera(page, (c) => Math.abs(c[0] - 30) < 1 && Math.abs(c[1] - 20) < 1);
  check("C : sans site ni geste, la première couche cadre sur son étendue", !!cadre && Math.abs(cadre[0] - 30) < 1 && Math.abs(cadre[1] - 20) < 1, String(cadre));
});

// D à F : un geste par bouton avant l'arrivée du site ; le site arrive ensuite et la vue de la personne est gardée.
for (const [lettre, cle, libelle, options] of [
  ["D", "zoom-plus", "zoom avant", {}],
  ["E", "nord", "nord en haut", {}],
  ["F", "position", "« Ma position »", { geolocalisation: { latitude: 45, longitude: -60 } }],
]) {
  await scenario(`${lettre} (${libelle} avant le site)`, { avecSite: true, retenir: true, ...options }, async (page, relacher) => {
    await page.locator(`[data-gd-barre-outil='${cle}']`).click();
    await page.waitForTimeout(1500);
    const apresGeste = await camera(page);
    if (cle === "position") check(`${lettre} : la carte va sur la position`, !!apresGeste && Math.abs(apresGeste[0] + 60) < 0.01 && Math.abs(apresGeste[1] - 45) < 0.01, String(apresGeste));
    relacher();
    await page.waitForTimeout(3000);
    const fin = await camera(page);
    check(`${lettre} : le site arrive ensuite, la vue choisie par ${libelle} est gardée`, proche(fin, apresGeste, 1e-4), `${apresGeste} → ${fin}`);
  });
}

await scenario("G (résultat de recherche, puis couche)", { avecSite: false, retenir: false }, async (page) => {
  await page.waitForTimeout(1500);
  await page.locator("[data-gd-loupe]").click();
  await page.locator("[data-gd-recherche]").fill("lon -40 lat -30");
  await page.locator("[data-gd-recherche]").press("Enter");
  await page.locator("[data-gd-resultat='coordonnees']").click();
  const surResultat = await attendreCamera(page, (c) => Math.abs(c[0] + 40) < 0.01 && Math.abs(c[1] + 30) < 0.01);
  check("G : la carte va sur le résultat choisi", !!surResultat && Math.abs(surResultat[0] + 40) < 0.01, String(surResultat));
  await page.waitForTimeout(1000);
  await ajouterCouche(page);
  await page.waitForTimeout(2500);
  const apres = await camera(page);
  check("G : la première couche ajoutée garde le lieu cherché", proche(apres, surResultat, 1e-4), `${surResultat} → ${apres}`);
});

await scenario("H (région choisie dans la barre territoriale, puis couche)", { avecSite: false, retenir: false, avecDecoupage: true }, async (page) => {
  // La barre territoriale est dans le fil, replié par défaut.
  await page.locator("[data-gd-mini-navigation]").click();
  await page.locator("[data-gd-territoires] select").first().selectOption("R1");
  const surRegion = await attendreCamera(page, (c) => Math.abs(c[0] + 50) < 0.5 && Math.abs(c[1] - 41) < 0.5);
  check("H : la carte va sur la région choisie", !!surRegion && Math.abs(surRegion[0] + 50) < 0.5, String(surRegion));
  await page.waitForTimeout(1000);
  const avant = await camera(page);
  await ajouterCouche(page);
  await page.waitForTimeout(2500);
  const apres = await camera(page);
  check("H : la première couche ajoutée garde la région choisie", proche(apres, avant, 1e-4), `${avant} → ${apres}`);
});

await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette cadrage de la Carte (F9-010, X-263) : tout est vert.");
process.exit(echecs ? 1 : 0);
