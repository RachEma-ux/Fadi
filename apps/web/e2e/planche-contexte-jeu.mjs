import { readFileSync } from "node:fs";
// T12-6 · Planche C3 « Charger le contexte depuis l'emplacement », mode « Jeu de contexte » : un jeu préparé dans GeoData
// (Mettre à disposition) est choisi, recompté, lu puis posé. Recette autonome, sans compte ni réseau : la vraie Planche est
// montée dans une page éphémère, GeoData est simulé par routes interceptées. Données synthétiques seulement.
// Couverture : rôle déclaré (voirie posée), rôle non déclaré (choix proposé, couche non posée sans choix), couche refusée
// et couche non évaluée affichées avec leur motif, attribution de la fiche OSM, côté au format de la langue
// (« 1 000 m » en français, « 1,000 m » en anglais), demande d'import des seules couches prêtes à la révision lue, pose
// en un pas annulable avec l'origine du jeu gardée, refus « état changé » (409) sans rien lire. FR 1280, EN 390.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-contexte-jeu.mjs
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
  plugins: [{ name: "assets", setup(b) { b.onLoad({ filter: /.*/ }, (args) => args.suffix === "?url" ? { contents: readFileSync(args.path), loader: "file" } : undefined); } }],
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});

// Site d'essai (le même que la recette du côté libre) ; bornage carré de 1 000 m centré dessus, construit par fonction.
const LAT = 46.5191, LON = 6.6323;
const borne = (coteM) => { const dLat = coteM / 2 / 111_320, dLon = dLat / Math.cos((LAT * Math.PI) / 180); return [LON - dLon, LAT - dLat, LON + dLon, LAT + dLat]; };
const EMPRISE = borne(1000);
const ATTRIBUTION_OSM = "© contributeurs d'essai (ODbL)";
const ID_M = "jeu-mixte", ID_A = "jeu-sans-role";
const JEUX = { jeux: [
  { id: ID_M, nom: "Jeu mixte d'essai", gabaritId: null, origineCentre: "site", coteM: 1000, revision: 2, modifieLe: "2026-12-22T08:00:00.000Z", couches: 3 },
  { id: ID_A, nom: "Jeu sans rôle d'essai", gabaritId: null, origineCentre: "site", coteM: 1000, revision: 1, modifieLe: "2026-12-22T08:00:00.000Z", couches: 1 },
] };
const role = (declare, compatibles) => ({ declare, compatibles });
const VOIRIE = { coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", titre: "Voirie d'essai", role: role("voirie", ["voirie"]),
  etat: { etat: "prete", disponibles: 3, retenus: 3, plafond: 5000 } };
const ETAT_M = { id: ID_M, revision: 2, emprise: EMPRISE, resume: { pretes: 1, depassement: 1, nonEvaluees: 1 }, attributionOsm: { attribution: ATTRIBUTION_OSM }, couches: [
  { coucheId: "c-unites", versionId: "v-unites", titre: "Unités d'essai", role: role(null, ["bati"]),
    etat: { etat: "depassement", disponibles: 1234, retenus: 0, plafond: 1, gestes: ["reduire-cote", "filtrer-classe", "relever-plafond"] } },
  VOIRIE,
  { coucheId: "osm-emprise-bati", versionId: "osm-emprise-bati-lecture", titre: "Bâti d'essai", role: role("bati", ["bati"]),
    etat: { etat: "non-evaluee", disponibles: null, retenus: null, plafond: 5000, motif: "maille-non-lue", zones: [EMPRISE] } },
] };
const ETAT_A = { id: ID_A, revision: 1, emprise: EMPRISE, resume: { pretes: 1, depassement: 0, nonEvaluees: 0 }, attributionOsm: null, couches: [
  { coucheId: "c-ilots", versionId: "v-ilots", titre: "Îlots d'essai", role: role(null, ["bati"]), etat: { etat: "prete", disponibles: 1, retenus: 1, plafond: 10 } },
] };
// Deux axes qui se croisent et un point (écarté), à quelques dizaines de mètres du site.
const ligne = (pts) => ({ type: "LineString", coordinates: pts.map(([dx, dy]) => [LON + dx, LAT + dy]) });
const IMPORT_M = { jeu: { id: ID_M, revision: 2, nom: "Jeu mixte d'essai" }, lueLe: "2026-12-22T08:00:00.000Z", couches: [{
  coucheId: VOIRIE.coucheId, versionId: VOIRIE.versionId, titre: VOIRIE.titre, source: "Voirie d'essai", producteur: "Contributeurs d'essai",
  libelle: "Base d'essai", licence: "ODbL 1.0", attribution: ATTRIBUTION_OSM, emprise: EMPRISE, plafond: 5000, filtre: null, objets: [
    { code: "way/1", nom: "Rue A", geometrie: ligne([[-0.0005, 0], [0, 0.0001], [0.0005, 0]]), proprietes: { highway: "residential" } },
    { code: "way/2", nom: null, geometrie: ligne([[0, -0.0004], [0, 0.0004]]), proprietes: { highway: "service" } },
    { code: "node/3", nom: null, geometrie: { type: "Point", coordinates: [LON, LAT] }, proprietes: { highway: "crossing" } },
  ] }] };

