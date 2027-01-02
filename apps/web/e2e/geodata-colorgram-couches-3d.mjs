// E34 (GWS-537, 538, 540, 554, 556) · Colorgram sur la vraie page GeoData et le vrai moteur de carte : voirie, bâti,
// végétation et eau peints, légende aux mêmes couleurs, vue 3D au même style. Les réponses de lecture OpenStreetMap sont
// SYNTHÉTIQUES (autour du point 0°, 0°) ; le reste vient de l'API. Contrôlé à 1 280 px (français) et 390 px (anglais) :
//  - le brouillon ne change ni la carte, ni la légende, ni les volumes ; « Appliquer » change les trois ensemble ;
//  - la couleur d'un rôle est la même à plat et en légende ; les volumes la reçoivent, puis l'éclairage de la carte la nuance ;
//  - une couche affichée sans lecture est « non lue », jamais absente ; un bâtiment sans hauteur reste à plat et compté.
//   BASE_URL=http://localhost:3001 API_LOG=api.log node apps/web/e2e/geodata-colorgram-couches-3d.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/geodata-colorgram-couches-3d";
mkdirSync(OUT, { recursive: true });

// ——— Objets synthétiques, en mètres autour de (0,012° ; 0,012°) ———
const M = 1 / 111_320, C = 0.012;
const pt = (x, y) => [C + x * M, C + y * M];
const rect = (x, y, l, h) => ({ type: "Polygon", coordinates: [[pt(x, y), pt(x + l, y), pt(x + l, y + h), pt(x, y + h), pt(x, y)]] });
const trait = (...p) => ({ type: "LineString", coordinates: p.map(([x, y]) => pt(x, y)) });
const f = (code, geometry, properties) => ({ type: "Feature", id: code, geometry, properties: { code, ...properties } });
const OBJETS = {
  voirie: [f("w1", trait([-400, -20], [400, -20]), { highway: "primary", classe: "principale" }), f("w2", trait([20, -300], [20, 300]), { highway: "residential", classe: "desserte" })],
  bati: [f("w3", rect(40, 5, 60, 40), { building: "yes", height: "24" }), f("w4", rect(-95, 5, 60, 40), { building: "yes", height: "12 m" }), f("w5", rect(40, -90, 60, 45), { building: "yes", "building:levels": "5" })],
  vegetation: [f("w6", rect(-100, 60, 105, 60), { leisure: "park" })],
  eau: [f("w7", rect(-100, -110, 90, 60), { natural: "water", forme: "surface" }), f("w8", trait([-400, -140], [400, -130]), { waterway: "stream", intermittent: "yes", forme: "cours-intermittent" })],
};
/** Bloc de 3 × 3 zones du centre ; `sansEau` : le quota est atteint, l'eau n'est pas lue. */
const lecture = (couche, lue) => ({
  couche, coucheId: `osm-emprise-${couche}`, bloc: [0, 0, 0.03, 0.03], sitePriveActif: false, fournisseurConfigure: true, fournisseur: { etat: "configure", motif: null },
  mailles: Array.from({ length: 9 }, (_, k) => ({ maille: `${k % 3}_${Math.floor(k / 3)}`, etat: lue ? "lue" : "non-evaluee", motif: lue ? null : "Quota du jour vers le fournisseur atteint.", cache: false, baseOsm: lue ? "2026-12-25T00:00:00Z" : null, lueLe: lue ? "2026-12-25T00:00:00Z" : null, nbObjets: 0, ecartes: 0, perimee: false })),
  budget: { faites: 9, parJour: 100 }, fiche: { etat: "valide", cle: "osm-contexte-emprise", empreinte: "a".repeat(64), mention: "Contenu OpenStreetMap, non vérifié", motif: null },
  attribution: "© contributeurs OpenStreetMap (ODbL)", liens: { copyright: "https://www.openstreetmap.org/copyright", correction: "https://www.openstreetmap.org/fixthemap" },
  objets: { type: "FeatureCollection", features: lue ? OBJETS[couche] : [] },
});

