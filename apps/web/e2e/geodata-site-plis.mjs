// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/geodata-site-plis.mjs
// « Que sait-on d'ici ? » en sections pliables (GeoData), sur un hôte de recette avec des lectures simulées fictives :
// tout est plié à l'ouverture, chaque section garde une ligne de résumé (« Non évalué » d'abord, sinon la valeur clé),
// bouton de 44 px au moins avec aria-expanded, saisie gardée au repli, erreur dite dans le résumé et saut vers le champ
// qui ouvre la section, sections ouvertes gardées à la relecture, tout ouvert à l'impression. FR/EN, 1 280 et 390 px.
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const captures = process.env.GEODATA_CAPTURES ?? null;
if (captures) mkdirSync(captures, { recursive: true });
const L = {
  fr: {
    cellule: "955 m × 1,11 km",
    population: "1\u202f234 habitants par cellule",
    titres: ["Territoires", "Indicateurs", "Équipements à 500 m", "Prix publiés", "Grilles", "Altitude", "Parcelle, urbanisme, foncier, risques", "Occupation du sol", "Population estimée", "Bruit", "Risques", "Rose des vents", "Température", "Lire un autre lieu"],
    nonEvalue: /^Non évalué : \p{Ll}/u, ensembleVide: "2 rubriques évaluées sur 13", ensemble: "7 rubriques évaluées sur 13",
    terrainVide: "Non évalué : terrain indisponible à cet endroit", unitesVide: "Non évalué : aucune unité du découpage en base à cet endroit",
    altitude: "1\u202f234,6 m", nombresServices: ["1\u202f000", "85 m", "250"], lieuSaisi: "Coordonnées saisies",
    grilles: "3 grilles · 1 hors emprise · 1 sans donnée · Source provisoire", provisoire: "Source provisoire",
    lieu: "Par longitude et latitude, sans souris", erreur: "Erreur · Longitude −180 à 180 et latitude −90 à 90, en degrés décimaux.",
    unites: "Commune fictive · 2 territoires", services: "1\u202f250 points lus dans 2 couches", terrain: "1\u202f234,6 m", indicateurs: "Commune fictive · 1 indicateur",
  },
  en: {
    cellule: "955 m × 1.11 km",
    population: "1,234 inhabitants per cell",
    titres: ["Territories", "Indicators", "Facilities within 500 m", "Published prices", "Grids", "Elevation", "Parcel, planning, land, risks", "Land cover", "Estimated population", "Noise", "Hazards", "Wind rose", "Temperature", "Read another place"],
    nonEvalue: /^Not evaluated: \p{Ll}/u, ensembleVide: "2 sections evaluated out of 13", ensemble: "7 sections evaluated out of 13",
    terrainVide: "Not evaluated: terrain unavailable at this location", unitesVide: "Not evaluated: no unit of the territorial division in the database at this location",
    altitude: "1,234.6 m", nombresServices: ["1,000", "85 m", "250"], lieuSaisi: "Entered coordinates",
    grilles: "3 grids · 1 outside coverage · 1 without data · Provisional source", provisoire: "Provisional source",
    lieu: "By longitude and latitude, without a mouse", erreur: "Error · Longitude −180 to 180 and latitude −90 to 90, in decimal degrees.",
    unites: "Commune fictive · 2 territories", services: "1,250 points read in 2 layers", terrain: "1,234.6 m", indicateurs: "Commune fictive · 1 indicator",
  },
};

