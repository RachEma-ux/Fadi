// SRC-166, SRC-168, SRC-169, SRC-175, PLA-110 : mode 3D et Profil du vrai panneau Source sur un relief SYNTHÉTIQUE, FR et EN.
// Aucun relief réel : la surface, le contexte et les titres sont fabriqués ici et le disent à l'écran.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
import { parametresLus } from "./lib-lecture-position.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = resolve(process.env.OUT || "atelier-captures/geodata-source-relief");
mkdirSync(sortie, { recursive: true });
const options = { platform: "browser", format: "iife", jsx: "automatic", bundle: true, write: false, outdir: sortie, loader: { ".md": "text", ".svg": "dataurl" }, define: { "process.env.NODE_ENV": '"production"' } };
const [hote, modele, publication] = await Promise.all([
  build({ entryPoints: [join(ici, "geodata-source-qualification-hote.tsx")], ...options }),
  build({ stdin: { contents: 'export { cleSurface, lireDroits } from "@parcours/geodata-model";', resolveDir: ici }, bundle: true, format: "esm", platform: "node", write: false }),
  // Écran « Publication des versions » : le geste du responsable de publication (SRC-173).
  build({ stdin: { resolveDir: ici, loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { demarrerTraductionDom } from "../src/lib/i18n/dom";
    import { Traducteur } from "../src/lib/i18n/traduire";
    import en from "../src/lib/i18n/en.json";
    import "../src/style.css";
    import "../src/modules/geodata/geodata.css";
    import { AdministrationVersions } from "../src/modules/geodata/panneaux/AdministrationVersions";
    if (document.documentElement.lang === "en") demarrerTraductionDom(new Traducteur(en));
    const rien = () => {};
    createRoot(document.getElementById("app")).render(<main className="geodata-page"><AdministrationVersions zones={[]} onChange={rien} onOuvrirZones={rien} onFermer={rien} /></main>);` }, ...options }),
]);
const contenu = (suffixe, lot = hote) => lot.outputFiles.find((f) => f.path.endsWith(suffixe)).text;
const { cleSurface, lireDroits } = await import(`data:text/javascript;base64,${Buffer.from(modele.outputFiles[0].text).toString("base64")}`);

const origine = "https://source-relief.invalid", api = "/geodata/api/";
const EMPREINTE = "a".repeat(64), TITRE = "Relief synthétique de recette";
const droits = lireDroits({ consultation: "autorise", calcul: "autorise" });
const verticale = { statut: "declaree", code: null, libelle: "Référence de recette", origine: "fichier", source: "recette" };
const ouvert = { etat: "ouvert", versionId: "relief-recette", empreinte: EMPREINTE, produit: "MNT", titre: TITRE, emprise: [0.5, 0.5, 1.5, 1.5] };
/** Le même relief dans la liste des reliefs publiés, avec l'empreinte de son fichier. */
const jeu = { versionId: ouvert.versionId, cle: ouvert.versionId, titre: TITRE, produit: "MNT", niveau: "leve-local", etiquette: null, empreinte: EMPREINTE, acces: "local", droits,
  pas: { metres: 5, declare: { valeur: 5, unite: "m" } }, unite: "m", referenceVerticale: verticale, qualite: { etat: "non-evaluee", rmsez: null, p95: null, n: 0 }, precisionDeclaree: null,
  date: null, publieeLe: "2026-12-25", attribution: "Recette, aucune donnée réelle", licence: { nom: "Recette", url: null }, couverture: null, plageAltitude: null, courbes: { equidistanceMinimale: 10, calculees: [] } };
const ferme = { etat: "ferme", motif: "relief-retire", motifRetrait: null, titre: TITRE };
const polygone = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] };

/** Deux collines et un creux, un trou de cellules sans valeur ; pas natif de 5 m, 160 sur 130 cellules. */
const altitude = (x, y) => 120 + 42 * Math.exp(-(((x - 45) / 26) ** 2 + ((y - 50) / 30) ** 2)) + 25 * Math.exp(-(((x - 115) / 18) ** 2 + ((y - 85) / 22) ** 2)) - 10 * Math.exp(-(((x - 90) / 14) ** 2 + ((y - 25) / 14) ** 2));
function surface(d) {
  const largeur = Math.ceil(160 / d.facteur), hauteur = Math.ceil(130 / d.facteur), valeurs = [];
  for (let l = 0; l < hauteur; l++) for (let c = 0; c < largeur; c++) {
    const x = c * d.facteur, y = l * d.facteur;
    valeurs.push(Math.hypot(x - 140, y - 20) < 8 ? null : altitude(x, y));
  }
  return { format: "geodata.surface-terrain/1", versionId: d.versionId, empreinte: d.empreinte, produit: d.produit, droits, srid: 32630, geographique: false,
    referenceVerticale: verticale, unite: "m", grille: { largeur, hauteur, origine: [500000, 700000], pas: [5, 5], facteur: d.facteur }, valeurs,
    couverture: { valides: valeurs.filter((v) => v !== null).length, lues: valeurs.length }, pas: { metres: 5, declare: { valeur: 5, unite: "m" } },
    precision: { declareeM: null, mesureeM: null },
    provenance: { titre: TITRE, attribution: "Recette, aucune donnée réelle", licence: "Recette", date: null, doi: null, publieeLe: "2026-12-25", etiquette: null },
    cle: cleSurface(d, 32630, droits) };
}
const carre = (c, l, cote) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => [500000 + (c + a * cote) * 5, 700000 - (l + b * cote) * 5]);
const pose = (theme, code, c, l, volumes) => ({ theme, code, etat: "place", position: [500000 + c * 5, 700000 - l * 5], altitude: altitude(c, l), volumes, attribution: "Recette", licence: "Recette" });
const contexte = { format: "geodata.contexte-surface/1", versionId: ouvert.versionId, empreinte: EMPREINTE, srid: 32630, tronque: false, objets: [
  pose("bati", "Bâtiment témoin 1", 72, 70, [{ id: "a", contour: carre(72, 70, 9), bas: 118, haut: 160 }, { id: "b", contour: carre(84, 70, 6), bas: 118, haut: null }]),
  pose("vegetation", "Bosquet témoin", 25, 95, [{ id: "c", contour: carre(25, 95, 6), bas: 119, haut: 136 }]),
  { theme: "bati", code: "Bâtiment témoin 2", etat: "non-place", motif: "placement", detail: "Référence verticale absente ou différente." },
] };
function profil(b) {
  const points = Array.from({ length: 41 }, (_, i) => ({ chainage: i * 20, lon: b.ligne[0][0] + (b.ligne[1][0] - b.ligne[0][0]) * i / 40, lat: b.ligne[0][1] + (b.ligne[1][1] - b.ligne[0][1]) * i / 40,
    altitude: altitude(i * 4, 50), source: b.versionId, interpolee: false }));
  return { points, transitions: [], lacunes: [], referencesEcartees: [], chainage: "mètres, projection transverse de Mercator locale (WGS 84) centrée sur le premier sommet",
    sources: [{ versionId: b.versionId, titre: TITRE, produit: "MNT", referenceVerticale: verticale }],
    recu: { versionId: b.versionId, empreinte: b.empreinte, droits, echantillons: points.map(({ lon, lat, altitude: z, source }) => ({ lon, lat, altitude: z, source })) } };
}

const TEXTES = {
  fr: { retire: "Le lien a été retiré.", ferme: "Lien fermé : le relief a été retiré.", sansGpu: "La 3D n’est pas disponible sur ce navigateur.", perdu: "La carte graphique a fermé la vue 3D.", rouvrir: "Rouvrir la vue 3D",
    sansHauteur: "1 volume sans hauteur relevée : non évalué, non élevé.", refus: "Référence verticale absente ou différente.", plus: "Le relief relié n’est plus consultable.", quatre: "Une cellule lue sur 4", bas: "111,0 m", sans: "45 cellules sur 5", vraies: "Proportions réelles", exagerees: "Hauteurs exagérées, distances réelles" },
  en: { retire: "The link was removed.", ferme: "Link closed: the relief was withdrawn.", sansGpu: "3D is not available in this browser.", perdu: "The graphics card closed the 3D view.", rouvrir: "Reopen the 3D view",
    sansHauteur: "1 volume without a surveyed height: not assessed, not extruded.", refus: "Vertical reference missing or different.", plus: "The linked relief can no longer be viewed.", quatre: "One cell read out of 4", bas: "111.0 m", sans: "45 cells out of 5", vraies: "True proportions", exagerees: "Exaggerated heights, true distances" },
};
const presentation = '[data-gd-source-bloc="presentation"]', mode = (m) => `${presentation} [data-gd-presentation-mode="${m}"]`;

async function ouvrir(navigateur, langue, largeur, { sansGpu = false, relief = ouvert, refus = null } = {}) {
  const ctx = await navigateur.newContext({ viewport: { width: largeur, height: 1000 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage(), erreurs = [], appels = { surface: [], contexte: [], profil: [] };
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  if (sansGpu) await page.addInitScript(() => {
    const lire = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...reste) { return /webgl/.test(type) ? null : lire.call(this, type, ...reste); };
  });
  let fixtures = {};
  await ctx.route("**/*", (route) => {
    const r = route.request(), url = new URL(r.url());
    if (url.origin === origine && url.pathname === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${langue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div></html>` });
    if (url.origin === origine && url.pathname.startsWith(api)) {
      const cle = url.pathname.slice(api.length) + url.search;
      if (cle === "terrain/jeux") return route.fulfill({ json: { jeux: relief.etat === "ouvert" && parametresLus(r).get("produit") === "MNT" ? [jeu] : [] } });
      const terrain = /^terrain\/(surface|contexte|profil)$/.exec(cle)?.[1];
      if (terrain && r.method() === "POST") {
        const corps = r.postDataJSON(); appels[terrain].push(corps);
        if (refus) return route.fulfill({ status: refus, json: { error: "empreinte_divergente", message: "" } });
        if (terrain === "surface") return corps.facteur === 1 ? route.fulfill({ status: 413, json: { error: "facteur_insuffisant", message: "", facteurMinimal: 2 } }) : route.fulfill({ json: surface(corps) });
        return route.fulfill({ json: terrain === "contexte" ? contexte : profil(corps) });
      }
      if (r.method() === "GET" && Object.hasOwn(fixtures, cle)) return route.fulfill({ json: fixtures[cle] });
    }
    erreurs.push(`${r.method()} ${url.pathname}`);
    return route.abort();
  });
  await page.goto(origine);
  await page.addStyleTag({ content: contenu(".css") });
  await page.addScriptTag({ content: contenu(".js") });
  fixtures = await page.evaluate(() => window.fixtures);
  const couche = fixtures["catalogue?version=v-test"].couches[0];
  Object.assign(couche, { typeGeometrie: "polygone", indicateurs: [], emprise: polygone, titre: "Zone synthétique" });
  couche.version.etat = "publiee";
  fixtures["source/retenues"] = { revision: 1, retenues: [{ cle: JSON.stringify(["couche", couche.id, "v-test"]), reference: { type: "couche", coucheId: couche.id, versionId: "v-test" }, etat: "consultable", motif: null, motifRetrait: null,
    titre: "Zone synthétique", fournisseur: null, version: "Version de recette", territoire: null, periode: null, droits: couche.version.droits, limites: null, relief }] };
  await page.evaluate(() => window.monter());
  return { page, erreurs, appels, fermer: () => ctx.close() };
}
/** Image du canevas : couleurs distinctes et empreinte, lues sur la capture. */
async function image(page) {
  await page.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
  const png = (await page.locator("canvas.gd-source-relief-canevas").screenshot()).toString("base64");
  return page.evaluate(async (b) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b}`)).blob());
    const c = new OffscreenCanvas(160, 100), x = c.getContext("2d"); x.drawImage(i, 0, 0, 160, 100);
    const d = x.getImageData(0, 0, 160, 100).data, vues = new Set(); let peints = 0;
    for (let k = 0; k < d.length; k += 4) { vues.add(`${d[k] >> 3},${d[k + 1] >> 3},${d[k + 2] >> 3}`); if (Math.abs(d[k] - d[0]) + Math.abs(d[k + 1] - d[1]) + Math.abs(d[k + 2] - d[2]) > 24) peints++; }
    return { couleurs: vues.size, part: peints / (160 * 100), pixels: Array.from(d) };
  }, png);
}
const ecart = (a, b) => a.pixels.reduce((n, v, i) => n + (Math.abs(v - b.pixels[i]) > 12 ? 1 : 0), 0) / a.pixels.length;
const mesures = (page) => page.evaluate(() => { const { maillages, volumes, triangles, rendus } = window.fadiMesuresRelief; return { maillages, volumes, triangles, images: rendus.length }; });

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
let controles = 0;
const ok = (c, m, d) => { assert.ok(c, `${m} ${d === undefined ? "" : JSON.stringify(d)}`); controles++; };
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390], ["fr", 390], ["en", 1280]]) {
    const t = TEXTES[langue], complet = (langue === "fr") === (largeur === 1280);
    const s = await ouvrir(navigateur, langue, largeur);
    const { page } = s;
    await page.locator(mode("3d")).click();
    await page.waitForFunction(() => window.fadiMesuresRelief?.volumes === 2);
    const depart = await image(page), avant = await mesures(page);
    ok(depart.couleurs > 30 && depart.part > 0.15, "Le relief est dessiné", { ...depart, pixels: 0 });
    ok(avant.maillages === 1 && avant.triangles > 5_000, "Un seul maillage, celui du reçu", avant);
    ok(JSON.stringify(s.appels.surface.map((d) => [d.facteur, d.versionId, d.empreinte, d.emprise])) === JSON.stringify([1, 2].map((f) => [f, "relief-recette", EMPREINTE, [0.5, 0.5, 1, 1]])), "Lecture native, puis au facteur du serveur, sur la zone commune", s.appels.surface);
    const texte = await page.locator("[data-gd-source-3d]").innerText();
    for (const attendu of [TITRE, t.quatre, t.bas, t.sans, t.sansHauteur, t.refus, "Référence de recette", t.vraies]) ok(texte.includes(attendu), `« ${attendu} » est écrit`, texte);
    await page.locator(presentation).screenshot({ path: join(sortie, `relief-${langue}-${largeur}.png`) });
    const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(deborde <= 0, "Aucun débordement horizontal", deborde);

    const cadre = await page.locator("canvas.gd-source-relief-canevas").boundingBox();
    await page.mouse.move(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2);
    await page.mouse.down();
    await page.mouse.move(cadre.x + cadre.width / 2 + 120, cadre.y + cadre.height / 2 + 10, { steps: 6 });
    await page.mouse.up();
    const tournee = await image(page);
    ok(ecart(depart, tournee) > 0.05, "Glisser tourne la vue", ecart(depart, tournee));
    await page.locator("[data-gd-source-3d-cadrer]").click();
    ok(ecart(depart, await image(page)) < 0.02, "Cadrer retrouve la vue de départ");
    await page.locator("[data-gd-source-3d-exageration]").fill("4");
    ok(await page.locator("[data-gd-source-3d-echelle]").innerText() === "×4", "L'échelle des hauteurs est affichée");
    await page.getByText(t.exagerees).waitFor();
    const haute = await image(page);
    ok(ecart(depart, haute) > 0.05, "L'exagération se voit");
    await page.locator(presentation).screenshot({ path: join(sortie, `relief-exagere-${langue}-${largeur}.png`) });
    await page.locator("[data-gd-source-3d-couleur]").selectOption("unie");
    ok(ecart(haute, await image(page)) > 0.05, "La couleur unie se voit");
    const avecContexte = await image(page);
    await page.locator('[data-gd-source-contexte-theme="bati"] input').uncheck();
    ok(ecart(avecContexte, await image(page)) > 0.001, "Un thème masqué quitte la vue");
    const apres = await mesures(page);
    ok(apres.maillages === 1 && s.appels.surface.length === 2 && s.appels.contexte.length === 1 && apres.images > avant.images, "Caméra, couleur, hauteurs et thèmes ne relisent ni ne remaillent rien", apres);

    if (complet) {
      await page.locator("canvas.gd-source-relief-canevas").evaluate((c) => c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
      await page.getByText(t.perdu).waitFor();
      ok(await page.locator("[data-gd-source-3d-legende]").isVisible(), "La légende reste lisible sans la vue");
      await page.getByRole("button", { name: t.rouvrir }).click();
      await page.waitForFunction(() => window.fadiMesuresRelief?.volumes === 2);
      ok(s.appels.surface.length === 2, "Rouvrir la vue ne relit pas le relief");
    }
    await page.locator(mode("profil")).click();
    await page.locator("[data-gd-source-profil-liaison]").waitFor();
    ok(s.appels.profil.length === 0, "Rien n'est lu avant « Tracer le profil »");
    await page.locator("[data-gd-source-profil-tracer]").click();
    await page.locator("[data-gd-terrain-profil] path[data-gd-profil-segment]").first().waitFor({ state: "attached" });
    ok(await page.evaluate(() => window.fadiMesuresRelief === undefined), "Quitter la 3D libère la vue");
    const p = s.appels.profil[0];
    ok(p.versionId === "relief-recette" && p.empreinte === EMPREINTE && JSON.stringify(p.ligne) === "[[0.5,0.75],[1,0.75]]", "Le Profil impose le même relief relié", p);
    await page.locator("[data-gd-source-profil-direction]").selectOption("sud-nord");
    ok(await page.locator("[data-gd-terrain-profil]").count() === 0, "Changer la ligne retire l'ancien profil");
    await page.locator("[data-gd-source-profil-tracer]").click();
    await page.locator("[data-gd-terrain-profil]").waitFor();
    ok(JSON.stringify(s.appels.profil.at(-1).ligne) === "[[0.75,0.5],[0.75,1]]", "La coupe change de direction", s.appels.profil);
    const graphique = await page.locator("[data-gd-terrain-profil]").evaluate((f) => {
      const axe = f.querySelector(".gd-profil-axes").getBoundingClientRect().left, textes = [...f.querySelectorAll("text")].slice(0, 2);
      return { avantAxe: textes.every((e) => e.getBoundingClientRect().right <= axe), dansCadre: textes.every((e) => e.getBoundingClientRect().left >= f.querySelector("svg").getBoundingClientRect().left), altitudes: textes.map((e) => e.textContent), legende: f.querySelector("figcaption").textContent, tout: f.textContent };
    });
    ok(graphique.avantAxe && graphique.dansCadre, "Les altitudes tiennent à gauche de l'axe du profil", graphique);
    ok(graphique.altitudes.every((a) => (langue === "en" ? /\d\.\d/ : /\d,\d/).test(a)), "Les altitudes du profil suivent la langue", graphique.altitudes);
    ok(!/·/.test(graphique.legende), "La légende du profil ne nomme que ce qui est tracé", graphique.legende);
    if (langue === "en") ok(!/mètres|Trait/.test(graphique.tout), "Le profil est traduit", graphique.tout);
    await page.locator(presentation).screenshot({ path: join(sortie, `profil-${langue}-${largeur}.png`) });
    assert.deepEqual(s.erreurs, []);
    await s.fermer();

    if (!complet) continue;
    const g = await ouvrir(navigateur, langue, largeur, { sansGpu: true });
    await g.page.locator(mode("3d")).click();
    await g.page.getByText(t.sansGpu).waitFor();
    ok(await g.page.locator("canvas").count() === 0 && await g.page.locator("[data-gd-source-3d-legende]").isVisible(), "Sans carte graphique : repli écrit et relief décrit");
    await g.page.locator(presentation).screenshot({ path: join(sortie, `sans-webgl-${langue}-${largeur}.png`) });
    assert.deepEqual(g.erreurs, []);
    await g.fermer();

    const f = await ouvrir(navigateur, langue, largeur, { relief: ferme });
    await f.page.waitForFunction(({ b, m }) => document.getElementById(document.querySelector(b)?.getAttribute("aria-describedby"))?.textContent.trim() === m, { b: mode("3d"), m: t.ferme });
    ok(await f.page.evaluate((b) => document.getElementById(document.querySelector(b).getAttribute("aria-describedby")).textContent.trim(), mode("profil")) === t.ferme, "Le Profil se ferme avec le même motif");
    ok(await f.page.locator(mode("3d")).isDisabled() && f.appels.surface.length === 0, "Un lien fermé ferme la 3D et dit pourquoi, sans lecture");
    await f.page.locator(presentation).screenshot({ path: join(sortie, `lien-ferme-${langue}-${largeur}.png`) });
    await f.fermer();

    const r = await ouvrir(navigateur, langue, largeur, { refus: 409 });
    await r.page.locator(mode("3d")).click();
    await r.page.getByText(t.plus).waitFor();
    ok(await r.page.locator("canvas").count() === 0, "Un relief fermé entre-temps ne montre rien");
    await r.fermer();
  }

  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const t = TEXTES[langue], ctx = await navigateur.newContext({ viewport: { width: largeur, height: 1000 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage(), erreurs = [], gestes = [];
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (e) => erreurs.push(e.message));
    let lien = null;
    await ctx.route("**/*", (route) => {
      const r = route.request(), url = new URL(r.url());
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${langue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div></html>` });
      if (url.pathname === `${api}admin/versions`) return route.fulfill({ json: { total: 1, versions: [{ id: "v-couche", libelle: "Édition synthétique", etat: "publiee", licence: "Recette", attribution: "Recette", prepareeLe: null, publieeLe: "2026-12-25T10:00:00Z",
        motifRetrait: null, couches: 1, empreinte: "b".repeat(64), controles: { ok: true }, source: { titre: "Zone synthétique" }, utilisation: { cartes: 0, diagrammes: 0 }, relief: lien }] } });
      if (url.pathname === `${api}terrain/administration/versions`) return route.fulfill({ json: { total: 1, reliefs: [{ id: ouvert.versionId, remplacera: false, titre: TITRE, produit: "MNT", etat: "publie", etatLe: "2026-12-25T10:00:00Z", date: null,
        attribution: "Recette", licence: "Recette", etiquette: null, motifRetrait: null, utilisation: { cartes: null, diagrammes: 0 }, reliable: true }] } });
      if (url.pathname === `${api}admin/versions/v-couche/relief`) {
        gestes.push([r.method(), r.postDataJSON()]);
        lien = r.method() === "PUT" ? ouvert : { ...ferme, motif: "lien-retire", motifRetrait: r.postDataJSON().motif };
        return route.fulfill({ json: { remplace: null } });
      }
      erreurs.push(`${r.method()} ${url.pathname}`);
      return route.abort();
    });
    await page.goto(origine);
    await page.addStyleTag({ content: contenu(".css", publication) });
    await page.addScriptTag({ content: contenu(".js", publication) });
    const carte = page.locator("[data-gd-relief-relie]"), motif = "Relief contrôlé pour cette donnée de recette";
    await page.locator("[data-gd-section='couche-publiee'] > summary").click();
    await carte.locator("summary").click();
    await carte.locator("[data-gd-relier]").click();
    ok(await page.locator("[data-gd-confirmer]").count() === 0, "Sans relief choisi, rien à confirmer");
    await carte.locator("[data-gd-choix-relief]").selectOption(ouvert.versionId);
    ok(await page.locator("[data-gd-confirmer]").isDisabled(), "Un lien demande un motif");
    await page.locator("[data-gd-motif]").fill(motif);
    await page.locator("[data-gd-administration-versions]").screenshot({ path: join(sortie, `publication-relier-${langue}-${largeur}.png`) });
    await page.locator("[data-gd-confirmer]").click();
    await page.locator("[data-gd-relief-relie='ouvert']").waitFor();
    await carte.locator("[data-gd-delier]").click();
    await page.locator("[data-gd-motif]").fill(motif);
    await page.locator("[data-gd-confirmer]").click();
    await page.locator("[data-gd-relief-relie='ferme']").waitFor();
    ok(JSON.stringify(gestes) === JSON.stringify([["PUT", { terrainVersionId: ouvert.versionId, motif }], ["DELETE", { motif }]]), "Relier puis retirer, avec le motif écrit", gestes);
    await page.getByText(t.retire).waitFor();
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "Publication : aucun débordement horizontal");
    await page.locator("[data-gd-administration-versions]").screenshot({ path: join(sortie, `publication-retire-${langue}-${largeur}.png`) });
    assert.deepEqual(erreurs, []);
    await ctx.close();
  }
} finally { await navigateur.close(); }
console.log(`Relief de Source : ${controles} contrôles réussis (relief synthétique, FR et EN, 390 et 1 280 px)`);