/** Rang de chaque rôle dans la palette de départ (une couleur par rôle, dans l'ordre des rôles). */
const RANGS = { ground: 0, vegetation: 1, roads: 2, buildings: 3, water: 5 };
const COULEURS = { ground: "#F2E8C9", vegetation: "#4F8A3C", water: "#2F7FC1", roads: "#C2452D", buildings: "#8E5BA6" };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  for (const [largeur, hauteur, langue, ZOOM] of [[1280, 860, "fr", 17], [390, 844, "en", 16]]) {
    const en = langue === "en";
    const page = await (await browser.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2 })).newPage();
    page.setDefaultTimeout(30_000);
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    if (process.env.DEBUG) page.on("console", (m) => console.log(m.text()));
    let eauLue = false;
    let enPanne = true;
    const demandes = [];
    await page.route("**/geodata/api/osm/*/mailles*", (r) => {
      if (enPanne) { demandes.push(Date.now()); return r.fulfill({ status: 503, json: { error: "indisponible" } }); }
      const couche = new URL(r.request().url()).pathname.split("/").at(-2);
      return r.fulfill({ json: lecture(couche, couche !== "eau" || eauLue) });
    });
    await inscrireDansLaPage(page, `cg3d-${randomUUID()}@example.com`, randomUUID(), BASE);
    await page.waitForURL(/\/(projets|accueil)/);
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.goto(`${BASE}/geodata#v=${C},${C},${ZOOM},0`);
    const carte = page.locator("[data-gd-colorgram]").first();
    await carte.waitFor({ state: "attached" });

    const consigne = page.locator("[data-gd-accueil-fermer]");
    if (await consigne.isVisible().catch(() => false)) await consigne.click();

    // Quatre couches ajoutées du Catalogue, au clavier (A sur la carte de chaque couche).
    const volet = page.locator("[data-gd-panneau].gd-ouvert");
    const ouvrirCatalogue = async () => {
      if (!await volet.count()) await page.keyboard.press("Alt+KeyC");
      await volet.waitFor();
      await page.locator("#gd-onglet-catalogue").click();
    };
    const fermerPanneau = async () => { if (await volet.count()) await volet.getByRole("button", { name: en ? "Close" : "Fermer", exact: true }).click(); await volet.waitFor({ state: "detached" }); };
    await ouvrirCatalogue();
    await page.locator("[data-gd-entete-categorie='contexte-osm']").click();
    // Lecture en panne : reprises à délai croissant, puis arrêt ; « Réessayer » rend la main (parcours long : une largeur).
    const voirie = page.locator("[data-gd-osm='voirie']");
    if (!en) {
      await voirie.press("a");
      const reessayer = page.locator("[data-gd-osm-reessayer='voirie']");
      // L'état terminal est produit par la même limite d'essais que le délai, contrôlée dans ContexteOsm.test.ts.
      await voirie.getByText("Aucun nouvel essai automatique ici.", { exact: true }).waitFor({ timeout: 40_000 });
      assert.ok(await reessayer.isEnabled(), "la reprise est désormais manuelle");
      assert.equal(demandes.length, 4, "un essai et trois reprises, puis arrêt");
      const ecarts = demandes.slice(1).map((t, i) => t - demandes[i]);
      assert.ok(ecarts[0] >= 1900 && ecarts[1] >= 5900 && ecarts[2] >= 17_900, `délais croissants : ${ecarts}`);
      await page.screenshot({ path: `${OUT}/${langue}-${largeur}-0-lecture-en-echec.png` });
      enPanne = false;
      await reessayer.click();
      await reessayer.waitFor({ state: "detached" });
      await voirie.press("a");
    }
    enPanne = false;
    for (const c of ["voirie", "bati", "vegetation", "eau"]) await page.locator(`[data-gd-osm='${c}']`).press("a");
    await fermerPanneau();
    const legende = page.locator("[data-gd-legende-osm]");
    // Au téléphone, la légende s'ouvre repliée sur une ligne (GWS-472) : la déplier, comme la personne.
    assert.equal(await legende.locator("[data-gd-legende-plier]").getAttribute("aria-expanded"), String(largeur > 700));
    if (largeur <= 700) await legende.locator("[data-gd-legende-plier]").click();
    // Eau affichée mais non lue (quota) : la légende le dit, aucune teinte d'eau n'est légendée.
    await page.locator("[data-gd-legende-constat='eau'][data-constat='non-lu']").waitFor();
    assert.equal(await page.locator("[data-gd-legende-eau]").count(), 0);
    assert.match(await page.locator("[data-gd-legende-constat='eau']").innerText(), en ? /Water: not read/ : /Eau : non lu/);

    // Contrôler les pixels effectivement peints, en coordonnées locales à plat.
    const metresParPixel = 156_543.034 / 2 ** (ZOOM + 1);
    const attendreCouleurs = async (lieux) => {
      const echantillons = Object.entries(lieux).map(([role, [x, y]]) => ({
        x: x / metresParPixel, y: -y / metresParPixel,
        attendu: [1, 3, 5].map((i) => Number.parseInt(COULEURS[role].slice(i, i + 2), 16)),
      }));
      // La première lecture attend que le rendu logiciel ait vidé sa file d'images (5 à 9 s mesurées avec Chromium 141
      // après la vue 3D) : le délai couvre cette attente, la tolérance de couleur ne change pas.
      const valeurs = await page.waitForFunction((points) => {
        const c = document.querySelector("canvas.maplibregl-canvas");
        if (!c?.width || !c.clientWidth) return false;
        const copie = document.createElement("canvas");
        copie.width = c.width;
        copie.height = c.height;
        const g = copie.getContext("2d");
        g.drawImage(c, 0, 0);
        const r = c.width / c.clientWidth;
        return points.every(({ x, y, attendu }) => {
          const pixel = g.getImageData(Math.round((c.clientWidth / 2 + x) * r), Math.round((c.clientHeight / 2 + y) * r), 1, 1).data;
          return attendu.every((couleur, i) => Math.abs(pixel[i] - couleur) <= 3);
        });
      }, echantillons, { timeout: 60_000 });
      await valeurs.dispose();
    };

    // Le brouillon d'une palette ne touche ni la carte ni la légende.
    const avant = await carte.getAttribute("data-gd-colorgram");
    await page.keyboard.press("Alt+KeyW");
    const panneau = page.locator(".gd-colorgram").first();
    await panneau.waitFor();
    for (const [role, hex] of Object.entries(COULEURS)) {
      const ligne = panneau.locator(".gd-colorgram-color").nth(RANGS[role]);
      await ligne.locator("input[name=hex]").fill(hex);
      await ligne.locator("form button").click();
      await page.waitForFunction(([i, h]) => document.querySelectorAll(".gd-colorgram-color input[name=hex]")[i]?.defaultValue === h, [RANGS[role], hex]);
    }
    assert.equal(await carte.getAttribute("data-gd-colorgram"), avant, "brouillon : carte inchangée");
    assert.match(await panneau.locator(".gd-colorgram-role", { hasText: en ? "Water" : "Eau" }).innerText(), en ? /Not read/ : /Non lu/);
    assert.equal(await panneau.locator(".gd-colorgram-cadenas svg[data-tabler='lock-open']").count(), await panneau.locator(".gd-colorgram-color").count(), "cadenas dessinés");
    // Aucun bouton flottant de la carte par-dessus l'en-tête et les onglets du panneau.
    const couverts = await panneau.evaluate((p) => {
      const r = p.getBoundingClientRect(), dehors = [];
      for (let x = r.x + 4; x < r.right - 4; x += 12) for (let y = r.y + 4; y < r.y + 100; y += 12) if (!p.contains(document.elementFromPoint(x, y))) dehors.push([x, y]);
      return dehors;
    });
    assert.deepEqual(couverts, [], "panneau au-dessus des boutons de la carte");
    await panneau.screenshot({ path: `${OUT}/${langue}-${largeur}-1-panneau.png` });
    await panneau.getByRole("button", { name: en ? "Apply" : "Appliquer", exact: true }).click();
    await page.waitForFunction((h) => document.querySelector("[data-gd-colorgram]")?.getAttribute("data-gd-colorgram")?.includes(`gd-osm-bati:fill-color=${h}`), COULEURS.buildings);
    assert.ok(!(await carte.getAttribute("data-gd-colorgram")).includes("gd-osm-eau"), "l'eau non lue n'est pas peinte");
    // L'eau est lue : aussitôt peinte et légendée.
    eauLue = true;
    await page.keyboard.press("Escape");
    if (await panneau.isVisible()) await page.keyboard.press("Alt+KeyW");
    await ouvrirCatalogue();
    if (!await page.locator("[data-gd-osm='eau']").isVisible()) await page.locator("[data-gd-entete-categorie='contexte-osm']").click();
    await page.locator("[data-gd-osm='eau']").press("a");
    await page.locator("[data-gd-osm='eau']").press("a");
    await fermerPanneau();
    await page.waitForFunction((h) => document.querySelector("[data-gd-colorgram]")?.getAttribute("data-gd-colorgram")?.includes(`gd-osm-eau:fill-color=${h}`), COULEURS.water);
    // Carte à plat et légende : une couleur par rôle.
    const lieux = { ground: [130, 140], vegetation: [-50, 90], water: [-50, -80], roads: [-60, -20], buildings: [70, 25] };
    if (largeur < 700) lieux.ground = [70, 90];
    await attendreCouleurs(lieux);
    const echantillon = (s, prop) => legende.locator(`${s} [aria-hidden]`).first().evaluate((e, k) => getComputedStyle(e)[k], prop);
    const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
    const verifierLegende = async () => {
      assert.equal(await echantillon("[data-gd-legende-voirie='principale']", "borderTopColor"), rgb(COULEURS.roads));
      assert.equal(await echantillon("[data-gd-legende-bati]", "backgroundColor"), rgb(COULEURS.buildings));
      assert.equal(await echantillon("[data-gd-legende-vegetation]", "backgroundColor"), rgb(COULEURS.vegetation));
      assert.equal(await echantillon("[data-gd-legende-eau='surface']", "backgroundColor"), rgb(COULEURS.water));
    };
    await verifierLegende();
    await page.screenshot({ path: `${OUT}/${langue}-${largeur}-2-a-plat.png` });

    // Vue 3D au raccourci : mêmes couleurs, bâtiment sans hauteur à plat et compté.
    await page.keyboard.press("Alt+KeyA");
    await page.locator("[data-gd-vue-3d='oui']").waitFor({ state: "attached" });
    await page.waitForFunction((h) => document.querySelector("[data-gd-colorgram]")?.getAttribute("data-gd-colorgram")?.includes(`gd-osm-bati-3d:fill-extrusion-color=${h}`), COULEURS.buildings);
    assert.match(await page.locator("[data-gd-legende-3d]").innerText(), en ? /1 flat building: height not evaluated/ : /1 bâtiment à plat : hauteur non évaluée/);
    assert.equal(await page.locator("[data-gd-barre-outil='vue-3d']").getAttribute("aria-pressed"), "true");
    await verifierLegende();
    await page.screenshot({ path: `${OUT}/${langue}-${largeur}-3-vue-3d.png` });

    // Légende repliable au téléphone comme au bureau ; l'attribution reste visible.
    await legende.locator("[data-gd-legende-plier]").click();
    assert.equal(await legende.locator("li").first().isVisible(), false);
    assert.ok(await legende.locator("[data-gd-attribution-osm]").isVisible());
    await page.screenshot({ path: `${OUT}/${langue}-${largeur}-4-vue-3d-legende-pliee.png` });
    await legende.locator("[data-gd-legende-plier]").click();

    // Retour à plat : la carte reprend exactement ses couleurs.
    await page.locator("[data-gd-barre-outil='vue-3d']").click();
    await page.locator("[data-gd-vue-3d='non']").waitFor({ state: "attached" });
    await attendreCouleurs({ buildings: lieux.buildings });
    assert.deepEqual(erreurs, []);
    console.log(largeur, langue, "E34 · carte, légende et 3D au même style OK");
    await page.close();
  }
} catch (e) {
  for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/echec.png` }).catch(() => undefined);
  throw e;
} finally {
  await browser.close();
}
