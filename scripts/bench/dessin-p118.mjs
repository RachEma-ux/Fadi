/**
 * Critère 10 du moteur 3D · Dessin de P.118 avant et après, sur l'exemple public du dépôt, instance locale jetable.
 * La même scène, les mêmes vues et les mêmes gestes, pour autant de versions du site que voulu :
 *
 *  - Atelier : vue 3D du bâtiment que l'on tourne (`window.fadiMesures3D`) ;
 *  - Planche : P.118 redessiné par les commandes du produit, vue d'ensemble puis un étage de près.
 *
 *   API_LOG=<journal> CHROMIUM_PATH=<chromium> VERSIONS="avant=http://localhost:3002,apres=http://localhost:3001" \
 *     TOURS=3 OUT=<fichier.json> node --import=tsx scripts/bench/dessin-p118.mjs
 *
 * Les versions alternent à chaque tour, et l'ordre s'inverse, pour qu'une machine qui chauffe n'en favorise aucune.
 * Appels de dessin et triangles sont des comptes exacts ; les durées dépendent de la machine. Aucun seuil ici.
 */
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "../../apps/web/e2e/lib-inscription.mjs";
import { dessinerP118 } from "../../apps/web/e2e/lib-p118-planche.mjs";
import { attendreSynchroAuRepos } from "../../apps/web/e2e/lib-synchro-planche.mjs";

const VERSIONS = (process.env.VERSIONS ?? "actuelle=http://localhost:3001").split(",").map((v) => v.split("="));
if (VERSIONS.some(([, u]) => !["localhost", "127.0.0.1"].includes(new URL(u).hostname))) throw new Error("Instances locales jetables exigées.");
const TOURS = Number(process.env.TOURS ?? 3), GESTES = Number(process.env.GESTES ?? 10);
const centile = (v, p) => { const t = [...v].sort((a, b) => a - b); return t.length ? Math.round(t[Math.ceil(p * t.length) - 1] * 10) / 10 : null; };
const { modele: dessin } = dessinerP118();
// « provenanceMetre » ne sert qu'au métré et ses valeurs changent d'une version à l'autre : sans elle, toutes lisent le même dessin.
const modele = { ...dessin, definitions: Object.fromEntries(Object.entries(dessin.definitions).map(([id, { provenanceMetre: _, ...d }]) => [id, d])) };
const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2027-01-01T00:00:00.000Z", modele });

/** Relevé des appels à la carte graphique, rangés par image, et du temps passé par le navigateur dans chaque image. */
function sonde() {
  window.__images = [];
  let courante = null;
  const p = WebGL2RenderingContext.prototype;
  for (const nom of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const origine = p[nom];
    p[nom] = function (...a) {
      if (courante) {
        const n = nom.startsWith("drawElements") ? a[1] : a[2], copies = nom === "drawElementsInstanced" ? a[4] : nom === "drawArraysInstanced" ? a[3] : 1;
        courante.appels += 1;
        if (a[0] === 4) courante.triangles += (n / 3) * copies;
      }
      return origine.apply(this, a);
    };
  }
  const demander = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => demander((t) => {
    if (courante?.t !== t) { courante = { t, appels: 0, triangles: 0, ms: 0 }; window.__images.push(courante); }
    const image = courante, d = performance.now();
    try { f(t); } finally { image.ms += performance.now() - d; }
  });
}

/** Glisse la souris autour de la vue et rend les images dessinées pendant les gestes. */
async function tourner(page, cadre, bouton) {
  const x = cadre.x + cadre.width / 2, y = cadre.y + cadre.height / 2;
  await page.evaluate(() => { window.__images.length = 0; });
  for (let g = 0; g < GESTES; g++) {
    await page.mouse.move(x, y);
    await page.mouse.down({ button: bouton });
    for (let i = 1; i <= 30; i++) { await page.mouse.move(x + 4 * i * (g % 2 ? -1 : 1), y + i); await page.waitForTimeout(8); }
    await page.mouse.up({ button: bouton });
  }
  const images = (await page.evaluate(() => window.__images)).filter((i) => i.appels > 0);
  if (images.length < GESTES) throw new Error("La vue n'a pas été redessinée pendant les gestes : mesure sans valeur.");
  return { images: images.length, appels: centile(images.map((i) => i.appels), 0.5), appelsMax: Math.max(...images.map((i) => i.appels)),
    triangles: centile(images.map((i) => i.triangles), 0.5), trianglesMax: Math.max(...images.map((i) => i.triangles)),
    processeurMsP50: centile(images.map((i) => i.ms), 0.5), processeurMsP95: centile(images.map((i) => i.ms), 0.95) };
}