const TEXTES = {
  fr: { mode: "Jeu de contexte", cote: "Carré de 1 000 m", resume: "1 couche prête · 1 refusée · 1 non évaluée", refusee: "Unités d'essai · refusée · 1 234 objets · plafond 1",
    roleVoirie: "Voirie", sansVoirie: "Aucune couche de voirie prête dans ce jeu : rien n’est posé.", nonPosee: "Sans rôle choisi, la couche n’est pas posée.",
    pose: "Voirie posée.", etatChange: "Une couche n’est plus prête : rien n’est lu. Les états ont été recomptés." },
  en: { mode: "Context set", cote: "1,000 m square", resume: "1 layer ready · 1 refused · 1 not evaluated", refusee: "Unités d'essai · refused · 1,234 objects · cap 1",
    roleVoirie: "Roads", sansVoirie: "No road layer ready in this set: nothing is placed.", nonPosee: "Without a chosen role, the layer is not placed.",
    pose: "Streets placed.", etatChange: "A layer is no longer ready: nothing is read. The states were recounted." },
};
const normaliser = (s) => s.replace(/[\u202f\u00a0]/g, " ").replace(/\s+/g, " ").trim();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [[1280, "fr"], [390, "en"]]) {
    const T = TEXTES[langue];
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const erreurs = [];
    page.on("pageerror", (e) => { console.error(e.message); erreurs.push(e.message); });
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const imports = [];
    let etatChange = false;
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>' });
      const fichier = outputFiles.find((f) => f.path.endsWith(path));
      if (fichier) return route.fulfill({ body: fichier.text, contentType: path.endsWith(".css") ? "text/css" : "application/javascript" });
      if (path === "/sites/api/sites") return route.fulfill({ json: { sites: [] } });
      if (path === "/geodata/api/contexte/jeux") return route.fulfill({ json: JEUX });
      const m = path.match(/^\/geodata\/api\/contexte\/jeux\/([^/]+)\/(etat|import)$/);
      if (m && m[2] === "etat") return route.fulfill({ json: m[1] === ID_M ? ETAT_M : ETAT_A });
      if (m && m[2] === "import") {
        imports.push(JSON.parse(route.request().postData() ?? "null"));
        if (etatChange) {
          const recompte = { ...ETAT_M, couches: ETAT_M.couches.map((c) => (c === VOIRIE ? { ...c, etat: { etat: "depassement", disponibles: 3, retenus: 0, plafond: 1, gestes: [] } } : c)) };
          return route.fulfill({ status: 409, json: { error: "etat-change", message: "Une couche n'est plus prête.", coucheIds: [VOIRIE.coucheId], revision: 2, couches: recompte.couches, resume: recompte.resume, attributionOsm: recompte.attributionOsm } });
        }
        return route.fulfill({ json: IMPORT_M });
      }
      return route.fulfill({ status: 404, body: "" });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => !!window.fadiPlanche);
    const racine = page.locator("[data-sandbox-planche]");
    const vue = page.locator("[data-planche-vue]");
    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"][aria-checked="true"]').waitFor({ state: "attached" });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
    const lieu = racine.locator("[data-planche-lieu]");
    for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", "46,5191"], ["longitude", "6,6323"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
    await lieu.locator("[data-planche-lieu-enregistrer]").click();
    await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.nord === 0);

    // Même commande (Maj+T, Maj+W), mode « Jeu de contexte » : un mode, pas une commande (aucun raccourci propre).
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+T");
    await page.keyboard.press("Shift+W");
    const panneau = page.locator('[data-planche-c3="contexte-emplacement"]');
    await panneau.waitFor();
    await panneau.getByRole("button", { name: T.mode, exact: true }).click();
    const choix = panneau.locator("[data-c3-jeu]");
    await choix.waitFor();
    assert.deepEqual(await choix.locator("option").evaluateAll((os) => os.map((o) => o.value)), ["", ID_M, ID_A]);

    // Jeu au rôle déclaré : côté au format de la langue, états recomptés, refus et non évalué avec leur motif, attribution.
    await choix.selectOption(ID_M);
    await panneau.locator("[data-c3-jeu-resume]").waitFor();
    assert.equal(normaliser(await panneau.locator("[data-c3-jeu-cote]").innerText()), T.cote);
    assert.equal(normaliser(await panneau.locator("[data-c3-jeu-resume]").innerText()), T.resume);
    assert.deepEqual(await panneau.locator("[data-c3-couche]").evaluateAll((l) => l.map((x) => x.getAttribute("data-c3-couche"))), ["depassement", "prete", "non-evaluee"]);
    assert.equal(normaliser(await panneau.locator('[data-c3-couche="depassement"] span').first().innerText()), T.refusee);
    assert.equal(await panneau.locator("[data-c3-role]").innerText(), T.roleVoirie);
    assert.equal(await panneau.locator("[data-c3-jeu-attribution-osm]").innerText(), ATTRIBUTION_OSM);
    assert.equal(await panneau.locator("[data-c3-sans-voirie]").count(), 0);

    // Lecture : seules les couches prêtes sont demandées, à la révision lue ; deux axes, le point écarté.
    await panneau.locator("[data-c3-lire-jeu]").click();
    await panneau.locator("[data-c3-axes]").waitFor();
    assert.deepEqual(imports.at(-1), { revisionAttendue: 2, couches: [{ coucheId: VOIRIE.coucheId, versionId: VOIRIE.versionId }] });
    assert.equal(await panneau.locator("[data-c3-axes]").getAttribute("data-c3-axes"), "2");
    assert.equal(await panneau.locator("[data-c3-attribution]").innerText(), ATTRIBUTION_OSM);
    assert.ok(await panneau.locator("[data-c3-apercu] line").count() >= 2);

    // Pose en un pas : groupe verrouillé sans face, origine du jeu gardée (révision, rôle déclaré) ; annulation en un pas.
    const pas = () => page.evaluate(() => window.fadiPlanche.pas());
    const avant = await pas();
    await panneau.locator("button.est-principal:not([data-axes-terrain] button)").click();
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, avant);
    await panneau.getByRole("status").filter({ hasText: T.pose }).waitFor();
    const pose = await page.evaluate(() => {
      const m = window.fadiPlanche.modele();
      const o = Object.values(m.racine.occurrences).find((x) => x.donnees?.["contexte-site"]);
      if (!o) return null;
      const c = m.definitions[o.definition].contenu;
      const nb = (v) => (v instanceof Map ? v.size : Object.keys(v ?? {}).length);
      return { verrouille: !!o.verrouille, faces: nb(c.faces), info: o.donnees["contexte-site"] };
    });
    assert.ok(pose, "contexte posé");
    assert.equal(pose.verrouille, true);
    assert.equal(pose.faces, 0);
    assert.equal(pose.info.axes, 2);
    assert.deepEqual([pose.info.origine?.type, pose.info.origine?.jeuId, pose.info.origine?.revision, pose.info.origine?.roles?.voirie], ["jeu", ID_M, 2, "declare"]);
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant);

    // Jeu au rôle non déclaré : choix proposé, couche non posée sans choix ; sans voirie, rien n'est lisible ni posable.
    await choix.selectOption(ID_A);
    await panneau.locator("[data-c3-role-choix]").waitFor();
    assert.equal(await panneau.locator("[data-c3-non-posee]").innerText(), T.nonPosee);
    assert.equal(await panneau.locator("[data-c3-sans-voirie]").innerText(), T.sansVoirie);
    assert.ok(await panneau.locator("[data-c3-lire-jeu]").isDisabled());
    await panneau.locator("[data-c3-role-choix] select").selectOption("bati");
    assert.equal(await panneau.locator("[data-c3-non-posee]").count(), 0);
    assert.ok(await panneau.locator("[data-c3-lire-jeu]").isDisabled());
    assert.ok(await panneau.locator("button.est-principal:not([data-axes-terrain] button)").isDisabled());

    // État changé entre le compte et la lecture (409) : rien n'est lu ni posé, les états recomptés sont montrés.
    etatChange = true;
    await choix.selectOption(ID_M);
    await panneau.locator("[data-c3-jeu-resume]").waitFor();
    await panneau.locator("[data-c3-lire-jeu]").click();
    await panneau.locator("[data-c3-etat-change]").waitFor();
    assert.equal(await panneau.locator("[data-c3-etat-change]").innerText(), T.etatChange);
    assert.equal(await panneau.locator("[data-c3-axes]").count(), 0);
    assert.ok(await panneau.locator("button.est-principal:not([data-axes-terrain] button)").isDisabled());
    assert.equal(await pas(), avant);
    assert.ok(await panneau.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.deepEqual(erreurs, []);
    console.log(width, langue, "Maj+T, Maj+W, mode Jeu de contexte · rôle déclaré, rôle à choisir, lecture des seules prêtes, pose en un pas, annulation, état changé OK");
    await page.close();
  }
} finally { await browser.close(); }
