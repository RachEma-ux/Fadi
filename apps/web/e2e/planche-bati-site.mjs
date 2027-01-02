import { readFileSync } from "node:fs";
// GEO-007 et GEO-034 · Dans une variante, le bâti du contexte qui coupe la limite cadastrale est masqué et compté, puis revient ;
// un pont est posé à la hauteur libre relevée sur la voie franchie, ou en tirets, à plat, quand elle manque. Recette autonome,
// sans compte ni réseau : la vraie Planche dans une page éphémère, GeoData simulé, données fictives en mer.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-bati-site.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    createRoot(document.querySelector("#root")).render(<SandboxPlanche/>);
  ` },
  external: ["node:module"],
  plugins: [{name:"assets", setup(b) { b.onLoad({filter:/.*/}, args => args.suffix === "?url" ? { contents:readFileSync(args.path), loader:"file" } : undefined); }}],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});

const [LAT, LON] = [40, -30], DEGRE = (Math.PI * 6371008.8) / 180;
const g = ([x, y]) => [LON + x / (DEGRE * Math.cos((LAT * Math.PI) / 180)), LAT + y / DEGRE];
const rect = (x, y, l, p) => [[x, y], [x + l, y], [x + l, y + p], [x, y + p], [x, y]].map(g);
const bat = (code, r, height) => ({ code, nom: null, geometrie: { type: "Polygon", coordinates: [r] }, proprietes: { building: "yes", ...(height ? { height } : {}) } });
const voie = (code, pts, proprietes = {}) => ({ code, nom: null, geometrie: { type: "LineString", coordinates: pts.map(g) }, proprietes: { highway: "residential", pont: "non", ...proprietes } });
// Site : carré de 20 m, de (0, 0) à (20, 20). Deux bâtiments le coupent, un le touche, un est dehors.
const BATI = [bat("dehors", rect(40, 0, 8, 8), "6"), bat("cheval", rect(-4, 5, 8, 6), "9"), bat("dedans", rect(8, 8, 4, 4)), bat("mitoyen", rect(20, 5, 6, 6))];
const VOIRIE = [voie("rue", [[-60, -20], [60, -20]], { "maxheight:physical": "4.8" }), voie("pont-connu", [[-30, -35], [-30, -5]], { pont: "oui", bridge: "yes", layer: "1" }),
  voie("chemin", [[-60, 40], [60, 40]]), voie("pont-sans", [[-30, 25], [-30, 55]], { pont: "oui", bridge: "yes", layer: "2", height: "12" })];
const droits = { consultation: "autorise", export: "autorise", tuiles: "autorise" };
const couche = (id, typeGeometrie, proprietesExposees) => ({ id, titre: id, typeGeometrie, raster: null, proprietesExposees,
  emprise: JSON.stringify({ type: "Polygon", coordinates: [[[-30.1, 39.9], [-29.9, 39.9], [-29.9, 40.1], [-30.1, 40.1], [-30.1, 39.9]]] }),
  version: { id: `v-${id}`, libelle: "Essai", licence: "ODbL 1.0", attribution: "© essai", droits, source: { titre: "Essai" }, qualification: { etat: "qualifiee" } } });
const COUCHES = { voirie: VOIRIE, bati: BATI };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280, "fr"], [390, "fr"], [390, "en"]]) {
    const fr = langue === "fr";
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: process.env.CAPTURES ? 2 : 1 });
    const erreurs = [];
    page.on("pageerror", (e) => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>' });
      const fichier = outputFiles.find((f) => f.path.endsWith(path));
      if (fichier) return route.fulfill({ body: fichier.text, contentType: path.endsWith(".css") ? "text/css" : "application/javascript" });
      if (path === "/sites/api/sites") return route.fulfill({ json: { sites: [] } });
      if (path === "/geodata/api/catalogue") return route.fulfill({ json: { suivant: null, couches: [couche("voirie", "ligne", ["highway", "bridge", "pont", "maxheight:physical"]), couche("bati", "polygone", ["building", "height"])] } });
      const id = /^\/geodata\/api\/couches\/(voirie|bati)\/objets-emprise$/.exec(path)?.[1];
      if (id) return route.fulfill({ json: { coucheId: id, versionId: `v-${id}`, titre: id, source: "Essai", libelle: "Essai", licence: "ODbL 1.0", attribution: "© essai", emprise: [0, 0, 0, 0], objets: COUCHES[id] } });
      return route.fulfill({ status: 404, body: "" });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => !!window.fadiPlanche);
    const racine = page.locator("[data-sandbox-planche]"), vue = page.locator("[data-planche-vue]");
    const accord = async (porte, lettre) => { await vue.focus(); await page.keyboard.press("Control+Shift+Space"); await page.keyboard.press(porte); await page.keyboard.press(lettre); };
    const capture = async (nom) => { if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${nom}-${width}-${langue}.png` }); };
    const pas = () => page.evaluate(() => window.fadiPlanche.pas());
    /** Contextes vus : [objet, nombre d'arêtes, hauteurs présentes]. */
    const contextes = () => page.evaluate(() => {
      const m = window.fadiPlanche.modele(), vs = Object.values(m.annotations?.variantes ?? {}), active = vs.find((v) => v.active);
      const cache = (id) => vs.some((v) => (v === active ? v.masques : v.propres).includes(id));
      return Object.values(m.racine.occurrences).filter((o) => o.donnees?.["contexte-site"] && !cache(o.id)).map((o) => {
        const c = m.definitions[o.definition].contenu, valeurs = (x) => (x instanceof Map ? [...x.values()] : Object.values(x));
        return { id: o.id, aretes: valeurs(c.aretes).length, z: [...new Set(valeurs(c.sommets).map((s) => Math.round((s.p?.z ?? s.z ?? s.position?.z) * 100) / 100))].sort((a, b) => a - b) };
      });
    });

    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"][aria-checked="true"]').waitFor({ state: "attached" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
    const lieu = racine.locator("[data-planche-lieu]");
    for (const [champ, valeur] of [["lieu", "Essai en mer"], ["latitude", String(LAT)], ["longitude", String(LON)], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
    await lieu.locator("[data-planche-lieu-enregistrer]").click();
    await page.waitForFunction((l) => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.latitude === l, LAT);
    for (const [champ, valeur] of [["e", "500000"], ["n", "300000"], ["systeme", "EPSG:26191"], ["rotation", "0"]]) await racine.locator(`[data-planche-point-de-base-champ="${champ}"]`).fill(valeur);
    await racine.locator("[data-planche-point-de-base-enregistrer]").click();
    await page.waitForFunction(() => window.fadiPlanche.modele().annotations.reglages.pointDeBase?.systeme === "EPSG:26191");

    // Ponts : comptés avant la pose, la hauteur connue venant de la seule voie franchie.
    await accord("Shift+T", "Shift+W");
    const contexte = page.locator('[data-planche-c3="contexte-emplacement"]');
    await contexte.locator("[data-c3-cote]").fill("120");
    await contexte.locator("[data-c3-chercher]").click();
    await contexte.locator("[data-c3-lire]:enabled").click();
    await contexte.locator("[data-c3-ponts]").waitFor();
    assert.deepEqual([await contexte.locator("[data-c3-ponts]").innerText(), await contexte.locator("[data-c3-ponts-connus]").innerText(), await contexte.locator("[data-c3-ponts-non-evalues]").innerText()], ["2", "1", "1"]);
    await contexte.getByText(fr ? "Sans hauteur connue, le pont est tracé en tirets, à plat." : "Without a known height, the bridge is drawn dashed, flat on the ground.").waitFor();
    assert.ok(await contexte.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await contexte.locator("[data-c3-ponts]").scrollIntoViewIfNeeded();
    await capture("1-ponts");
    await contexte.locator("button.est-principal").click();
    await contexte.getByRole("status").waitFor();
    const [depart] = await contextes();
    assert.deepEqual(depart.z, [0, 4.8, 6, 9], "pont à 4,80 m, bâtiments à 6 et 9 m, rien à 12 m");

    // Limite cadastrale du site d'essai.
    await accord("Shift+T", "Shift+B");
    const limite = page.locator('[data-planche-c3="limite-coordonnees"]');
    for (const [i, [x, y]] of [[0, 0], [20, 0], [20, 20], [0, 20]].entries()) {
      if (i > 0) await limite.locator("table + button").click();
      await limite.locator("tbody tr").nth(i).locator("input").nth(0).fill(String(500000 + x));
      await limite.locator("tbody tr").nth(i).locator("input").nth(1).fill(String(300000 + y));
    }
    await limite.locator(".est-principal").click();
    await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.occurrences).some((o) => o.donnees?.["limite-cadastrale"]));

    // Base : la section dit que rien n'est masqué et n'offre pas de masquer.
    await accord("Shift+B", "Shift+V");
    const site = page.locator("[data-planche-bati-site]"), resume = site.locator("[data-planche-bati-site-resume]");
    await site.waitFor();
    assert.equal(await resume.innerText(), fr ? "4 bâtiments, aucun masqué" : "4 buildings, none hidden");
    assert.equal(await site.evaluate((el) => el.open), false, "section pliée");
    await site.locator("summary").click();
    assert.equal(await site.locator("button").count(), 0);

    // Variante A : deux bâtiments coupent le site ; le mitoyen et le voisin restent.
    await page.locator("[data-planche-variantes-nouvelle]").click();
    await page.locator('[data-planche-variante-active]').waitFor();
    assert.equal(await resume.innerText(), fr ? "2 bâtiments coupent le site" : "2 buildings cut the site");
    await site.locator("summary").scrollIntoViewIfNeeded();
    await capture("2-variante-avant");
    const avant = await pas();
    await site.locator("[data-planche-bati-site-masquer]").click();
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, avant);
    assert.equal(await resume.innerText(), fr ? "2 bâtiments masqués dans A" : "2 buildings hidden in A");
    const [masque, ...autres] = await contextes();
    assert.equal(autres.length, 0);
    // Volume filaire de 9 m (12 arêtes) et emprise seule (4) en moins ; les ponts et la voirie restent.
    assert.deepEqual([depart.aretes - masque.aretes, masque.z], [16, [0, 4.8, 6]]);
    assert.equal(await page.locator("[data-planche-variante-propres]").innerText(), "0", "la copie du contexte n'est pas un objet propre");
    assert.ok(await site.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await site.locator("[data-planche-bati-site-reafficher]").scrollIntoViewIfNeeded();
    await capture("3-variante-masque");

    // Annuler, rétablir : un seul pas.
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant);
    assert.deepEqual(await contextes(), [depart]);
    await page.keyboard.press("Control+y");
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, avant);

    // Retour au départ : tout est revenu, à l'identique ; la variante garde son masquage.
    await page.locator('[data-planche-variante-radio="base"]').click();
    await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().annotations.variantes).some((v) => v.active));
    assert.deepEqual(await contextes(), [depart]);
    assert.equal(await resume.innerText(), fr ? "4 bâtiments, aucun masqué" : "4 buildings, none hidden");
    await capture("4-base");
    await page.locator('input[data-planche-variante-radio]:not([data-planche-variante-radio="base"])').click();
    await site.locator("[data-planche-bati-site-reafficher]").waitFor();

    // Retenir : l'aperçu dit que le bâti masqué revient, et il revient.
    await page.locator("[data-planche-variantes-retenir]").click();
    assert.equal(await page.locator("[data-planche-variantes-bati-revenu]").innerText(), fr ? "2 bâtiments du site masqués reviennent." : "2 hidden buildings of the site come back.");
    await page.locator("[data-planche-variantes-annuler]").click();

    // Réafficher dans la variante.
    await site.locator("[data-planche-bati-site-reafficher]").click();
    await site.locator("[data-planche-bati-site-masquer]").waitFor();
    assert.deepEqual(await contextes(), [depart]);
    assert.deepEqual(erreurs, []);
    console.log(width, langue, "bâti du site masqué, compté, revenu ; ponts à leur hauteur OK");
    await page.close();
  }
} finally { await browser.close(); }
