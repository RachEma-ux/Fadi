/**
 * Recette PLA-302 : une grande scène se dessine par zones, sans que rien ne change à l'écran.
 * - 1 800 boîtes en huit îlots (scène inventée) : la vue d'ensemble tient en peu de dessins ;
 * - de près, les îlots hors de l'image ne sont plus dessinés ;
 * - un clic choisit la boîte pointée, dans chaque îlot visible ;
 * - la carte graphique perd son contexte : la même image revient, le clic choisit toujours ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-grande-scene LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-grande-scene.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-grande-scene";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${LANGUE.startsWith("en") ? "en" : "fr"}`;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Une boîte de 1 m, posée 1 800 fois : huit îlots de 15 × 15, à 60 m les uns des autres. */
const ILOTS = 8, COTE = 15;
const centre = (n) => ({ x: (n % 4) * 60, y: Math.floor(n / 4) * 60 });
function scene() {
  const P = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const sommets = Object.fromEntries(P.map(([x, y, z], i) => [`s${i + 1}`, { id: `s${i + 1}`, position: { x, y, z } }]));
  const aretes = Object.fromEntries([[1, 2], [2, 3], [3, 4], [4, 1], [5, 6], [6, 7], [7, 8], [8, 5], [1, 5], [2, 6], [3, 7], [4, 8]].map(([a, b], i) => [`a${i + 11}`, { id: `a${i + 11}`, a: `s${a}`, b: `s${b}` }]));
  const faces = Object.fromEntries([[[1, 4, 3, 2], [0, 0, -1]], [[5, 6, 7, 8], [0, 0, 1]], [[1, 2, 6, 5], [0, -1, 0]], [[2, 3, 7, 6], [1, 0, 0]], [[3, 4, 8, 7], [0, 1, 0]], [[4, 1, 5, 8], [-1, 0, 0]]]
    .map(([l, [x, y, z]], i) => [`f${i + 31}`, { id: `f${i + 31}`, exterieur: l.map((k) => `s${k}`), trous: [], normale: { x, y, z } }]));
  const occurrences = {};
  for (let n = 0; n < ILOTS; n++) for (let i = 0; i < COTE; i++) for (let j = 0; j < COTE; j++) {
    const id = `o${1000 + n * COTE * COTE + i * COTE + j}`, c = centre(n);
    occurrences[id] = { id, definition: "d50", transformation: [1, 0, 0, c.x + i * 2, 0, 1, 0, c.y + j * 2, 0, 0, 1, 0, 0, 0, 0, 1] };
  }
  const modele = { racine: { sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences }, definitions: { d50: { id: "d50", nom: "Boîte", genre: "composant", contenu: { sommets, aretes, faces, courbes: {}, occurrences: {} } } }, prochainId: 5000 };
  return JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2026-12-25T00:00:00.000Z", modele });
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (LANGUE.startsWith("en")) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
// Ce que la page demande à la carte graphique, par image.
await context.addInitScript(() => {
  const p = WebGL2RenderingContext.prototype;
  window.__dessins = { appels: 0, triangles: 0, images: 0 };
  const effacer = p.clear;
  p.clear = function (...a) { window.__dessins.images++; return effacer.apply(this, a); };
  for (const nom of ["drawElements", "drawArrays"]) {
    const origine = p[nom];
    p[nom] = function (...a) {
      window.__dessins.appels++;
      if (a[0] === 4) window.__dessins.triangles += (nom === "drawElements" ? a[1] : a[2]) / 3;
      return origine.apply(this, a);
    };
  }
});
const page = await context.newPage();
page.setDefaultTimeout(15_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `pla302-${Date.now()}@example.com`, "planche-pla302-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await attendreSynchroAuRepos(page, { envoiAccepte: true });
await page.evaluate((valeur) => new Promise((ok, ko) => {
  const q = indexedDB.open("fadi-local");
  q.onerror = () => ko(q.error);
  q.onsuccess = () => {
    const tx = q.result.transaction("keyValue", "readwrite");
    tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value: valeur, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => { q.result.close(); ok(null); };
    tx.onerror = () => ko(tx.error);
  };
}), scene());
await page.reload();
await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().racine.occurrences ?? {}).length === 1800, null, { timeout: 60_000 });
const cadrer = async () => { await page.locator("[data-planche-cadrer]").first().click(); await page.waitForTimeout(600); };
await cadrer();

