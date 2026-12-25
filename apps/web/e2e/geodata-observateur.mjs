#!/usr/bin/env node
/**
 * Observateur au point interrogé (GWS-237) : hauteur de l'œil de 1 à 300 m et anneaux de distance, à 1 280 px en français
 * et 390 px en anglais, dans un vrai navigateur contre l'API construite. Le relief est intercepté : jeu SYNTHÉTIQUE
 * étiqueté « test seulement ». La place des anneaux est lue dans l'image de la carte et comparée à l'échelle Web Mercator
 * calculée ici, sans passer par le module.
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/geodata-observateur node apps/web/e2e/geodata-observateur.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-observateur";
mkdirSync(OUT, { recursive: true });
const LAT = 47, ZOOM = 14;
const source = { versionId: "ter-essai", cle: "ter-essai", titre: "Jeu synthétique", produit: "MNT", niveau: "leve-local", etiquette: "Données synthétiques — test seulement",
  pas: { metres: 0.5, declare: { valeur: 0.5, unite: "m" } }, referenceVerticale: { statut: "declaree", code: "EPSG:5728", libelle: "Référence fictive de test", origine: "documentation", source: "fixture" },
  unite: "m", qualite: { etat: "conforme", rmsez: 0.08, p95: 0.15, n: 40 }, precisionDeclaree: { texte: "±0,1 m (fixture)", verticaleM: 0.1, source: "fixture" },
  date: "2026-01-15", publieeLe: "2026-11-01T09:00:00.000Z", attribution: "Fixture de test Fadi", licence: { nom: "Fixture de test", url: null } };
const jeu = { ...source, acces: "local", empreinte: "a".repeat(64), couverture: { type: "MultiPolygon", coordinates: [[[[6.98, 46.98], [7.02, 46.98], [7.02, 47.02], [6.98, 47.02], [6.98, 46.98]]]] },
  droits: { consultation: "autorise", calcul: "autorise", tuiles: "refuse", export: "refuse" }, plageAltitude: [480, 620], courbes: { equidistanceMinimale: 0.25, calculees: [] } };
const T = {
  fr: { oeilBas: "513,9 m", bornes: "entre 1 et 300 m", ambigue: "séparés par des points-virgules", km: "entre 1 m et 100 km", vide: "Hauteur de l'œil et anneaux de distance", nonEvaluee: "Non évaluée", resume: "Hauteur 300 m, anneaux 250 m ; 500 m ; 1 000 m" },
  en: { oeilBas: "513.9 m", bornes: "between 1 and 300 m", ambigue: "separated by semicolons", km: "between 1 m and 100 km", vide: "Eye height and distance rings", nonEvaluee: "Not evaluated", resume: "Height 300 m, rings 250 m ; 500 m ; 1,000 m" },
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const m = T[langue], erreurs = [];
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, locale: langue === "fr" ? "fr-FR" : "en-US" });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    await contexte.route(/\/geodata\/api\/terrain\//, (route) => {
      const u = new URL(route.request().url()), chemin = u.pathname.replace(/^.*\/terrain/, "");
      if (chemin === "/jeux") return route.fulfill({ json: { jeux: u.searchParams.get("produit") === "MNS" ? [] : [jeu] } });
      if (chemin === "/point") {
        const lon = Number(u.searchParams.get("lon")), lat = Number(u.searchParams.get("lat"));
        return route.fulfill({ json: lon > 7.02
          ? { disponible: false, lon, lat, altitude: null, etat: "hors-couverture", absence: "hors-emprise", motif: "Hors de l'emprise." }
          : { disponible: true, lon, lat, altitude: 512.3456, echantillonnage: "bilineaire", source } });
      }
      if (chemin === "/visibilite") return route.fulfill({ json: { etat: "non évalué", valeur: null, motif: "inventaire" } });
      return route.fulfill({ status: 404, json: { error: "not_found", message: "inconnu" } });
    });
    const page = await contexte.newPage();
    page.on("pageerror", (e) => erreurs.push(e.message));
    await inscrireDansLaPage(page, `gd-observateur-${langue}-${Date.now().toString(36)}@example.test`, "geodata-observateur-123", BASE);
    await page.waitForURL(/\/(accueil|projets)/);
    await page.goto(`${BASE}/geodata#v=7,${LAT},${ZOOM},0`);
    await page.locator(".maplibregl-canvas").waitFor();
    await page.locator("[data-gd-terrain-bouton]").click();
    await page.locator("[data-gd-terrain-outil='altitude']").click();
    const lire = async (lon) => {
      if (!(await page.locator("[data-gd-saisie-lon]").count())) await page.locator("[data-gd-terrain-outil='altitude']").click();
      await page.locator("[data-gd-saisie-lon]").fill(String(lon));
      await page.locator("[data-gd-saisie-lat]").fill(String(LAT));
      await page.locator("[data-gd-saisie-valider]").click();
    };
    await lire(7);
    const o = page.locator("[data-gd-observateur]"), resume = o.locator("summary");
    await o.waitFor();
    assert.equal(await o.evaluate((d) => d.open), false, "plié par défaut");
    assert.ok((await resume.innerText()).includes(m.vide));
    await resume.click();
    const hauteur = o.locator("[data-gd-observateur-hauteur]"), distances = o.locator("[data-gd-observateur-distances]"), oeil = o.locator("[data-gd-observateur-oeil]");
    const refus = (cle) => o.locator(`[data-gd-observateur-refus='${cle}']`);
    assert.equal(await hauteur.inputValue(), "", "aucune hauteur proposée");
    assert.equal(await distances.inputValue(), "", "aucune distance proposée");

    // Hauteur : hors bornes refusée avec son motif, jamais ramenée à la borne ; 1 et 300 m admis.
    for (const v of ["0,9", "300,1", "500"]) {
      await hauteur.fill(v);
      await refus("hauteur-hors-bornes").filter({ hasText: m.bornes }).waitFor();
      assert.equal(await hauteur.inputValue(), v);
      assert.equal(await hauteur.getAttribute("aria-invalid"), "true");
      assert.equal(await oeil.count(), 0, "aucune altitude de l'œil pour une hauteur refusée");
    }
    await hauteur.fill("1,6");
    await oeil.locator("b", { hasText: m.oeilBas }).waitFor();
    assert.equal(await hauteur.getAttribute("aria-invalid"), "false");
    // Altitude relevée 512,3456 m, hauteur 300 m : 812,3 m.
    await hauteur.fill("300");
    await oeil.locator("b", { hasText: langue === "fr" ? "812,3 m" : "812.3 m" }).waitFor();

    // Distances : écriture ambiguë ou hors limites refusée ; puis trois anneaux.
    await distances.fill("1,250");
    await refus("distance-illisible").filter({ hasText: m.ambigue }).waitFor();
    await distances.fill("250 ; 200000");
    await refus("distance-hors-bornes").filter({ hasText: m.km }).waitFor();
    await distances.fill("1000 ; 250 ; 500");
    await o.locator("[data-gd-observateur-anneaux='3']").waitFor();
    assert.equal((await resume.locator("[data-gd-observateur-resume]").innerText()).replace(/[\u202f\u00a0]/g, " "), m.resume);
    await page.screenshot({ path: `${OUT}/${langue}-${largeur}-panneau.png` });
    const large = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(large[0] <= large[1], "débordement");

    if (langue === "fr") {
      // Place des anneaux : à l'est et au sud du point, trait violet à la distance dite (échelle Web Mercator à 47° N).
      const parMetre = (512 * 2 ** ZOOM) / (2 * Math.PI * 6378137 * Math.cos((LAT * Math.PI) / 180));
      const mesurer = async () => {
        const b = await page.locator(".maplibregl-canvas").boundingBox();
        const image = (await page.screenshot({ clip: b, type: "png" })).toString("base64");
        return page.evaluate(async ({ image, attendus }) => {
          const img = await createImageBitmap(await (await fetch("data:image/png;base64," + image)).blob());
          const t = new OffscreenCanvas(img.width, img.height).getContext("2d");
          t.drawImage(img, 0, 0);
          const violet = (x, y) => { const [r, v, bl] = t.getImageData(Math.round(x), Math.round(y), 1, 1).data; return r < 170 && bl > r + 25 && r > v + 15; };
          const cx = img.width / 2, cy = img.height / 2;
          return attendus.map((d) => [[1, 0], [0, 1]].map(([dx, dy]) => {
            const vus = [];
            for (let e = -8; e <= 8; e++) if (violet(cx + dx * (d + e), cy + dy * (d + e))) vus.push(e);
            return vus.length ? vus.reduce((s, e) => s + e, 0) / vus.length : null;
          }));
        }, { image, attendus: [250, 500, 1000].map((d) => d * parMetre) });
      };
      let ecarts;
      for (let i = 0; i < 40; i++) {
        ecarts = await mesurer();
        if (ecarts.flat().every((e) => e !== null && Math.abs(e) <= 1.5)) break;
        await new Promise((r) => setTimeout(r, 150));
      }
      assert.ok(ecarts.flat().every((e) => e !== null && Math.abs(e) <= 1.5), `anneaux déplacés (pixels) : ${JSON.stringify(ecarts)}`);
      console.log(`✓ anneaux de 250, 500 et 1 000 m à leur place : écarts en pixels ${JSON.stringify(ecarts)}`);
    } else {
      await page.locator("[data-gd-terrain]").evaluate((e) => e.scrollTo?.(0, 0));
    }
    // Sans relief au point : les anneaux restent, l'altitude de l'œil n'est pas évaluée ; la saisie suit le point.
    await lire(7.05);
    await oeil.filter({ hasText: m.nonEvaluee }).waitFor();
    assert.equal(await o.locator("[data-gd-observateur-anneaux='3']").count(), 1);
    // Effacer les résultats retire l'observateur avec le point.
    await page.locator("[data-gd-terrain-effacer]").click();
    await o.waitFor({ state: "detached" });
    assert.deepEqual(erreurs, []);
    console.log(`✓ observateur ${langue} ${largeur} px`);
    await contexte.close();
  }
  console.log("Observateur et anneaux de distance : recette verte.");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await navigateur.close();
}
