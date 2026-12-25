// E17 · Occupation du sol d'une zone dans le catalogue thématique : producteur réel sur une édition FICTIVE (base jetable),
// parts par classe en barres, part couverte, secret des identifiants. FR 1 280 et EN 390 px.
// L'édition fictive est retirée en fin de recette (les autres recettes de la base ne la lisent pas).
// FADI_RECETTE_JETABLE=oui node --import tsx apps/web/e2e/geodata-occupation-zone.mjs
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { publierOccupationFictive, retirerOccupationFictive } from "./lib-occupation-fictive.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
await publierOccupationFictive();
const serveur = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/geodata-gde-catalogue-hote.tsx"] },
});
serveur.httpServer.keepAliveTimeout = 0;
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"], executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage();
  const compte = { email: `e17-${randomUUID()}@example.com`, password: "gd-e17-" + randomUUID() };
  assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201);
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  const post = async (path, data, attendu = 200) => {
    const { statut, corps } = await page.evaluate(async ({ path, data }) => {
      const r = await fetch("/geodata/api/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      return { statut: r.status, corps: await r.json() };
    }, { path, data });
    assert.equal(statut, attendu, path + " " + JSON.stringify(corps).slice(0, 300));
    return corps;
  };
  // Zone fictive de 12 m de côté autour de l'origine, dans l'emprise : les 36 centres de la grille fictive y tombent.
  const xy = (x, y) => [x * 180 / (Math.PI * 6378137), y * 180 / (Math.PI * 6335439.32729282)];
  const boite = (a, b, c, d) => [xy(a, b), xy(c, b), xy(c, d), xy(a, d), xy(a, b)];
  const contenu = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { code: "test" },
    geometry: { type: "Polygon", coordinates: [boite(-6, -6, 6, 6)] } }] });
  const fichier = await post("imports", { requestId: randomUUID(), nomFichier: "e17-synthetique.geojson", contenu }, 201);
  const imp = await post("imports/" + fichier.id + "/confirmer", { titre: "E17 synthétique" }, 201);
  const composition = { ...COMPOSITION_INITIALE, couches: [{ coucheId: imp.coucheId, versionId: imp.versionId, visible: true, opacite: 1, filtre: null, style: { mode: "categories" } }] };
  const carte = await post("cartes", { nom: "E17", composition }, 201);
  const z = await post("decoupages/zones", { nom: "E17", forme: { type: "Polygon", coordinates: [boite(-6, -6, 6, 6)] } }, 201);

  // Réponse réelle du producteur : 14 cellules A, 21 cellules B, 1 sans donnée.
  const ici = await post("catalogue-thematique", { definition: null, selection: { zoneId: z.zoneId, revision: z.revision, carte: composition } });
  const occupation = ici.familles.find(f => f.famille === "occupation du sol");
  assert.equal(occupation.disponible, true, JSON.stringify(occupation).slice(0, 400));
  const r = occupation.analyse.rubriques;
  const part = lieu => r.find(x => x.id === "part-classe" && x.lieu === lieu)?.valeur;
  assert.equal(part("Classe fictive A"), 40);
  assert.equal(part("Classe fictive B"), 60);
  assert.equal(Math.round(r.find(x => x.id === "part-couverte").valeur * 100) / 100, 97.22);
  assert.equal(r.find(x => x.id === "cellules-comptees").valeur, 35);
  assert.ok(Math.abs(r.find(x => x.id === "pas-de-la-grille").valeur - 0.072) < 1e-9, "pas de 0,00002° en secondes d'arc");
  assert.ok(Math.abs(r.find(x => x.id === "pas-de-la-grille-metres").valeur - 2.23) < 0.01, "plus grand côté d'une cellule à l'équateur");
  assert.equal(occupation.analyse.mention, "non réglementaire");
  assert.deepEqual(occupation.analyse.portee, { genre: "zone", id: z.zoneId, revision: z.revision });
  // Petite zone : 4 cellules, sous le seuil de 25 ; aucune part, le nombre de cellules est dit.
  const petite = await post("decoupages/zones", { nom: "E17 petite", forme: { type: "Polygon", coordinates: [boite(-2, -2, 2, 2)] } }, 201);
  const peu = (await post("catalogue-thematique", { definition: null, selection: { zoneId: petite.zoneId, revision: petite.revision, carte: composition } }))
    .familles.find(f => f.famille === "occupation du sol").analyse.rubriques;
  assert.deepEqual(peu.filter(x => x.id === "part-classe").map(x => [x.etat, x.motif]), [["non évalué", "Trop peu de cellules pour une part : 4 cellules comptées, il en faut au moins 25."]]);
  assert.equal(peu.find(x => x.id === "cellules-comptees").valeur, 4);

  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  await page.route(base + "/**", async route => {
    const chemin = route.request().url().slice(base.length);
    if (chemin.startsWith("/geodata/api/")) return route.continue();
    if (chemin.startsWith("/e17-occupation?")) return route.fulfill({ contentType: "text/html",
      body: '<!doctype html><html><head><meta charset="UTF-8"></head><body style="margin:0"><script type="module" src="/e2e/geodata-gde-catalogue-hote.tsx"></script></body></html>' });
    await route.fulfill({ response: await page.request.get(origine + chemin.slice(1)) });
  });
  const panneau = page.locator(".gd-thematique");
  for (const [lang, width, textes] of [
    ["fr", 1280, ["Classe fictive A", "Classe fictive B", "40 %", "60 %", "couvre 97,22 % de la zone", "sur 35 cellules de 0,07″, environ 2,2 m", "Occupation du sol fictive (recette)"]],
    ["en", 390, ["Classe fictive A", "Classe fictive B", "40 %", "60 %", "covers 97.22 % of the zone", "over 35 cells of 0.07″, about 2.2 m", "Occupation du sol fictive (recette)"]],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(lang => localStorage.setItem("fadi.langue", lang), lang);
    await page.goto(base + "/e17-occupation?" + new URLSearchParams({ zoneId: z.zoneId, carteId: carte.id }));
    await page.locator("[data-gd-diagramme]").click();
    const dialogue = page.getByRole("dialog");
    await dialogue.locator("svg[role=img]").waitFor();
    await dialogue.getByRole("button", { name: lang === "en" ? "Thematic catalogue" : "Catalogue thématique", exact: true }).click();
    await panneau.waitFor();
    await panneau.getByRole("searchbox").fill(lang === "en" ? "land cover" : "occupation");
    const fiche = panneau.locator('aside[data-gd-analyse="occupation du sol"]:visible');
    await fiche.waitFor();
    const lu = (await fiche.innerText()).replace(/[\u00a0\u202f]/g, " ");
    for (const t of textes) assert.ok(lu.includes(t), lang + " : " + t + "\n" + lu);
    assert.ok(!lu.includes("worldcover-parts-zone"), "identifiants repliés");
    // Une classe est un libellé de la légende de la source : traduit par le dictionnaire, jamais figé en français.
    assert.equal(await fiche.locator('dt span[translate="no"]', { hasText: "Classe fictive A" }).count(), 0, "classe traduisible");
    assert.ok(!/Part de la zone couverte|Share of the area covered/.test(lu), "la part couverte se lit avec l'édition");
    const barres = await fiche.locator("[data-gd-analyse-barre]").evaluateAll(l => l.map(b => b.firstElementChild?.style.inlineSize));
    assert.deepEqual(barres.slice(0, 2), ["60%", "40%"], "barres sur 100, classe la plus fréquente d'abord");
    assert.equal(await fiche.getByRole("button").count(), 0, "une analyse ne compose pas de plan");
    assert.ok(await dialogue.evaluate(el => el.scrollWidth <= el.clientWidth));
    if (process.env.E17_CAPTURES) {
      await mkdir(process.env.E17_CAPTURES, { recursive: true });
      await fiche.screenshot({ path: process.env.E17_CAPTURES + "/occupation-" + lang + "-" + width + ".png" });
    }
    console.log(lang, width, "fiche « occupation du sol » : 2 classes, barres, part couverte, identifiants repliés");
  }
} finally { await browser.close(); await serveur.close(); await retirerOccupationFictive(); }
