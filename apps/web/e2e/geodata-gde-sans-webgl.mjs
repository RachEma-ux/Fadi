// GDE-L04b. Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/geodata-gde-sans-webgl.mjs
// Chromium avec WebGL refusé : le fond 2D du diagramme passe au repli SVG lu par GET /diagrammes/fond ; MapLibre n'est
// jamais chargé, aucune tuile n'est demandée. Hôte G17 et témoins synthétiques (zone de l'exemple du dépôt), sans base
// ni source réelle : la route elle-même est vérifiée par la suite DB-3 geodata-diagrammes.test.ts (scénario GDE-L04b).
import { chromium } from "playwright";
import { createServer } from "vite";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const exemple = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-parcel.json", import.meta.url), "utf8"));
const points = exemple.vertexOrder.map(id => {
  const { lon, lat } = exemple.bornesWgs84FromSource.find(b => b.id === id).wgs84;
  return [lon, lat];
});
const anneau = [...points, points[0]];
const zone = { id: "zone-test", revision: 3, nature: "zone", nom: exemple.commune, provenance: "import",
  provenanceDetail: exemple.sourceBlock, geometrie: { type: "Polygon", coordinates: [anneau] } };
// alpha : objets dessinés ; beta : raster (aucun pixel) ; gamma : trop d'objets dans la fenêtre.
const couches = [
  { coucheId: "alpha", versionId: "alpha-v1", opacite: 0.8, visible: true, filtre: { propriete: "code", operateur: "contient", valeur: "A" }, style: { mode: "simple", couleur: "#cc7711" } },
  { coucheId: "beta", versionId: "beta-v1", opacite: 1, visible: true, filtre: null, style: { mode: "raster" } },
  { coucheId: "gamma", versionId: "gamma-v1", opacite: 1, visible: true, filtre: null, style: { mode: "simple", couleur: "#666699" } },
];
const titres = { alpha: "Parcelles témoin", beta: "Altitude témoin", gamma: "Bâtiments témoin" };
const raster = { unite: "m", grandeur: "Altitude", palette: "relief", min: 0, max: 100, classes: null, largeur: 4, hauteur: 4,
  emprise: [-8, 33, -7, 34] };