async function mesurer(base) {
  const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
  try {
    const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 } }), page = await contexte.newPage(), erreurs = [];
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => erreurs.push(e.message));
    await contexte.addInitScript(sonde);
    await inscrireDansLaPage(page, `dessin-${Date.now()}@example.com`, "dessin-p118-123", base);
    await page.waitForURL(/\/(accueil|projets)$/);
    const r = await contexte.request.post(`${base}/examples/p118-exemple-complet/import`, { data: {}, timeout: 120000 });
    if (!r.ok()) throw new Error(`Import de l'exemple : ${r.status()}`);

    await page.goto(`${base}/projets/${(await r.json()).id}?module=atelier`);
    await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor();
    await page.locator('.barre-mode button:has-text("3D")').click();
    await page.waitForFunction(() => window.fadiMesures3D?.triangles > 0);
    await page.waitForTimeout(1500);
    const scene = await page.evaluate(() => ({ appels: window.fadiMesures3D.appels, triangles: window.fadiMesures3D.triangles }));
    const atelier = { scene, ...(await tourner(page, await page.locator(".vue3d-canevas").boundingBox(), "left")) };

    await page.goto(`${base}/sandbox`);
    await page.waitForSelector("[data-planche-vue] canvas");
    await page.waitForFunction(() => !!window.fadiPlanche);
    await attendreSynchroAuRepos(page, { envoiAccepte: true });
    await page.evaluate((value) => new Promise((ok, ko) => {
      const q = indexedDB.open("fadi-local");
      q.onerror = () => ko(q.error);
      q.onsuccess = () => {
        const tx = q.result.transaction("keyValue", "readwrite");
        tx.objectStore("keyValue").put({ key: "sandbox-planche-brouillon", value, updatedAt: new Date().toISOString() });
        tx.oncomplete = () => { q.result.close(); ok(null); };
        tx.onerror = () => ko(tx.error);
      };
    }), brouillon);
    await page.reload();
    const attendu = Object.keys(modele.racine.occurrences).length;
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche?.modele().racine.occurrences ?? {}).length === n, attendu);
    await page.locator("[data-planche-cadrer]").first().click();
    await page.waitForTimeout(2500);
    const toile = page.locator("[data-planche-vue] canvas").first();
    const ensemble = await tourner(page, await toile.boundingBox(), "middle");
    const c = await toile.boundingBox();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(60); }
    await page.waitForTimeout(500);
    const pres = await tourner(page, await toile.boundingBox(), "middle");
    if (erreurs.length) throw new Error(`Erreurs de page : ${erreurs.join(" ; ")}`);
    return { atelier, plancheEnsemble: ensemble, planchePres: pres };
  } finally { await navigateur.close(); }
}

const releves = Object.fromEntries(VERSIONS.map(([nom]) => [nom, []]));
for (let t = 0; t < TOURS; t++) for (const [nom, base] of t % 2 ? [...VERSIONS].reverse() : VERSIONS) {
  const m = await mesurer(base);
  releves[nom].push(m);
  console.log(`tour ${t + 1}, ${nom} : ${JSON.stringify(m)}`);
}
if (process.env.OUT) writeFileSync(process.env.OUT, `${JSON.stringify({ releveLe: new Date().toISOString(), machine: { processeur: cpus()[0]?.model, coeurs: cpus().length, carteGraphique: "aucune, rendu logiciel" }, tours: TOURS, gestes: GESTES, releves }, null, 1)}\n`);
