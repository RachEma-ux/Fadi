#!/usr/bin/env node
/**
 * Recette « Serveur arrêté » : application construite servie par l'API (WEB_DIST), vrai service worker. La recette place un
 * relais entre le navigateur et l'API, puis l'arrête : plus aucune connexion n'aboutit, comme pour un utilisateur sans réseau.
 * (`context.setOffline` ne suffit pas : selon la version de Chromium, le cache HTTP répond à la place du service worker.)
 *
 * 1. appareil où l'ANCIEN service worker est déjà installé (celui qui respectait `Vary`) : la mise à jour s'installe seule ;
 * 2. serveur arrêté, page rechargée : la Planche s'ouvre avec son dessin ; un tracé fait sans réseau survit à un rechargement ;
 * 3. serveur revenu : le dessin est intact, le serveur reçoit le tracé fait sans réseau ;
 * 4. version suivante publiée : la page montre la nouvelle version dès le rechargement, jamais l'ancienne copie.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/hors-ligne-serveur-arrete node apps/web/e2e/hors-ligne-serveur-arrete.mjs
 */
import { mkdirSync } from "node:fs";
import http from "node:http";
import { chromium } from "playwright";
import { attendreDansLaPage } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/hors-ligne-serveur-arrete";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const BUILD = (await (await fetch(`${BASE}/index.html`)).text()).match(/<meta name="fadi-build" content="([^"]+)">/)?.[1];
if (!BUILD) throw new Error("identifiant du build introuvable : l'API doit servir l'application construite (WEB_DIST)");

/** Version servie par le relais : le build tel quel, un build plus ancien au service worker fautif, ou un build suivant. */
let version = "ancienne";
const transformer = (chemin, texte) => {
  if (version === "actuelle") return texte;
  const t = texte.replaceAll(BUILD, `${BUILD}-${version}`);
  return version === "ancienne" && chemin === "/sw.js" ? t.replaceAll("ignoreVary: true", "ignoreVary: false") : t;
};
const vers = new URL(BASE);
const connexions = new Set();
let relais = null;
let port = 0;
const demarrer = async () => {
  relais = http.createServer((q, r) => {
    const headers = { ...q.headers, host: vers.host };
    if (headers.origin) headers.origin = vers.origin;
    if (headers.referer) headers.referer = headers.referer.replace(/^https?:\/\/[^/]+/, vers.origin);
    delete headers["accept-encoding"];
    delete headers["if-none-match"];
    delete headers["if-modified-since"];
    const amont = http.request({ host: vers.hostname, port: vers.port || 80, path: q.url, method: q.method, headers }, (x) => {
      const chemin = q.url.split("?")[0];
      if (!/text\/html/.test(x.headers["content-type"] ?? "") && chemin !== "/sw.js" && chemin !== "/chargement.json") { r.writeHead(x.statusCode, x.headers); x.pipe(r); return; }
      const morceaux = [];
      x.on("data", (m) => morceaux.push(m));
      x.on("end", () => {
        const corps = Buffer.from(transformer(chemin, Buffer.concat(morceaux).toString("utf8")));
        const h = { ...x.headers, "content-length": corps.length };
        delete h["transfer-encoding"];
        delete h.etag;
        r.writeHead(x.statusCode, h);
        r.end(corps);
      });
    });
    amont.on("error", () => r.destroy());
    r.on("close", () => amont.destroy());
    q.pipe(amont);
  });
  relais.on("connection", (s) => { connexions.add(s); s.on("close", () => connexions.delete(s)); });
  await new Promise((ok, non) => { relais.once("error", non); relais.listen(port, "localhost", ok); });
  port = relais.address().port;
};
const arreter = async () => {
  const fin = new Promise((ok) => relais.close(ok));
  for (const s of connexions) s.destroy();
  await fin;
};

await demarrer();
const SITE = `http://localhost:${port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const planchePrete = async () => {
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 30000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
/**
 * La page est tenue par le service worker de ce build, dont les trois caches sont remplis (l'installation est finie).
 * Installé ne suffit pas : tant que le nouveau attend son tour (`waiting`), la page est encore tenue par l'ancien, lui aussi
 * « activated ». Rechargée à l'instant de la relève, elle est confiée à l'ancien, que le navigateur ferme sans rendre sa réponse.
 */
const installe = (build) => attendreDansLaPage(page, async (b) => {
  const c = navigator.serviceWorker?.controller, r = await navigator.serviceWorker?.getRegistration();
  return c?.state === "activated" && (await caches.keys()).includes(`fadi-modules-${b}`) && !!r && !r.installing && !r.waiting && r.active === c;
}, build, { timeout: 60000 });
const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
const ecran = async (q) => {
  const b = await page.locator("[data-planche-vue] canvas").boundingBox();
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return [b.x + e.x, b.y + e.y];
};
/** Rectangle de 2 × 1 m tracé au sol depuis ce coin. */
const rectangle = async (x, y, attendu) => {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("r");
  const p = await ecran({ x, y, z: 0 });
  await page.mouse.move(...p, { steps: 4 });
  await page.mouse.click(...p);
  await page.mouse.move(...(await ecran({ x: x + 1, y: y + 0.5, z: 0 })), { steps: 4 });
  await page.keyboard.type("2;1");
  await page.keyboard.press("Enter");
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n, attendu);
  await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor();
};
const recuParLeServeur = (n) => attendreDansLaPage(page, async (attendu) => {
  const { planches } = await (await fetch("/sandbox/planches")).json();
  if (!planches?.length) return false;
  const compter = (v) => (v && typeof v === "object" ? (v.racine?.faces ? Object.keys(v.racine.faces).length : Math.max(0, ...Object.values(v).map(compter))) : 0);
  return compter(await (await fetch(`/sandbox/planches/${planches[0].id}`)).json()) === attendu;
}, n, { timeout: 60000 });
const buildAffiche = () => page.evaluate(() => document.querySelector('meta[name="fadi-build"]')?.content);

try {
  // 1. Un appareil déjà équipé de l'ancien service worker reçoit la mise à jour.
  await inscrireDansLaPage(page, `serveur-arrete-${Date.now()}@example.com`, "serveur-arrete-ci-123", SITE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${SITE}/sandbox`);
  await planchePrete();
  await installe(`${BUILD}-ancienne`);
  await rectangle(0, 0, 1);
  await recuParLeServeur(1);
  version = "actuelle";
  await page.reload();
  await planchePrete();
  await installe(BUILD);
  check("ancien service worker déjà installé : la mise à jour s'installe au premier rechargement en ligne", (await buildAffiche()) === BUILD);

  // 2. Serveur arrêté.
  await arreter();
  if (await page.evaluate(() => fetch("/health", { cache: "no-store" }).then(() => true, () => false))) throw new Error("arrêt du serveur sans effet");
  await page.reload();
  const ouverte = await planchePrete().then(() => true, () => false);
  check("serveur arrêté, page rechargée : la Planche s'ouvre (script et style rendus par le service worker)", ouverte);
  await page.screenshot({ path: `${OUT}/sans-reseau.png` });
  if (!ouverte) throw new Error("page blanche sans réseau");
  check("serveur arrêté : le dessin est là", (await faces()) === 1, `${await faces()} face`);
  await rectangle(3, 0, 2);
  await page.reload();
  await planchePrete();
  check("serveur toujours arrêté : le tracé fait sans réseau survit au rechargement", (await faces()) === 2, `${await faces()} faces`);

  // 3. Serveur revenu.
  await demarrer();
  await page.reload();
  await planchePrete();
  check("serveur revenu : le dessin est intact", (await faces()) === 2, `${await faces()} faces`);
  await recuParLeServeur(2);
  check("serveur revenu : il reçoit le tracé fait sans réseau", true);

  // 4. Version suivante.
  version = "suivante";
  await page.reload();
  await planchePrete();
  check("version suivante publiée : affichée dès le rechargement, jamais l'ancienne copie", (await buildAffiche()) === `${BUILD}-suivante`);
  await installe(`${BUILD}-suivante`);
  await arreter();
  await page.reload();
  await planchePrete();
  check("version suivante, serveur arrêté : c'est elle qui s'ouvre, avec le dessin", (await buildAffiche()) === `${BUILD}-suivante` && (await faces()) === 2);
  const gardes = await page.evaluate(async () => { const l = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) l.push(new URL(r.url).pathname); return l; });
  const etrangers = gardes.filter((c) => !/^\/(assets|parcelle)\/|^\/(index\.html|chargement\.json|favicon\.svg)$/.test(c));
  check("aucune réponse de l'API dans les caches du service worker", gardes.length > 0 && etrangers.length === 0, etrangers.join(", "));
} catch (e) {
  check("recette menée à son terme", false, String(e?.stack ?? e));
  await page.screenshot({ path: `${OUT}/echec.png` }).catch(() => undefined);
} finally {
  await browser.close();
  if (relais?.listening) await arreter();
}
console.log(echecs ? `${echecs} échec(s)` : "Serveur arrêté : recette verte");
process.exit(echecs ? 1 : 0);