const serveur = await createServer({ appType: "custom", root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
  esbuild: { jsx: "automatic" }, server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/geodata-g17-hote.tsx"] } });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ["--disable-gpu", "--disable-software-rasterizer", "--disable-webgl", "--disable-3d-apis"] });
try {
  for (const [lang, width] of [["fr", 1280], ["en", 390]]) {
    const page = await navigateur.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    const fr = lang === "fr";
    const erreurs = [], tuiles = [], moteur = [], fonds = [];
    let refusBeta = false, absente = false;
    page.on("pageerror", e => erreurs.push(e.message));
    page.on("request", r => { if (/maplibre/i.test(r.url())) moteur.push(r.url()); });
    await page.route(origine + "sans-webgl", r => r.fulfill({ contentType: "text/html", body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-g17-hote.tsx"></script></body></html>` }));
    await page.route("**/geodata/api/**", r => {
      const url = new URL(r.request().url());
      const chemin = url.pathname.slice("/geodata/api/".length);
      if (chemin === "zones") return r.fulfill({ json: { zones: [zone] } });
      if (chemin === "cartes/temoin") return r.fulfill({ json: { composition: { couches } } });
      if (chemin.startsWith("tuiles/")) { tuiles.push(chemin); return r.fulfill({ status: 204 }); }
      if (chemin === "diagrammes/fond") {
        fonds.push(Object.fromEntries(url.searchParams));
        if (absente) return r.fulfill({ status: 404, json: { error: "not_found", message: "Introuvable." } });
        return r.fulfill({ json: { zone: { id: zone.id, revision: zone.revision }, vue: [-8, 33, -7, 34], calques: [
          { coucheId: "alpha", versionId: "alpha-v1", etat: "dessine", objets: [
            { code: "A1", geometrie: { type: "Polygon", coordinates: [anneau] } },
            { code: "A2", geometrie: { type: "Point", coordinates: points[0] } }] },
          refusBeta ? { coucheId: "beta", versionId: "beta-v1", etat: "refuse" } : { coucheId: "beta", versionId: "beta-v1", etat: "raster" },
          { coucheId: "gamma", versionId: "gamma-v1", etat: "volume" }] } });
      }
      if (chemin === "couches/alpha/codes") return r.fulfill({ json: { codes: ["A1", "A2"] } });
      const k = couches.find(c => chemin === "couches/" + c.coucheId);
      if (!k) return r.fulfill({ status: 404, json: {} });
      return r.fulfill({ json: { id: k.coucheId, titre: titres[k.coucheId], raster: k.coucheId === "beta" ? raster : null, indicateurs: [],
        version: { id: k.versionId, libelle: exemple.sourceVersion, etat: "publiee", source: { titre: "Source test" }, attribution: "Test", licence: "Test",
          droits: { consultation: "autorise", tuiles: "autorise" } } } });
    });
    await page.goto(origine + "sans-webgl");
    assert.equal(await page.evaluate(() => { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") ?? c.getContext("webgl")); }), false,
      "Le témoin doit refuser WebGL");
    await page.locator("[data-gd-diagramme]").click();
    const d = page.getByRole("dialog");
    const plan = d.locator(".gd-diagramme-plan");
    const fond = plan.locator('svg[data-gd-fond="svg"]');
    await fond.locator('g[data-gd-calque="alpha"] path').first().waitFor();
    // Une seule lecture, des couples couche:version visibles dans l'ordre de la composition.
    assert.equal(fonds.length, 1);
    // Le filtre du calque part au serveur, qui l'applique avant sa borne d'objets.
    assert.deepEqual(fonds[0], { zone: zone.id, revision: "3", couches: "alpha:alpha-v1,beta:beta-v1,gamma:gamma-v1",
      filtres: JSON.stringify([{ coucheId: "alpha", propriete: "code", operateur: "contient", valeur: "A" }]) });
    // Calque dessiné : couleur du style simple, opacité de la composition ; aucun tracé pour le raster ni le volume.
    const alpha = fond.locator('g[data-gd-calque="alpha"]');
    assert.equal(await alpha.getAttribute("opacity"), "0.8");
    assert.equal(await alpha.locator("path").getAttribute("fill"), "#cc7711");
    assert.equal(await alpha.locator("circle").count(), 1);
    assert.equal(await fond.locator('g[data-gd-calque="beta"], g[data-gd-calque="gamma"]').count(), 0);
    // Même carré que le plan de zone : le premier sommet du calque (contour de la zone) tombe sur celui du tracé de la zone.
    const premier = d => d.match(/M\s*(-?[\d.]+)[ ,](-?[\d.]+)/).slice(1).map(Number);
    const [xc, yc] = premier(await alpha.locator("path").getAttribute("d"));
    const [xz, yz] = premier(await plan.locator('[data-gd-trace="contour"] path').first().getAttribute("d"));
    assert(Math.hypot(xc - xz, yc - yz) < 0.01, `Premier sommet : ${xc} ${yc} ≠ ${xz} ${yz}`);
    // Titre et description accessibles, avis visible hors du masque : rien n'est omis en silence.
    const attendu = fr
      ? ["Rendu simplifié sans WebGL", "Calques dessinés : Parcelles témoin", "Non évalué (raster, aucun pixel) : Altitude témoin", "Non évalué (trop d'objets) : Bâtiments témoin"]
      : ["Simplified rendering without WebGL", "Layers drawn: Parcelles témoin", "Not assessed (raster, no pixels): Altitude témoin", "Not assessed (too many features): Bâtiments témoin"];
    assert.equal(await fond.locator("title").textContent(), fr ? `Plan de la zone ${zone.nom}` : `Zone plan ${zone.nom}`);
    assert.equal(await fond.locator("desc").textContent(), attendu.join(" · "));
    const avis = d.locator("[data-gd-fond-avis]");
    assert.equal(await avis.getAttribute("role"), "status");
    assert.equal(await avis.textContent(), attendu.join(" · "));
    assert(await avis.isVisible());
    assert.equal(await d.getByText(fr ? "Rendu cartographique indisponible." : "Map rendering unavailable.", { exact: true }).count(), 0);
    assert.equal(await plan.locator("canvas").count(), 0);
    assert.equal(await d.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    if (process.env.OUT) {
      mkdirSync(process.env.OUT, { recursive: true });
      await page.screenshot({ path: `${process.env.OUT}/gde-sans-webgl-${lang}${width}.png` });
    }
    // Masquer un calque relit le fond sans lui. Un calque refusé par le serveur est déclaré non évalué à sa place et
    // ne fait pas tomber les autres : le calque dessiné reste, sans alerte.
    refusBeta = true;
    await d.locator('[data-gd-reglage="carte"]').filter({ hasText: titres.gamma }).getByRole("button", { name: fr ? "Afficher la couche" : "Show layer", exact: true }).click();
    const apresRefus = fr
      ? ["Rendu simplifié sans WebGL", "Calques dessinés : Parcelles témoin", "Non évalué (lecture refusée) : Altitude témoin"]
      : ["Simplified rendering without WebGL", "Layers drawn: Parcelles témoin", "Not assessed (read access denied): Altitude témoin"];
    // L'avis passe un instant par « Rendu simplifié » seul pendant la relecture : attendre l'avis final, pas sa disparition.
    await d.locator("[data-gd-fond-avis]").filter({ hasText: apresRefus.at(-1) }).waitFor();
    assert.equal(fonds.at(-1).couches, "alpha:alpha-v1,beta:beta-v1");
    assert.equal(await d.locator("[data-gd-fond-avis]").textContent(), apresRefus.join(" · "));
    assert.equal(await fond.locator('g[data-gd-calque="alpha"] path').count(), 1);
    assert.equal(await d.getByRole("alert").count(), 0);
    // Une zone introuvable (autre révision, autre espace) fait tomber la lecture entière : référence absente, sans dessin.
    absente = true;
    await d.locator('[data-gd-reglage="carte"]').filter({ hasText: titres.beta }).getByRole("button", { name: fr ? "Afficher la couche" : "Show layer", exact: true }).click();
    await d.getByRole("alert").filter({ hasText: fr ? "Référence absente" : "Missing reference" }).waitFor();
    assert.equal(await d.locator('svg[data-gd-fond="svg"]').count(), 0);
    // Jamais de moteur cartographique ni de tuile sans WebGL.
    assert.deepEqual(moteur, []);
    assert.deepEqual(tuiles, []);
    assert.deepEqual(erreurs, []);
    console.log("GDE-L04b sans WebGL", lang, width, "OK");
    await page.close();
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