const serveur = await createServer({ appType: "custom", root: fileURLToPath(new URL("../", import.meta.url)), configFile: false,
  esbuild: { jsx: "automatic" }, server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/geodata-site-plis-hote.tsx"] } });
await serveur.listen();
const origine = serveur.resolvedUrls.local[0];
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [lang, largeur] of [["fr", 1280], ["en", 390], ["fr", 390], ["en", 1280]]) {
    const T = L[lang];
    const page = await navigateur.newPage({ viewport: { width: largeur, height: largeur === 390 ? 844 : 900 }, deviceScaleFactor: 2, ...(largeur === 390 ? { isMobile: true, hasTouch: true } : {}) });
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.route(origine + "site", (r) => r.fulfill({ contentType: "text/html", body:
      `<!doctype html><html lang="${lang}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/geodata-site-plis-hote.tsx"></script></body></html>` }));
    // Environnement et population : lecture simulée, valeurs fictives.
    const source = { periode: "2020", attribution: "Attribution fictive", licence: "Licence fictive", precision: null, celluleM: [954.6, 1109] };
    const manque = (piece) => ({ etat: "non-evaluee", motif: null, pieces: [piece] });
    await page.route("**/geodata/api/contexte-point", (r) => r.fulfill({ json: {
      occupationSol: { etat: "evaluee", valeur: { code: 40, libelle: "Cultures" }, source }, population: { etat: "evaluee", valeur: { habitants: 1234.4 }, source },
      bruit: manque("Mesures acoustiques datées, durée, récepteur, étalonnage et droits à qualifier."), risques: manque("Aléa"), roseDesVents: manque("Directions"), temperature: manque("Relevés"),
    } }));
    await page.goto(origine + "site");
    const plis = page.locator("[data-gd-pli]");
    await page.locator('[data-gd-contexte-point="ok"]').waitFor();
    const bouton = (id) => page.locator(`[data-gd-pli-bouton="${id}"]`);
    const resume = async (id) => (await page.locator(`[data-gd-pli-resume="${id}"]`).innerText()).trim();
    const attendreResume = (id, texte) => page.waitForFunction(([i, t]) => document.querySelector(`[data-gd-pli-resume="${i}"]`)?.textContent?.trim() === t, [id, texte]);
    // Capture du volet entier (déroulé le temps de la capture), pour le visa.
    const capturer = async (nom) => {
      if (!captures) return;
      await page.evaluate(() => { const v = document.querySelector(".gd-volet"); v.dataset.capture = v.getAttribute("style") ?? ""; v.setAttribute("style", "position:static;max-height:none;overflow:visible;max-width:none;flex:none;width:min(100%,400px)"); v.parentElement.style.height = "auto"; v.parentElement.style.overflow = "visible"; document.activeElement?.blur?.(); });
      await page.locator(".gd-volet").screenshot({ path: join(captures, `${nom}-${lang}-${largeur}.png`) });
      await page.evaluate(() => { const v = document.querySelector(".gd-volet"); v.setAttribute("style", v.dataset.capture); delete v.dataset.capture; v.parentElement.style.height = "100vh"; v.parentElement.style.overflow = ""; });
    };

    // Tout est plié à l'ouverture ; chaque section a son titre et une ligne de résumé.
    if (lang === "en") await attendreResume("terrain", T.terrainVide);
    assert.equal(await plis.count(), 14);
    await attendreResume("contexte-population", T.population);
    const titres = await page.locator("[data-gd-pli] .gd-pli-titre").allInnerTexts();
    assert.deepEqual(titres.map((t) => t.trim()), T.titres);
    for (const b of await page.locator(".gd-pli-bouton").all()) {
      assert.equal(await b.getAttribute("aria-expanded"), "false");
      const h = (await b.boundingBox()).height;
      assert.ok(h >= 44, `cible de 44 px au moins : ${h}`);
      assert.equal(await b.locator('svg[data-tabler="chevron-right"]').count(), 1, "chevron de la bibliothèque d'icônes");
    }
    assert.equal(await page.locator(".gd-pli-corps:visible").count(), 0, "corps cachés quand plié");
    // Les 7 rubriques non évaluées se lisent « Non évalué : motif » (motif en minuscule), Territoires et Altitude compris.
    for (const id of ["unites", "indicateurs", "services", "prix", "grilles", "terrain", "parcelle"]) assert.match(await resume(id), T.nonEvalue, id);
    assert.equal(await resume("unites"), T.unitesVide);
    assert.equal(await resume("terrain"), T.terrainVide);
    assert.equal((await page.locator("[data-gd-site-ensemble]").innerText()).trim(), T.ensembleVide);
    assert.equal(await resume("lieu"), T.lieu);
    await capturer("site-plis-plie");

    // Ouvrir une rubrique : aria-expanded, corps visible avec son motif ; le reste reste plié.
    await bouton("terrain").click();
    assert.equal(await bouton("terrain").getAttribute("aria-expanded"), "true");
    await page.locator('[data-gd-site-rubrique="terrain"] [data-gd-site-motif="terrain-indisponible"]').waitFor();
    assert.equal(await page.locator('[data-gd-pli-resume="terrain"]').isVisible(), false, "ouverte, la section ne redit pas son résumé");
    assert.equal(await page.locator(".gd-pli-corps:visible").count(), 1);
    await capturer("site-plis-altitude");
    // La population ouverte dit sa cellule et sa source ; le bruit dit ce qui manque.
    for (const id of ["contexte-population", "contexte-bruit"]) await bouton(id).click();
    assert.equal(await page.locator("[data-gd-contexte-pieces]:visible").count(), 1);
    await page.locator(`[data-gd-contexte="population"] dd`, { hasText: T.cellule }).waitFor();
    await capturer("site-plis-contexte");
    for (const id of ["contexte-population", "contexte-bruit"]) await bouton(id).click();

    // Saisie gardée au repli : la longitude tapée revient à la réouverture.
    await bouton("lieu").click();
    await page.locator("[data-gd-site-lon]").fill("abc");
    await bouton("lieu").click();
    assert.equal(await page.locator("[data-gd-site-lon]").isVisible(), false);
    await bouton("lieu").click();
    assert.equal(await page.locator("[data-gd-site-lon]").inputValue(), "abc", "saisie gardée au repli");

    // Erreur : dite dans le résumé (ton erreur), le champ en cause reçoit le focus ; pliée, la section la dit toujours.
    await page.locator("[data-gd-site-lat]").fill("2");
    await page.locator("[data-gd-site-coordonnees] button[type=submit]").click();
    await attendreResume("lieu", T.erreur);
    assert.equal(await page.locator('[data-gd-pli-resume="lieu"]').getAttribute("data-ton"), "erreur");
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-gd-site-lon")), true, "saut vers le champ en cause");
    assert.equal(await page.locator("[data-gd-site-lon]").getAttribute("aria-invalid"), "true");
    assert.equal(await page.locator("[data-gd-site-lat]").getAttribute("aria-invalid"), null, "la latitude juste n'est pas marquée");
    await bouton("lieu").click();
    assert.equal(await resume("lieu"), T.erreur, "pliée, la section dit l'erreur");
    await capturer("site-plis-erreur");
    // Le saut vers le champ rouvre la section pliée : nouvel envoi par Entrée depuis la latitude, puis la section revient.
    await bouton("lieu").click();
    await page.locator("[data-gd-site-lat]").fill("95");
    await page.locator("[data-gd-site-lon]").fill("4");
    await bouton("lieu").click();
    await page.evaluate(() => document.querySelector("[data-gd-site-coordonnees]").requestSubmit());
    await page.locator('[data-gd-pli="lieu"][data-gd-pli-ouvert="oui"]').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-gd-site-lat")), true, "le champ en cause est la latitude");
    // Une latitude fausse ne marque que la latitude.
    assert.equal(await page.locator("[data-gd-site-lat]").getAttribute("aria-invalid"), "true");
    assert.equal(await page.locator("[data-gd-site-lon]").getAttribute("aria-invalid"), null, "la longitude juste n'est pas marquée");

    // Lecture valide : résumés évalués (valeur clé, compte accordé, nombres de la langue) ; Altitude reste ouverte.
    await page.locator("[data-gd-site-lat]").fill("3");
    await page.locator("[data-gd-site-coordonnees] button[type=submit]").click();
    await attendreResume("unites", T.unites);
    assert.equal(await resume("services"), T.services);
    assert.equal(await resume("terrain"), T.terrain);
    assert.equal(await resume("indicateurs"), T.indicateurs);
    // Grilles pliées : deux motifs distincts, et la source provisoire se voit sans ouvrir la section.
    assert.equal(await resume("grilles"), T.grilles);
    assert.equal(await bouton("grilles").getAttribute("aria-expanded"), "false");
    assert.equal((await page.locator('[data-gd-pli-resume="grilles"] [data-gd-pli-alerte]').innerText()).trim(), T.provisoire);
    assert.ok(await page.locator('[data-gd-pli-resume="grilles"] [data-gd-pli-alerte]').isVisible());
    assert.equal(await page.locator('[data-gd-site-rubrique="grilles"] [data-gd-site-motif="hors-emprise"]').count(), 1);
    assert.equal(await page.locator('[data-gd-site-rubrique="grilles"] [data-gd-site-motif="sans-donnee"]').count(), 1);
    // Lieu saisi au clavier : son libellé est un texte de l'interface, traduit.
    assert.equal((await page.locator("[data-gd-site-lieu-libelle]").innerText()).trim(), T.lieuSaisi);
    assert.match(await resume("prix"), T.nonEvalue);
    assert.equal(await resume("lieu"), T.lieu, "l'erreur corrigée quitte le résumé");
    assert.equal((await page.locator("[data-gd-site-ensemble]").innerText()).trim(), T.ensemble);
    assert.equal(await bouton("terrain").getAttribute("aria-expanded"), "true", "sections ouvertes gardées à la relecture");
    assert.equal(await page.locator('[data-gd-site-rubrique="unites"]').getAttribute("data-gd-site-etat"), "evaluee");
    // Corps des rubriques évaluées : nombres écrits à la française, passés à l'anglaise par le traducteur comme les résumés.
    await page.waitForFunction((v) => document.querySelector("[data-gd-site-altitude]")?.textContent?.trim() === v, T.altitude);
    const nombres = await page.locator('[data-gd-site-rubrique="services"] [data-gd-site-nombre]').allTextContents();
    assert.deepEqual(nombres.map((n) => n.trim()), T.nombresServices);
    await capturer("site-plis-evalue");

    // Accessibilité du volet (sections pliées et ouvertes mêlées) : aucune violation WCAG 2.2 AA.
    await page.addScriptTag({ path: AXE });
    const violations = await page.evaluate(async () => (await window.axe.run(document.querySelector("[data-gd-site]"),
      { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations.map((v) => `${v.id}:${v.impact}`));
    assert.deepEqual(violations, []);

    // Impression : toutes les sections s'ouvrent.
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".gd-pli-corps:visible").count(), 14, "tout est ouvert à l'impression");
    await page.emulateMedia({ media: "screen" });

    assert.deepEqual(erreurs, []);
    await page.close();
    console.log(`GeoData · « Que sait-on d'ici ? » en sections pliables vérifié (${lang}, ${largeur} px).`);
  }
} finally {
  await navigateur.close();
  await serveur.close();
}
