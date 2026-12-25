/**
 * STU-064 et X-172 : repères visibles en axonométrie, liste des valeurs au-delà de cent, vingt ouvertures sans fuite.
 * WebGL2 actif (rasteriseur logiciel). Données synthétiques réservées à cette recette.
 * Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-reperes-3d.mjs
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { deplierSection } from "./lib-gde-sections.mjs";

const anneau = r => [[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]];
const zone = {
  id: "zone-synthetique", nature: "zone", revision: 1, nom: "Zone synthétique", provenance: "Témoin synthétique",
  texte: "", geometrieReparee: false, aireM2: null, avertissement: "", creeLe: "2026-12-20T00:00:00Z",
  geometrie: { type: "Polygon", coordinates: [anneau(0.01)] },
};
const titres = { "triangle-synthetique": "Calque du bas", "milieu-synthetique": "Calque du milieu", "haut-synthetique": "Calque du haut" };
const teintes = { "triangle-synthetique": "#1a6b70", "milieu-synthetique": "#c8a45a", "haut-synthetique": "#ffffff" };
const couches = Object.keys(titres).map(id => ({
  id, titre: titres[id], description: "", typeGeometrie: "polygone", niveau: null,
  proprietesExposees: [], styleDefaut: { mode: "simple", couleur: teintes[id] },
  nombreObjets: 1, emprise: null, indicateurs: [], raster: null,
  version: {
    id: "v1", libelle: "1", etat: "publiee", droits: { consultation: "autorise", tuiles: "autorise" },
    empreinte: createHash("sha256").update(id).digest("hex"), attribution: "Témoin synthétique", licence: "Témoin",
    crsSource: "OGC:CRS84", synthetique: true, privee: true, urlSource: null, recupereLe: null,
    periode: null, precision: null, transformations: [], publieeLe: null,
    source: { id, titre: "Témoin synthétique", producteur: "", theme: "", couverture: "", description: "" },
  },
}));
const valeur = (coucheId, n, position) => ({ coucheId, versionId: "v1", preuve: { statut: "mesure", source: "Relevé synthétique",
  methode: "Mesure synthétique", versionMethode: "v1", titre: "Hauteur " + String(n).padStart(3, "0"), indicateurId: "hauteur",
  code: "P" + String(n).padStart(3, "0"), unite: "m", valeur: n, position } });
// 150 valeurs sur le calque du bas : la première page s'arrête à cent, comme sur le serveur.
const toutes = Array.from({ length: 150 }, (_, i) => valeur("triangle-synthetique", i + 1, [0.003 + i * 1e-6, -0.006]));
const duHaut = valeur("haut-synthetique", 900, [-0.002, 0.002]);

const serveur = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/gde-axonometrie-hote.tsx"] },
});
const CAPTURES = process.env.E2E_CAPTURES;
let navigateur;
try {
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const fr = langue === "fr", t = (a, b) => fr ? a : b;
    const page = await navigateur.newPage({ viewport: { width: largeur, height: 900 }, hasTouch: !fr, ...(CAPTURES ? { deviceScaleFactor: 2 } : {}) });
    page.setDefaultTimeout(20_000);
    const incidents = [], avertissements = [], recherches = [], demandes = [];
    page.on("pageerror", e => incidents.push(e.message));
    page.on("console", m => { if (/WebGL|context/i.test(m.text())) avertissements.push(m.text()); });
    page.on("request", r => { if (r.url().includes("/geodata/api/")) demandes.push(r.url()); });
    await page.addInitScript(() => {
      const w = WebGL2RenderingContext.prototype;
      const temoin = window.temoinReperes = { contextes: 0, objets: 0 };
      const vus = new WeakSet();
      const ouvrir = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        const gl = ouvrir.call(this, type, ...options);
        if (gl && type === "webgl2" && this.classList.contains("gd-diagramme-canevas") && !vus.has(gl)) { vus.add(gl); temoin.contextes++; }
        return gl;
      };
      const estScene = gl => gl.canvas.classList?.contains("gd-diagramme-canevas");
      for (const [creer, liberer] of [["createBuffer", "deleteBuffer"], ["createProgram", "deleteProgram"], ["createVertexArray", "deleteVertexArray"]]) {
        const c = w[creer], l = w[liberer];
        w[creer] = function () { if (estScene(this)) temoin.objets++; return c.call(this); };
        w[liberer] = function (o) { if (o && estScene(this)) temoin.objets--; return l.call(this, o); };
      }
    });
    await page.route(origine + "gde-reperes*", r => r.fulfill({ contentType: "text/html",
      body: `<!doctype html><html lang="${langue}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/gde-axonometrie-hote.tsx"></script></body></html>` }));
    await page.route("**/geodata/api/**", r => {
      const p = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
      if (p === "zones") return r.fulfill({ json: { zones: [zone] } });
      const couche = couches.find(c => p === "couches/" + c.id);
      if (couche) return r.fulfill({ json: couche });
      if (p.startsWith("tuiles/")) return r.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) });
      if (p === "diagrammes/reperes") {
        const { recherche = "", references = [] } = r.request().postDataJSON();
        recherches.push(recherche);
        const trouvees = toutes.filter(o => (o.preuve.titre + " " + o.preuve.code).toLowerCase().includes(recherche.toLowerCase()));
        const page1 = trouvees.slice(0, 100);
        const rappel = toutes.filter(o => references.some(ref => ref.code === o.preuve.code) && !page1.includes(o));
        return r.fulfill({ json: { ancre: [0.0015, 0.0005], options: [...page1, duHaut, ...rappel], suite: trouvees.length > 100 ? ["triangle-synthetique"] : [] } });
      }
      return r.fulfill({ status: 404, json: {} });
    });
    await page.goto(origine + "gde-reperes?rayon=1000");
    await page.locator("[data-gd-diagramme]").click();
    const d = page.getByRole("dialog");
    const btn = (a, b) => d.getByRole("button", { name: t(a, b), exact: true });
    await btn("Annotations", "Annotations").click();
    const ajouter = btn("Ajouter", "Add"), choix = d.locator(".gd-annotation select").first();
    const voile = l => l.getAttribute("data-gd-voile");
    const choisir = async code => {
      const cible = choix.locator("option").filter({ hasText: code });
      await cible.waitFor({ state: "attached" });
      await choix.selectOption(await cible.getAttribute("value"));
    };

    // X-172 : la coupe est dite, la recherche atteint la suite, et la valeur choisie reste associée ensuite.
    await ajouter.click();
    await d.locator("[data-gd-suite]").waitFor();
    assert.equal(await choix.locator("option").filter({ hasText: "P150" }).count(), 0);
    const recherche = d.locator("[data-gd-recherche-preuve]");
    await recherche.fill("p150");
    await choisir("P150");
    await d.locator("[data-gd-suite]").waitFor({ state: "detached" });
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/recherche-${langue}-${largeur}.png` });
    await recherche.fill("");
    await d.locator("[data-gd-suite]").waitFor();
    assert.match(await d.locator(".gd-justification").innerText(), /P150/);
    assert.ok(recherches.includes("p150"));
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/coupe-${langue}-${largeur}.png` });
    await ajouter.click();
    await choisir("P900");
    assert.equal(await d.locator("[data-gd-repere]").count(), 2);

    // STU-064 : les deux repères sont visibles en 3D, chacun sur son calque.
    const boutonPlan = btn("Plan", "Plan"), axonometrie = btn("Axonométrie", "Axonometric");
    await btn("Aperçu", "Preview").click();
    await axonometrie.click();
    const canvas = d.locator("canvas.gd-diagramme-canevas");
    await canvas.waitFor();
    const reperes = d.locator("[data-gd-repere-3d]:not([hidden])");
    await page.waitForFunction(() => document.querySelectorAll("[data-gd-repere-3d]:not([hidden])").length === 2);
    const bas = d.getByRole("button", { name: "Hauteur 150", exact: true, includeHidden: true }).and(d.locator("[data-gd-repere-3d]"));
    const haut = d.getByRole("button", { name: "Hauteur 900", exact: true, includeHidden: true }).and(d.locator("[data-gd-repere-3d]"));
    // Position dans l'image : la page peut défiler entre deux relevés.
    const place = async l => {
      const b = await l.boundingBox(), c = await canvas.boundingBox();
      return [b.x + b.width / 2 - c.x, b.y + b.height / 2 - c.y];
    };
    const cadre = await canvas.boundingBox();
    for (const l of [bas, haut]) {
      const [x, y] = await place(l);
      assert(x > 0 && x < cadre.width && y > 0 && y < cadre.height, "repère dans l'image");
      assert((await l.boundingBox()).height >= 44, "cible tactile de 44 px");
    }
    const etiquette = d.locator("[data-gd-etiquette-3d]");
    await bas.click();
    await etiquette.filter({ hasText: "Hauteur 150" }).waitFor();
    assert.match(await etiquette.innerText(), fr ? /Mesuré/ : /Measured/);

    // Éclaté : le repère du haut s'écarte avec son calque, celui du bas (rang 0) garde l'écart nul par rapport au sien.
    const avantEclat = [await place(bas), await place(haut)];
    const demandesAvant = demandes.length;
    await deplierSection(d, "presentation");
    const champ = d.getByLabel(t("Espacement de présentation (m)", "Presentation spacing (m)"), { exact: true });
    await champ.fill("500");
    await champ.press("Enter");
    const eclater = btn("Éclater", "Explode");
    if (await eclater.count() && await eclater.isEnabled()) await eclater.click();
    await page.waitForTimeout(900);
    const apresEclat = [await place(bas), await place(haut)];
    assert(avantEclat[1][1] - apresEclat[1][1] > 40, "le repère du haut monte avec son calque");
    assert(Math.abs(avantEclat[0][1] - apresEclat[0][1]) < 1, "le repère du bas ne quitte pas le sien");
    if (CAPTURES) await d.locator("[data-gd-axonometrie]").screenshot({ path: `${CAPTURES}/reperes-eclates-${langue}-${largeur}.png` });
    // Atténué seulement quand un autre calque passe devant : le repère du bas, jamais celui du haut.
    assert.equal(await voile(bas), "non", "calque du bas dégagé à cet endroit");
    assert.equal(await voile(haut), "non");

    // X-429 : l'image prend le fond de l'interface, jamais le noir par défaut de WebGL. Lu dans un coin, loin des calques.
    const toile = d.locator("canvas.gd-diagramme-canevas");
    const png = (await toile.screenshot({ style: ".gd-diagramme-canevas ~ * { visibility: hidden !important; }" })).toString("base64");
    const [peint, voulu, traits] = await toile.evaluate(async (c, source) => {
      const image = await createImageBitmap(await (await fetch("data:image/png;base64," + source)).blob());
      const t = new OffscreenCanvas(image.width, image.height).getContext("2d");
      t.drawImage(image, 0, 0);
      const lire = couleur => couleur.match(/\d+/g).slice(0, 3).map(Number);
      const { backgroundColor, color } = getComputedStyle(c), encre = lire(color);
      const tous = t.getImageData(0, 0, image.width, image.height).data;
      let traits = 0;
      for (let i = 0; i < tous.length; i += 4) if (encre.every((v, k) => Math.abs(v - tous[i + k]) <= 40)) traits++;
      return [[...t.getImageData(24, 24, 1, 1).data.slice(0, 3)], lire(backgroundColor), traits];
    }, png);
    assert.ok(voulu.some(v => v > 0) && peint.every((v, i) => Math.abs(v - voulu[i]) <= 1), `fond peint ${peint}, attendu ${voulu}`);
    // Le calque du haut est blanc : sans contour, il se confondrait avec le fond.
    // Un trait d'un pixel d'écran : le compte suit la densité de l'image (62 à 1, plus de 100 à 2).
    const densite = await page.evaluate(() => devicePixelRatio);
    assert.ok(traits > 40 * densite, `contour du calque blanc : ${traits} pixels à ${densite}`);

    await btn("Rassembler", "Restack").click();
    await page.waitForTimeout(900);
    assert.equal(await voile(bas), "oui", "vu à travers les calques du dessus");
    assert.equal(await voile(haut), "non");
    await eclater.click();
    await page.waitForTimeout(900);

    // Usage normal : tourner et zoomer déplacent les repères sans aucune lecture au serveur.
    for (let i = 0; i < 24; i++) await btn("Pivoter à gauche", "Turn left").click();
    for (let i = 0; i < 4; i++) await btn("Zoom avant", "Zoom in").click();
    for (let i = 0; i < 4; i++) await btn("Zoom arrière", "Zoom out").click();
    await page.waitForTimeout(200);
    const retour = [await place(bas), await place(haut)];
    for (const i of [0, 1]) assert(Math.hypot(retour[i][0] - apresEclat[i][0], retour[i][1] - apresEclat[i][1]) < 2, "un tour complet ramène le repère");
    assert.equal(demandes.length, demandesAvant, "aucune lecture pour tourner, zoomer ou écarter");
    await btn("Cadrer", "Fit").click();
    if (CAPTURES) { await page.waitForTimeout(300); await page.screenshot({ path: `${CAPTURES}/reperes-3d-${langue}-${largeur}.png` }); }

    // Vingt ouvertures : aucun objet WebGL gardé, aucun contexte perdu par le navigateur, repères toujours là.
    await boutonPlan.click();
    await canvas.waitFor({ state: "detached" });
    await page.waitForTimeout(50);
    const socle = await page.evaluate(() => window.temoinReperes.objets);
    for (let i = 0; i < 20; i++) {
      await axonometrie.click();
      await canvas.waitFor();
      await page.waitForFunction(() => document.querySelectorAll("[data-gd-repere-3d]:not([hidden])").length === 2);
      await boutonPlan.click();
      await canvas.waitFor({ state: "detached" });
    }
    await page.waitForTimeout(50);
    const { objets, contextes } = await page.evaluate(() => window.temoinReperes);
    assert.equal(objets, socle, "objets WebGL gardés après vingt ouvertures");
    assert(contextes >= 21);
    assert.deepEqual(avertissements.filter(m => /Too many|Oldest/i.test(m)), []);

    // Le repère disparaît avec son calque.
    await axonometrie.click();
    await canvas.waitFor();
    assert.equal(await reperes.count(), 2);
    await btn("Calques", "Layers").click();
    await d.locator(`button[id$="haut-synthetique"][aria-pressed]`).first().click();
    await page.waitForFunction(() => document.querySelectorAll("[data-gd-repere-3d]:not([hidden])").length === 1);
    assert.equal(await haut.count(), 0);
    assert(await d.evaluate(e => e.scrollWidth <= e.clientWidth));

    assert.deepEqual(incidents, []);
    console.log(`REPERES-3D ${langue} ${largeur} px : 2 repères, éclaté, 20 ouvertures, ${objets} objet WebGL de plus — conforme`);
    await page.close();
  }
} finally {
  await navigateur?.close();
  await serveur.close();
}