const toile = page.locator("[data-planche-vue] canvas").first();
/** Place de la vue dans la page, relue à chaque geste : une prise d'image peut faire défiler la page. */
const place = () => toile.boundingBox();
/** Une image redessinée : la molette bouge d'un rien. */
const uneImage = async () => {
  await page.evaluate(() => { Object.assign(window.__dessins, { appels: 0, triangles: 0, images: 0 }); });
  const r = await place();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.wheel(0, 1);
  await page.waitForTimeout(300);
  return page.evaluate(() => { const { appels, triangles, images } = window.__dessins; return { appels: Math.round(appels / images), triangles: Math.round(triangles / images) }; });
};
/** Image du dessin seul, sans boutons ni bulles, une fois posé : deux prises égales de suite. */
const image = async () => {
  const seul = await page.addStyleTag({ content: "body * { visibility: hidden !important; } [data-planche-vue] canvas { visibility: visible !important; }" });
  let prise = await toile.screenshot();
  for (let k = 0; k < 20; k++) {
    await page.waitForTimeout(250);
    const suivante = await toile.screenshot();
    if (suivante.equals(prise)) break;
    prise = suivante;
  }
  await seul.evaluate((e) => e.remove());
  return prise;
};
const ecran = (p) => page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
/**
 * Dessus d'une boîte, pointé à la souris ou au doigt ; la sélection doit être cette boîte. La sélection d'avant est vidée :
 * elle agrandit la barre d'actions, qui couvre au téléphone le haut du dessin. Un point couvert est dit, jamais touché.
 */
const pointer = async (n, i, j) => {
  const c = centre(n), id = `o${1000 + n * COTE * COTE + i * COTE + j}`, p = await ecran({ x: c.x + i * 2 + 0.5, y: c.y + j * 2 + 0.5, z: 1 });
  if (!p) return "hors de l'image";
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await page.waitForFunction(() => window.fadiPlanche.selection().length === 0);
  const r = await place(), [x, y] = [r.x + p.x, r.y + p.y];
  const dessus = await page.waitForFunction(([a, b]) => document.elementFromPoint(a, b)?.tagName === "CANVAS", [x, y], { timeout: 5000 }).then(() => true, () => false);
  if (!dessus) return `${id} couverte par l'interface`;
  if (TELEPHONE) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.waitForTimeout(120);
  const choisi = await page.evaluate(() => window.fadiPlanche.selection().join());
  return choisi === id ? "" : `${id} pointée, « ${choisi} » choisie`;
};

const ensemble = await uneImage();
check(`${SUITE} : vue d'ensemble, peu de dessins pour 1 800 boîtes`, ensemble.appels > 0 && ensemble.appels <= 60, `${ensemble.appels} dessins, ${ensemble.triangles} triangles`);
await page.screenshot({ path: `${OUT}/${SUITE}-1-ensemble.png` });

// Au plus près : le centre d'un îlot, ramené sous le pointeur par la molette, jusqu'à voir ses boîtes à 60 px d'écart.
const but = { x: centre(5).x + 14.5, y: centre(5).y + 14.5, z: 1 };
const approcher = async () => {
  for (let k = 0; k < 40; k++) {
    const [p, q] = [await ecran(but), await ecran({ ...but, x: but.x + 2 })];
    if (Math.hypot(q.x - p.x, q.y - p.y) > 60) break;
    const r = await place();
    await page.mouse.move(r.x + p.x, r.y + p.y);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(40);
  }
  await image();
};
await approcher();
const pres = await uneImage();
check(`${SUITE} : de près, les îlots hors de l'image ne sont plus dessinés`, pres.triangles > 0 && pres.triangles < 0.65 * ensemble.triangles, `${pres.triangles} triangles au lieu de ${ensemble.triangles}`);
const fautes = [];
for (const [i, j] of [[7, 7], [6, 7], [7, 6], [8, 7]]) { const f = await pointer(5, i, j); if (f) fautes.push(f); }
check(`${SUITE} : un clic choisit la boîte pointée`, fautes.length === 0, fautes.join(" ; "));
await page.screenshot({ path: `${OUT}/${SUITE}-2-pres.png` });

// Même geste avant et après la perte : la vue entière, rien de choisi, le pointeur hors du dessin.
const repos = async () => {
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await cadrer();
  await page.mouse.move(5, 5);
  await cadrer();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  return image();
};
const avant = await repos();

const perdu = await page.evaluate(async () => {
  const gl = document.querySelector("[data-planche-vue] canvas").getContext("webgl2"), x = gl.getExtension("WEBGL_lose_context");
  x.loseContext();
  const r = gl.isContextLost();
  await new Promise((ok) => setTimeout(ok, 300));
  x.restoreContext();
  await new Promise((ok) => setTimeout(ok, 800));
  return r;
});
const apres = await repos();
if (!apres.equals(avant)) [avant, apres].forEach((i, k) => writeFileSync(`${OUT}/${SUITE}-3-${k ? "apres" : "avant"}-perte.png`, i));
check(`${SUITE} : la carte graphique perd son contexte, la même image revient`, perdu && apres.equals(avant));
await approcher();
const encore = await pointer(5, 7, 7);
check(`${SUITE} : le clic choisit toujours la bonne boîte`, encore === "", encore);
check(`${SUITE} : aucune erreur JavaScript`, erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
