import { readFileSync, mkdirSync } from "node:fs";
// X-360 · Autour du bâtiment (maquette visée le 25.12.2026) : la présentation publiée peut montrer les bâtiments voisins
// en volume ; deux versions composées à la publication (avec, sans abords), crédits tels que déclarés (absent = « non
// déclarée »), accord du propriétaire jamais donné par défaut et retirable sur un lien envoyé, crédits lisibles à 390 dans
// le lecteur. Recette autonome, sans compte ni réseau : la vraie Planche et la vraie page de lecture sont montées dans une
// page éphémère ; GeoData et le serveur des présentations sont simulés par routes interceptées.
// Coordonnées SYNTHÉTIQUES (près de 0° N 0° E) : aucune position réelle.
// CHROMIUM_PATH=/opt/pw-browsers/chromium OUT=/tmp/x360 node apps/web/e2e/planche-abords-presentation.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const OUT = process.env.OUT ?? "atelier-captures/planche-abords-presentation";
mkdirSync(OUT, { recursive: true });
const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { MemoryRouter, Route, Routes } from "react-router-dom";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import { PagePresentation } from "./modules/sandbox/presentation/PagePresentation";
    import "./modules/sandbox/sandbox.css";
    import { enregistrerBrouillon } from "./modules/sandbox/planche/brouillon";
    import { poserTerrainSite } from "@parcours/sandbox-planche-model";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    // Planche au terrain seul (synthétique) : le dessin en cours sans son contexte, rangé comme brouillon puis relu.
    window.essaiTerrainSeul = async () => {
      const m = structuredClone(window.fadiPlanche.modele());
      for (const [id, o] of Object.entries(m.racine.occurrences)) if (o.donnees?.["contexte-site"]) delete m.racine.occurrences[id];
      const a = { x: -50, y: -50, z: -1 }, b = { x: 50, y: -50, z: -1 }, c = { x: 50, y: 50, z: -1 }, d = { x: -50, y: 50, z: -1 };
      await enregistrerBrouillon(poserTerrainSite(m, [[[a, b, c]], [[a, c, d]]], {
        produit: "MNT", largeur: 100, profondeur: 100, pas: 100, zero: 0, referenceVerticale: "Essai", systemeVertical: "Essai",
        sources: [{ versionId: "t", titre: "MNT d'essai", licence: "CC BY 4.0", referenceVerticale: { statut: "declaree", libelle: "Essai" } }],
        points: 4, lacunes: 0, triangles: 2, charge: "2026-12-25",
      }, "Terrain").modele);
    };
    const lien = location.pathname.startsWith("/presentation/");
    createRoot(document.querySelector("#root")).render(lien
      ? <MemoryRouter initialEntries={[location.pathname]}><Routes><Route path="/presentation/:jeton" element={<PagePresentation/>}/></Routes></MemoryRouter>
      : <SandboxPlanche/>);
  ` },
  external: ["node:module"],
  loader: { ".svg": "dataurl" },
  plugins: [{ name: "assets", setup(b) { b.onLoad({ filter: /.*/ }, (args) => (args.suffix === "?url" ? { contents: readFileSync(args.path), loader: "file" } : undefined)); } }],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
// Les calculs hors du fil de l'écran (scènes, lumière des pièces) tournent pour de vrai, chacun dans son travailleur.
const TRAVAILLEURS = new Map(await Promise.all(["scene-presentation.worker.ts", "lumiere-scene.worker.ts"].map(async (nom) => {
  const r = await build({ entryPoints: [fileURLToPath(new URL(`../src/modules/sandbox/planche/${nom}`, import.meta.url))], external: ["node:module"], format: "esm", bundle: true, write: false, define: { "process.env.NODE_ENV": '"production"' } });
  return [`/${nom}`, r.outputFiles[0].text];
})));

const LAT = 0.1052, LON = 0.1052;
const empriseCouche = JSON.stringify({ type: "Polygon", coordinates: [[[0.1, 0.1], [0.11, 0.1], [0.11, 0.11], [0.1, 0.11], [0.1, 0.1]]] });
const droits = { consultation: "autorise", export: "autorise", tuiles: "autorise" };
const version = (id, x = {}) => ({ id, libelle: "Base d'essai", licence: "ODbL 1.0", attribution: "© contributeurs d'essai", droits, source: { titre: "Voirie d'essai" }, ...x });
const CATALOGUE = { suivant: null, couches: [
  { id: "c-voirie", titre: "Voirie d'essai", typeGeometrie: "ligne", raster: null, emprise: empriseCouche, proprietesExposees: ["code", "highway"], version: version("v-voirie", { qualification: { etat: "qualifiee" } }) },
  { id: "c-bati-q", titre: "Bâti d'essai", typeGeometrie: "polygone", raster: null, emprise: empriseCouche, proprietesExposees: ["code", "building", "height", "building:levels"],
    version: version("v-bati-q", { licence: "ODbL 1.0", attribution: null, qualification: { etat: "qualifiee" } }) },
] };
const OBJETS = [{ code: "way/1", nom: null, geometrie: { type: "LineString", coordinates: [[LON - 0.0004, LAT - 0.0002], [LON + 0.0004, LAT - 0.0002]] }, proprietes: { highway: "residential" } }];
const P = (pts) => ({ type: "Polygon", coordinates: [[...pts, pts[0]]] });
// Un voisin avec sa hauteur en mètres (volume), un sans hauteur (emprise au sol, jamais supposée).
const OBJETS_BATI = [
  { code: "way/10", nom: null, geometrie: P([[LON + 0.0002, LAT], [LON + 0.0003, LAT], [LON + 0.0003, LAT + 0.0001], [LON + 0.0002, LAT + 0.0001]]), proprietes: { building: "yes", height: "9" } },
  { code: "way/11", nom: null, geometrie: P([[LON - 0.0003, LAT], [LON - 0.0002, LAT], [LON - 0.0002, LAT + 0.0001]]), proprietes: { building: "house" } },
];
const JETON = "x".repeat(32);

/** Chunk JSON d'une scène .glb (base64), lu sans bibliothèque. */
function jsonGlb(b64) {
  const o = Buffer.from(b64, "base64");
  const longueur = o.readUInt32LE(12);
  return JSON.parse(o.subarray(20, 20 + longueur).toString("utf8"));
}
const noeuds = (b64) => jsonGlb(b64).nodes ?? [];
const lumieres = (b64) => jsonGlb(b64).scenes?.[0]?.extras?.fadi ?? {};
const marques = (b64) => noeuds(b64).filter((n) => n.extras?.fadi?.abords === true || n.extras?.situe === true).length;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280, "fr"], [390, "en"], [1280, "en"], [390, "fr"]]) {
    const fr = langue === "fr";
    // Le dessin se prépare à 1280 ; la largeur visée (390 ou 1280) vaut pour le panneau et le lecteur.
    const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, deviceScaleFactor: 2 });
    const erreurs = [];
    page.on("pageerror", (e) => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    let publie = null, accordDemande = null, accordLigne = false;
    const ligne = () => ({ jeton: JETON, nom: "Essai", creeLe: "2026-12-25T12:00:00.000Z", echeance: null, revoqueLe: null, taille: 1, audience: "moi", audienceReprise: false, dansProjet: false, abords: { accord: accordLigne } });
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path === "/" || path.startsWith("/presentation/x")) return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>' });
      const fichier = outputFiles.find((f) => f.path.endsWith(path));
      if (fichier) return route.fulfill({ body: fichier.text, contentType: path.endsWith(".css") ? "text/css" : "application/javascript" });
      if (TRAVAILLEURS.has(path)) return route.fulfill({ body: TRAVAILLEURS.get(path), contentType: "application/javascript" });
      if (path.startsWith("/hors-ligne/")) return route.fulfill({ body: "", contentType: path.endsWith(".css") ? "text/css" : "application/javascript" });
      if (path === "/sites/api/sites") return route.fulfill({ json: { sites: [] } });
      if (path === "/geodata/api/catalogue") return route.fulfill({ json: CATALOGUE });
      if (path === "/geodata/api/couches/c-voirie/objets-emprise") return route.fulfill({ json: { coucheId: "c-voirie", versionId: "v-voirie", titre: "Voirie d'essai", source: "Voirie d'essai", libelle: "Base d'essai", licence: "ODbL 1.0", attribution: "© contributeurs d'essai", emprise: [0, 0, 0, 0], objets: OBJETS } });
      if (path === "/geodata/api/couches/c-bati-q/objets-emprise") return route.fulfill({ json: { coucheId: "c-bati-q", versionId: "v-bati-q", titre: "Bâti d'essai", source: "Bâti d'essai", libelle: "Base d'essai", licence: "ODbL 1.0", attribution: null, emprise: [0, 0, 0, 0], objets: OBJETS_BATI } });
      if (path === "/sandbox/presentations" && route.request().method() === "GET") return route.fulfill({ json: { presentations: publie ? [ligne()] : [], organisations: 0 } });
      if (path === "/sandbox/presentations" && route.request().method() === "POST") {
        publie = JSON.parse(route.request().postData()).publication;
        return route.fulfill({ status: 201, json: { presentation: ligne() } });
      }
      if (path === `/sandbox/presentations/${JETON}/abords`) {
        accordDemande = JSON.parse(route.request().postData()).accord;
        accordLigne = accordDemande;
        return route.fulfill({ json: { presentation: ligne() } });
      }
      if (path === `/presentation/api/${JETON}`) return route.fulfill({ json: { nom: "Essai", creeLe: "2026-12-25T12:00:00.000Z", publication: { ...publie, abords: { aucunSitue: false, sans: null, credits: publie.abords.credits, accord: true } } } });
      return route.fulfill({ status: 404, body: "" });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => !!window.fadiPlanche);
    const racine = page.locator("[data-sandbox-planche]");
    const vue = page.locator("[data-planche-vue]");
    const porte = async (maj, lettre) => {
      await vue.focus();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press(maj);
      await page.keyboard.press(lettre);
    };

    // Emplacement synthétique, puis un sol de 6 × 4 m devenu local, plan de vol accepté.
    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"][aria-checked="true"]').waitFor({ state: "attached" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
    const lieu = racine.locator("[data-planche-lieu]");
    for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", fr ? "0,1052" : "0.1052"], ["longitude", fr ? "0,1052" : "0.1052"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
    await lieu.locator("[data-planche-lieu-enregistrer]").click();
    await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.nord === 0);

    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("r");
    const boite = await page.locator("[data-planche-vue] canvas").first().boundingBox();
    const cx = boite.x + boite.width * 0.45, cy = boite.y + boite.height * 0.55;
    await page.mouse.move(cx, cy, { steps: 4 });
    await page.mouse.click(cx, cy);
    await page.mouse.move(cx + 40, cy + 20, { steps: 4 });
    await page.keyboard.type("6;4");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1).catch(async (e) => { await page.screenshot({ path: `${OUT}/echec-${langue}-${width}.png` }); throw e; });
    await page.keyboard.press("Space");
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Control+Shift+D");
    await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
    await porte("Shift+M", "f");
    await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length > 0);
    await page.locator("[data-planche-panneau='plan-de-vol'] [data-planche-commande='accepter-plan-de-vol']").click();
    await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) > 0);

    // Contexte : voirie et bâti qualifié posés (porte Site, Maj+W).
    await porte("Shift+T", "Shift+W");
    const c3 = page.locator('[data-planche-c3="contexte-emplacement"]');
    await c3.waitFor();
    await c3.locator("[data-c3-cote]").fill("200");
    await c3.locator("[data-c3-chercher]").click();
    await c3.locator("[data-c3-couche-bati]").selectOption("c-bati-q");
    await c3.locator("[data-c3-lire]").click();
    await c3.locator('[data-c3-bati="evalue"]').waitFor();
    await c3.locator("button.est-principal").click();
    await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.occurrences).some((x) => x.donnees?.["contexte-site"]?.bati?.batiments?.every((b) => b.anneaux)));
    const modeleAvant = await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));

    await page.setViewportSize({ width, height: 844 });
    await page.waitForTimeout(500);
    // Publier (Maj+M, U) : « Autour du bâtiment » pliée, résumé d'une ligne, accord non donné.
    await porte("Shift+M", "u");
    const pub = page.locator("[data-planche-panneau='publication']");
    const section = pub.locator("[data-section-pliable='publication-abords']");
    await section.waitFor();
    assert.equal(await section.evaluate((d) => d.open), false, "pliée par défaut");
    const resume = (await section.locator("summary").innerText()).replace(/\s+/g, " ");
    assert.ok(resume.includes(fr ? "Non montré sur le lien · Voisins : 1 en volume, 1 au sol" : "Not shown on the link · Neighbours: 1 in volume, 1 on the ground"), resume);
    await section.locator("summary").click();
    await pub.locator("[data-planche-abords-allegee='pret']").waitFor({ timeout: 60000 });
    const lignes = await pub.locator("[data-planche-abords-allegee-ligne]").allInnerTexts();
    assert.equal(lignes.length, 2, "allégée sur deux lignes");
    assert.match(lignes[0], fr ? /^avec les abords : \d+ triangles sur 30\s000 · / : /^with surroundings: \d+ triangles of 30,000 · /);
    assert.match(lignes[1], fr ? /^sans : \d+ triangles · / : /^without: \d+ triangles · /);
    assert.equal(await pub.locator("[data-planche-abords-hors-budget]").count(), 0);
    assert.equal((await pub.locator("[data-planche-abords-credits] li").allInnerTexts()).join("|"), fr ? "Bâti : Bâti d'essai · ODbL 1.0 · attribution non déclarée" : "Buildings: Bâti d'essai · ODbL 1.0 · attribution not declared");
    assert.equal(await pub.locator("[data-planche-abords-case='accord'] input").isChecked(), false, "accord jamais donné par défaut");
    for (const c of ["voisins", "accord"]) assert.ok((await pub.locator(`[data-planche-abords-case='${c}']`).boundingBox()).height >= 44, `cible 44 px : ${c}`);
    assert.ok(await pub.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "rien ne déborde");
    await section.screenshot({ path: `${OUT}/X360-${langue}-${width}-section.png` });

    // Publication : deux versions ; « avec » marque la racine des voisins, « sans » ne porte aucun objet situé.
    await pub.locator("[data-planche-commande='envoyer-publication']").click();
    await page.waitForFunction(() => document.querySelector("[data-planche-publication-item]"));
    assert.ok(publie, "publication envoyée");
    assert.equal(publie.abords.aucunSitue, false);
    assert.equal(publie.abords.accord, false);
    assert.deepEqual(publie.abords.credits, [{ role: "bati", titre: "Bâti d'essai", licence: "ODbL 1.0", attribution: null }]);
    assert.ok(marques(publie.scenes.complete) > 0, "racine des abords marquée");
    assert.equal(marques(publie.abords.sans.complete), 0);
    assert.equal(marques(publie.abords.sans.allegee), 0);
    // Lumière des pièces : celle du jour avec les abords ; sans eux, un ciel uniforme, à la place que le serveur relit.
    for (const v of ["complete", "allegee"]) {
      const avec = lumieres(publie.scenes[v]), sans = lumieres(publie.abords.sans[v]);
      assert.ok(avec.lumiere && avec.lumiere.cle !== "ciel-uniforme", `${v} : lumière du jour avec les abords`);
      assert.equal(sans.lumiere, undefined, `${v} : aucune lumière du lieu dans la version sans abords`);
      assert.ok(sans.lumiereSansPosition, `${v} : ciel uniforme dans la version sans abords`);
    }
    assert.equal(await page.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), modeleAvant, "la Planche n'est pas modifiée");

    // Lien envoyé : l'accord se donne puis se retire depuis la ligne.
    const publiees = pub.locator("[data-section-pliable='publication-publiees']");
    if (!(await publiees.evaluate((d) => d.open))) await publiees.locator("summary").click();
    await pub.locator("[data-planche-publication-abords-ligne='cache']").waitFor();
    await pub.locator("[data-planche-publication-abords-accord='montrer']").click();
    // Accord gardé : la ligne ne dit « site montré » que si le serveur le montre (champ « montre »), jamais sur l'accord seul.
    await pub.locator("[data-planche-publication-abords-ligne='accord']").waitFor();
    assert.equal(accordDemande, true);
    assert.equal(await pub.locator("[data-planche-publication-abords-ligne='montre']").count(), 0, "accord seul : jamais « site montré »");
    await pub.locator("[data-planche-publication-abords-accord='retirer']").click();
    await pub.locator("[data-planche-publication-abords-ligne='cache']").waitFor();
    assert.equal(accordDemande, false);
    await pub.screenshot({ path: `${OUT}/X360-${langue}-${width}-publiee.png` });
    assert.deepEqual(erreurs, []);

    // Terrain seul : décoché ou sans accord, le fichier part sous un ciel uniforme, sans le soleil du lieu. Panneau fermé, le
    // raccourci publie la même chose que le panneau : les deux versions, sans accord.
    if (width === 1280 && fr) {
      const lien = publie;
      await page.evaluate(() => window.essaiTerrainSeul());
      await page.goto("http://localhost/");
      await page.waitForFunction(() => Object.values(window.fadiPlanche?.modele().racine.occurrences ?? {}).some((x) => x.donnees?.["terrain-site"]));
      publie = null;
      await porte("Shift+M", "Shift+U");
      await page.waitForFunction(() => document.querySelector("[data-planche-publication-item]"));
      assert.equal(publie.abords.aucunSitue, false, "raccourci : le terrain part, avec sa version sans abords");
      assert.equal(publie.abords.accord, false, "raccourci : aucun accord");
      assert.ok(publie.soleil, "lien : soleil du lieu dans la version de l'auteur");

      await section.waitFor();
      await section.evaluate((d) => { d.open = true; });
      const sortie = pub.locator("[data-section-pliable='publication-sortie']");
      await sortie.evaluate((d) => { d.open = true; });
      await pub.locator("[data-planche-publication-sortie='fichier']").click();
      const fichier = async () => {
        const [t] = await Promise.all([page.waitForEvent("download"), pub.locator("[data-planche-commande='envoyer-publication']").click()]);
        const html = readFileSync(await t.path(), "utf8");
        return JSON.parse(html.match(/<script type="application\/json" id="fadi-publication">(.*?)<\/script>/s)[1]);
      };
      const caseDe = (c) => pub.locator(`[data-planche-abords-case='${c}'] input`);
      for (const coche of [true, false]) {
        await caseDe("terrain").setChecked(coche);
        const f = await fichier();
        assert.equal(f.soleil, null, `terrain ${coche ? "coché" : "décoché"}, sans accord : aucun soleil du lieu dans le fichier`);
        assert.equal(marques(f.scenes.complete), 0);
        for (const v of ["complete", "allegee"]) assert.equal(lumieres(f.scenes[v]).lumiere?.cle, "ciel-uniforme", `${v} : ciel uniforme`);
      }
      await caseDe("terrain").setChecked(true);
      await caseDe("accord").setChecked(true);
      const f = await fichier();
      assert.ok(f.soleil, "accord donné : le soleil du lieu part avec le terrain");
      assert.ok(marques(f.scenes.complete) > 0);
      // L'accord ne vaut que pour ce fichier : la case se décoche, le fichier puis le lien suivants partent sans lui.
      await pub.locator("[data-planche-abords-case='accord'] input:not(:checked)").waitFor();
      const suivant = await fichier();
      assert.equal(suivant.soleil, null, "fichier suivant : accord à redonner");
      assert.equal(marques(suivant.scenes.complete), 0);
      await pub.locator("[data-planche-publication-sortie='lien']").click();
      for (const accord of [true, false]) {
        publie = null;
        if (accord) await caseDe("accord").setChecked(true);
        const envoi = page.waitForResponse((x) => x.url().endsWith("/sandbox/presentations") && x.request().method() === "POST");
        await pub.locator("[data-planche-commande='envoyer-publication']:not([disabled]):not([aria-disabled='true'])").click();
        await envoi;
        assert.equal(publie.abords.accord, accord, accord ? "lien : accord donné" : "lien suivant : accord à redonner");
        await pub.locator("[data-planche-abords-case='accord'] input:not(:checked)").waitFor();
      }
      publie = lien;
    }

    // Lecteur du lien (version avec abords servie avec ses crédits) : crédits lisibles, dans l'écran.
    await page.goto(`http://localhost/presentation/${JETON}`);
    const credits = page.locator("[data-planche-lecteur-credits]");
    await credits.waitFor({ timeout: 60000 });
    assert.equal((await credits.innerText()).trim(), fr ? "Crédits : Bâti : Bâti d'essai (ODbL 1.0 ; attribution non déclarée)" : "Credits: Buildings: Bâti d'essai (ODbL 1.0; attribution not declared)");
    const b = await credits.boundingBox();
    assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= 844, `crédits dans l'écran : ${JSON.stringify(b)}`);
    const nav = await page.locator(".planche-lecteur-nav").boundingBox().catch(() => null);
    if (nav) assert.ok(nav.y + nav.height <= b.y + 1, "la navigation ne couvre pas les crédits");
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/X360-${langue}-${width}-lecteur.png` });
    assert.deepEqual(erreurs, []);
    console.log(width, langue, "X-360 · section pliée, deux lignes, crédits « non déclarée », deux versions, accord retirable, crédits du lecteur OK");
    await page.close();
  }
} finally { await browser.close(); }
