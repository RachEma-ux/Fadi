#!/usr/bin/env node
/**
 * X-174 : mode Diagramme de Source jusqu'à l'axonométrie, WebGL2 actif, API réelle et base PostGIS JETABLE.
 * Le jeu synthétique publié est retenu, ouvert en Diagramme, puis dans le diagramme multicouche de la zone d'étude. Sa
 * révision analytique (découpage par PostGIS) est rouverte : Plan, puis vue 3D dessinée par le serveur, avec son repère.
 * L'interface n'applique pas elle-même le découpage : la révision est enregistrée par l'API, comme gde-p118.mjs.
 *
 *   FADI_RECETTE_JETABLE=oui BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/geodata-source-diagramme-3d \
 *     node apps/web/e2e/geodata-source-diagramme-3d.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { deplierSection } from "./lib-gde-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname) || process.env.FADI_RECETTE_JETABLE !== "oui") {
  throw new Error("Une API locale de recette jetable est requise (FADI_RECETTE_JETABLE=oui).");
}
const OUT = process.env.OUT ? resolve(process.env.OUT) : null;
if (OUT) mkdirSync(OUT, { recursive: true });
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });

const vite = await createServer({ root: join(RACINE, "apps/web"), configFile: false, logLevel: "error",
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const { COMPOSITION_INITIALE } = await vite.ssrLoadModule(join(RACINE, "packages/geodata-model/src/composition.ts"));
await vite.close();

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  for (const largeur of [1280, 390]) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, serviceWorkers: "block",
      ...(largeur < 500 ? { hasTouch: true, isMobile: true } : {}) });
    const page = await contexte.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    const compte = `gd-source-3d-${largeur}-${Date.now().toString(36)}@example.test`;
    await inscrireDansLaPage(page, compte, "geodata-source-3d-123", BASE);
    await page.waitForURL(/\/(accueil|projets)/);
    for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", compte, "--role", role]);
    npmApi("geodata:import-reference", ["--fiche", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.fiche.json"),
      "--fichier", join(RACINE, "apps/api/test-corpus/geodata/synthetique-unites.geojson"), "--preparateur", compte, "--publier-par", compte]);
    const api = async (methode, chemin, data) => {
      const r = await page.request.fetch(BASE + "/geodata/api/" + chemin, { method: methode, headers: { origin: BASE }, ...(data ? { data } : {}) });
      assert.ok(r.ok(), `${methode} ${chemin} : ${r.status()} ${(await r.text()).slice(0, 300)}`);
      return r.json();
    };
    const jeu = (await api("GET", "catalogue")).couches.find((c) => c.titre === "Unités synthétiques (test)");
    assert.ok(jeu, "jeu synthétique publié");

    // Zone à cheval sur quatre unités : le découpage de PostGIS les tronque toutes.
    const zone = await api("POST", "zones", { nature: "zone", nom: "Zone X-174", provenance: "dessin", texte: "",
      geometrie: { type: "Polygon", coordinates: [[[-8.85, 30.15], [-8.75, 30.15], [-8.75, 30.25], [-8.85, 30.25], [-8.85, 30.15]]] } });
    // Seconde couche, privée : le gabarit de superposition en demande deux.
    const fichier = await api("POST", "imports", { requestId: randomUUID(), nomFichier: "temoin.geojson", contenu: JSON.stringify({ type: "FeatureCollection",
      features: [{ type: "Feature", properties: { code: "p1" }, geometry: { type: "Polygon", coordinates: [[[-8.82, 30.18], [-8.79, 30.18], [-8.79, 30.21], [-8.82, 30.21], [-8.82, 30.18]]] } }] }) });
    const privee = await api("POST", `imports/${fichier.id}/confirmer`, { titre: "Parcelle fictive" });
    const seconde = await api("GET", "couches/" + privee.coucheId);
    const composition = { ...COMPOSITION_INITIALE, camera: { ...COMPOSITION_INITIALE.camera, lon: -8.8, lat: 30.2, zoom: 11 },
      couches: [jeu, seconde].map((k) => ({ coucheId: k.id, versionId: k.version.id, visible: true, opacite: 1, filtre: null, style: k.styleDefaut })) };
    const carte = await api("POST", "cartes", { nom: "Carte X-174", composition });
    const definition = {
      format: "geospatial-diagram/1", id: "x174-" + largeur, revision: 1, gabarit: { id: "superposition", version: "1" },
      demande: { format: "geospatial-diagram-reference/1", zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
        composition: { carteId: carte.id, revision: carte.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
      sources: [jeu, seconde].map((k) => ({ coucheId: k.id, versionId: k.version.id, empreinte: k.version.empreinte, analytique: true,
        spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
          repereLocal: { id: "laea-zone", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } } } })),
      decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
      presentation: { carte: carte.composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
    };
    const calcul = await api("POST", "decoupages", definition);
    assert.equal(calcul.resultat.objets.length, 5, "quatre unités touchées par la zone et une parcelle");
    const NOM = "Source en 3D";
    const revision = await api("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: NOM, mode: "rectangle", carte: carte.composition,
      traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })),
      feuille: { gabarit: "superposition", version: "1", orientation: "paysage", legende: "droite", terrain: null },
      annotations: [{ id: "repere-x174", coucheId: jeu.id, texte: "Repère de recette", position: [-8.82, 30.22],
        repere: { format: "repere/1", crs: "OGC:CRS84", versionId: jeu.version.id, couleur: "#9a3412", trait: "continu", epaisseur: 2, taille: 20, angle: 0, preuve: null } }],
      definition: { ...definition, resultats: [calcul.reference] } });
    const { revision: retenues } = await api("GET", "source/retenues");
    await api("PUT", "source/retenues", { revision: retenues, selection: [{ type: "couche", coucheId: jeu.id, versionId: jeu.version.id }] });

    // Source, mode Diagramme, puis diagramme multicouche de la zone d'étude.
    await page.goto(`${BASE}/geodata#z=${zone.id}`);
    await page.goto(`${BASE}/geodata/source#z=${zone.id}`);
    const panneau = page.locator("[data-gd-source-panel]");
    await panneau.waitFor();
    const mode = panneau.locator("[data-gd-presentation-mode='diagramme']:not([disabled])");
    await mode.click();
    await panneau.locator("[data-gd-source-diagramme]").getByRole("heading", { name: "Effectif synthétique" }).waitFor();
    const entree = panneau.locator("[data-gd-source-spatial] button[data-gd-diagramme]");
    await entree.click();
    const d = page.getByRole("dialog");
    await d.getByRole("button", { name: "Révisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Rouvrir", exact: true }).click();
    await d.locator(".gd-choix-revision").filter({ hasText: NOM }).first().click();
    await d.getByText("Révision ouverte", { exact: true }).waitFor();
    const modes = d.locator("[data-gd-modes-apercu]");
    const [lecture] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/axonometrie")),
      modes.getByRole("button", { name: "Axonométrie", exact: true }).click(),
    ]);
    const lu = await lecture.json();
    assert.equal(lu.etat, "disponible");
    assert.ok(Math.abs(lu.geometries.centre[0] + 8.8) < 1e-3 && Math.abs(lu.geometries.centre[1] - 30.2) < 1e-3, "centre du repère local rendu par la base");
    const canvas = d.locator("canvas.gd-diagramme-canevas");
    await canvas.waitFor();
    // La scène est réellement dessinée : la couleur du calque est à l'écran, lue sur une image et non dans la page.
    const repere = d.locator("[data-gd-repere-3d]:not([hidden])");
    await repere.waitFor();
    assert.equal(await repere.count(), 1);
    await d.getByRole("button", { name: "Sélectionner au centre" }).click();
    await d.locator("[data-gd-objet-selectionne]").waitFor();
    const image = (await canvas.screenshot()).toString("base64");
    const teintes = await page.evaluate(async (b64) => {
      const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
      const toile = new OffscreenCanvas(bitmap.width, bitmap.height), c = toile.getContext("2d");
      c.drawImage(bitmap, 0, 0);
      const vues = new Map();
      for (let i = 0, p = c.getImageData(0, 0, bitmap.width, bitmap.height).data; i < p.length; i += 4) {
        const k = [p[i], p[i + 1], p[i + 2]].join(",");
        vues.set(k, (vues.get(k) ?? 0) + 1);
      }
      return [...vues.values()].filter((n) => n > 0.02 * bitmap.width * bitmap.height).length;
    }, image);
    assert.ok(teintes >= 2, "la vue 3D n'est pas une image unie");
    if (OUT) await page.screenshot({ path: join(OUT, `source-3d-${largeur}.png`) });
    // GEO-100 : la vue à 2 points de fuite s'enregistre avec le diagramme et se rouvre à l'identique, page rechargée.
    const scene3D = () => page.evaluate(() => window.fadiMesuresDiagramme?.rendus.length ?? 0);
    const attendreImage = async (agir) => { const n = await scene3D(); await agir(); await page.waitForFunction((m) => window.fadiMesuresDiagramme.rendus.length > m, n); };
    const arretee = async () => {
      await canvas.evaluate((c) => { document.activeElement?.blur(); c.scrollIntoView({ block: "start" }); });
      for (let avant = await canvas.screenshot(), i = 0; i < 20; i++) {
        const vue = await canvas.screenshot();
        if (vue.equals(avant)) return vue;
        avant = vue;
      }
      assert.fail("l'image ne s'arrête pas");
    };
    await attendreImage(() => d.locator("[data-gd-projection=deux-points]").click());
    await d.locator("[data-gd-hauteur-oeil]").fill("900");
    await attendreImage(() => d.getByRole("button", { name: "Pivoter à droite", exact: true }).click());
    await d.getByRole("button", { name: "Enregistrer cette vue", exact: true }).click();
    const etatVue = d.locator("[data-gd-vue-etat]");
    await etatVue.filter({ hasText: "2 points de fuite" }).waitFor();
    await d.getByRole("button", { name: "Enregistrer le brouillon", exact: true }).click();
    await etatVue.filter({ hasText: "Vue enregistrée" }).waitFor();
    const enregistree = (await api("GET", `diagrammes/${revision.id}/2`)).definition.presentation.vue;
    assert.deepEqual({ type: enregistree.type, hauteurOeilM: enregistree.hauteurOeilM }, { type: "deux-points", hauteurOeilM: 900 });
    // Sans l'objet sélectionné, qui n'appartient pas à la vue.
    const choisi = d.locator("[data-gd-objet-selectionne]");
    if (await choisi.count()) await canvas[largeur < 500 ? "tap" : "click"]({ position: { x: 3, y: 3 } });
    await choisi.waitFor({ state: "detached" });
    const imageEnregistree = await arretee();
    if (OUT) await d.locator("[data-gd-axonometrie]").screenshot({ path: join(OUT, `vue-enregistree-${largeur}.png`) });

    await page.reload();
    await panneau.waitFor();
    await mode.click();
    await entree.click();
    await d.getByRole("button", { name: "Révisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Rouvrir", exact: true }).click();
    await d.locator(".gd-choix-revision").filter({ hasText: NOM }).first().click();
    await d.getByText("Révision ouverte", { exact: true }).waitFor();
    await modes.getByRole("button", { name: "Axonométrie", exact: true }).click();
    await canvas.waitFor();
    await repere.waitFor();
    assert.equal(await d.locator("[data-gd-projection=deux-points]").getAttribute("aria-pressed"), "true");
    assert.equal(await d.locator("[data-gd-hauteur-oeil]").inputValue(), "900");
    assert.ok((await arretee()).equals(imageEnregistree), "la vue rouverte est la vue enregistrée, au pixel près");

    // Le fichier 3D porte cette caméra : même type, même hauteur, dans le repère du diagramme.
    const remise = await api("POST", `diagrammes/${revision.id}/2/exports`, { format: "glb", espacementM: 0 });
    assert.equal(remise.etat, "autorise", JSON.stringify(remise.refus));
    const glb = await (await page.request.get(BASE + remise.fichier)).body();
    const contenu = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8").trimEnd());
    assert.equal(contenu.cameras?.length, 1);
    assert.equal(contenu.cameras[0].type, "perspective");
    assert.equal(contenu.nodes.filter((n) => n.camera === 0).length, 1);

    await modes.getByRole("button", { name: "Plan", exact: true }).click();
    await canvas.waitFor({ state: "detached" });
    await d.getByLabel("Cadre du diagramme").waitFor();
    assert.deepEqual(erreurs, []);
    await contexte.close();
    console.log(`X-174 ${largeur} px : Source, mode Diagramme, découpage PostGIS de 5 objets, vue 3D dessinée avec son repère, retour au plan.`);
  }
} finally {
  await navigateur.close();
}
