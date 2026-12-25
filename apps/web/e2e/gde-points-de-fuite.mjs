/**
 * GEO-100 : vues à 1 et 2 points de fuite de l'aperçu 3D, sur trois prismes et une voie synthétiques. Chaque point touché est
 * calculé à part, depuis la position de l'œil : la bonne chose doit s'y trouver, devant ce qu'elle cache.
 * Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-points-de-fuite.mjs
 */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const sortie = process.env.OUT;
const couche = id => ({
  id, titre: id.endsWith("A") ? "Volumes synthétiques" : "Voie synthétique", description: "", typeGeometrie: "polygone", niveau: null,
  proprietesExposees: [], styleDefaut: { mode: "simple", couleur: "#1a6b70" }, nombreObjets: 1, emprise: null, indicateurs: [], raster: null,
  version: {
    id: "v1", libelle: "1", etat: "publiee", droits: { consultation: "autorise", tuiles: "autorise" }, empreinte: "a".repeat(64),
    attribution: "Témoin synthétique", licence: "Témoin", crsSource: "OGC:CRS84", synthetique: true, privee: true,
    urlSource: null, recupereLe: null, periode: null, precision: null, transformations: [], publieeLe: null,
    source: { id: "source-synthetique", titre: "Témoin synthétique", producteur: "", theme: "", couverture: "", description: "" },
  },
});
const carre = [[-0.01, -0.01], [0.01, -0.01], [0.01, 0.01], [-0.01, 0.01], [-0.01, -0.01]];
const zone = {
  id: "zone-synthetique", nature: "zone", revision: 1, nom: "Zone synthétique", provenance: "Témoin synthétique", texte: "",
  geometrieReparee: false, aireM2: null, avertissement: "", creeLe: "2026-12-25T00:00:00Z", geometrie: { type: "Polygon", coordinates: [carre] },
};
// Mêmes prismes que l'hôte : ouest, sud, est, nord, hauteur. La voie passe devant les deux premiers, derrière le troisième.
const VOLUMES = [[-60, 10, -20, 40, 12], [10, 15, 45, 45, 30], [-10, -45, 30, -25, 6]];
const LARGEUR = [-80, 80], FOND = [-45, 45], HAUTEUR = 30;

/** Vue à 1 point de fuite calculée à la main : l'œil recule de la largeur vue, devant la première face. */
function pointImage([x, y, z], azimut, oeil, [largeur, hauteur]) {
  const vu = azimut === 270 ? { lateral: x, loin: y - FOND[0], bords: LARGEUR, profil: FOND[1] - FOND[0] }
    : { lateral: -x, loin: FOND[1] - y, bords: LARGEUR, profil: FOND[1] - FOND[0] };
  const recul = vu.bords[1] - vu.bords[0];
  const image = (lateral, loin, cote) => [(lateral - (vu.bords[0] + vu.bords[1]) / 2) / (recul + loin), (cote - oeil) / (recul + loin)];
  const points = [];
  for (const [x0, y0, x1, y1, h] of VOLUMES) for (const px of [x0, x1]) for (const py of [y0, y1]) for (const pz of [0, h])
    points.push(image(azimut === 270 ? px : -px, azimut === 270 ? py - FOND[0] : FOND[1] - py, pz));
  for (const px of LARGEUR) points.push(image(px, azimut === 270 ? -10 - FOND[0] : FOND[1] + 10, 0));
  const bornes = i => [Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i]))];
  const [x0, x1] = bornes(0), [y0, y1] = bornes(1);
  const demiHauteur = Math.max((y1 - y0) / 2, (x1 - x0) / 2 * hauteur / largeur) * 1.06;
  const [u, v] = image(vu.lateral, vu.loin, z);
  return { x: largeur / 2 + (u - (x0 + x1) / 2) / demiHauteur * hauteur / 2, y: hauteur / 2 - (v - (y0 + y1) / 2) / demiHauteur * hauteur / 2 };
}

const serveur = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { entries: ["e2e/gde-axonometrie-hote.tsx"] },
});
let navigateur;
try {
  await serveur.listen();
  const origine = serveur.resolvedUrls.local[0];
  navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  for (const [langue, largeur] of [["fr", 1280], ["en", 390]]) {
    const fr = langue === "fr", incidents = [];
    const page = await navigateur.newPage({ viewport: { width: largeur, height: 900 }, hasTouch: !fr, deviceScaleFactor: sortie ? 2 : 1 });
    page.on("pageerror", e => incidents.push(e.message));
    await page.route(origine + "gde-axonometrie*", r => r.fulfill({ contentType: "text/html",
      body: `<!doctype html><html lang="${langue}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/gde-axonometrie-hote.tsx"></script></body></html>` }));
    await page.route("**/geodata/api/**", r => {
      const p = new URL(r.request().url()).pathname.slice("/geodata/api/".length);
      if (p === "zones") return r.fulfill({ json: { zones: [zone] } });
      if (p.startsWith("couches/")) return r.fulfill({ json: couche(p.slice("couches/".length)) });
      if (p.startsWith("tuiles/")) return r.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) });
      return r.fulfill({ status: 404, json: {} });
    });
    await page.goto(origine + "gde-axonometrie?forme=volumes");
    await page.locator("[data-gd-diagramme]").click();
    const dialogue = page.getByRole("dialog"), bouton = (f, e) => dialogue.getByRole("button", { name: fr ? f : e, exact: true });
    await bouton("Axonométrie", "Axonometric").click();
    const canvas = dialogue.locator("canvas.gd-diagramme-canevas"), projection = t => dialogue.locator(`[data-gd-projection=${t}]`);
    await canvas.waitFor();
    const images = () => page.evaluate(() => window.fadiMesuresDiagramme?.rendus.length ?? 0);
    const redessine = async agir => { const n = await images(); await agir(); await page.waitForFunction(m => window.fadiMesuresDiagramme.rendus.length > m, n); };
    // Image arrêtée : deux lectures de suite identiques, après les rendus déjà demandés.
    const pixels = async () => {
      // Toujours au même endroit de l'écran : un défilement d'une fraction de pixel changerait la capture, pas l'image.
      await canvas.evaluate(c => { document.activeElement?.blur(); c.scrollIntoView({ block: "start" }); });
      for (let avant = await canvas.screenshot(), i = 0; i < 20; i++) {
        const image = await canvas.screenshot();
        if (image.equals(avant)) return image;
        avant = image;
      }
      assert.fail("l'image ne s'arrête pas");
    };
    const selection = dialogue.locator("[data-gd-objet-selectionne]");
    const toucher = async (point, attendu, message) => {
      const { width, height } = await canvas.boundingBox();
      await canvas[fr ? "click" : "tap"]({ position: { x: 3, y: 3 } });
      await selection.waitFor({ state: "detached" });
      await canvas[fr ? "click" : "tap"]({ position: point([width, height]) });
      if (attendu) await selection.filter({ hasText: attendu }).waitFor({ timeout: 5000 }).catch(() => assert.fail(`${message} : ${attendu} attendu`));
    };
    const montrer = async nom => { if (sortie) await dialogue.locator("[data-gd-axonometrie]").screenshot({ path: `${sortie}/${nom}-${langue}-${largeur}.png` }); };
    assert.equal(await projection("axonometrie").getAttribute("aria-pressed"), "true");
    await montrer("axonometrie");

    // Une ligne pour les projections, une pour les gestes ; 44 px au moins, et un nom même sans texte affiché.
    if (!fr) for (const groupe of [".gd-projections", ".gd-gestes-3d"]) {
      const boites = await dialogue.locator(groupe + " button").evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(); return [r.top, r.width, r.height]; }));
      assert.equal(new Set(boites.map(b => Math.round(b[0]))).size, 1, groupe + " sur une ligne");
      assert(boites.every(([, w, h]) => w >= 43.9 && h >= 43.9), groupe + " " + JSON.stringify(boites));
    }
    for (const nom of fr ? ["Pivoter à gauche", "Pivoter à droite", "Zoom avant", "Zoom arrière", "Cadrer"] : ["Turn left", "Turn right", "Zoom in", "Zoom out", "Fit"])
      assert.equal(await dialogue.getByRole("button", { name: nom, exact: true }).count(), 1, nom);

    // 1 point de fuite, du sud, œil à mi-hauteur (15 m).
    await redessine(() => projection("un-point").click());
    const champ = dialogue.locator("[data-gd-hauteur-oeil]"), etat = dialogue.locator("[data-gd-hauteur-etat]");
    assert.equal(await champ.inputValue(), "15");
    await montrer("un-point");
    const vers = (p, azimut, oeil) => taille => pointImage(p, azimut, oeil, taille);
    await toucher(vers([-40, 10, 6], 270, 15), "volume-1", "façade ouest");
    await toucher(vers([40, 15, 20], 270, 15), "volume-2", "façade est");
    await toucher(vers([20, -45, 5], 270, 15), "volume-3", "le volume de devant cache celui du fond");
    await toucher(vers([-70, -10, 0], 270, 15), "voie", "voie");
    // La largeur est remplie : les deux bouts de la voie sont à 3 % des bords.
    const { width } = await canvas.boundingBox(), bouts = [-80, 80].map(x => pointImage([x, -10, 0], 270, 15, [width, width]).x / width);
    assert(bouts[0] < 0.04 && bouts[1] > 0.96, "largeur remplie " + bouts);

    // Hauteur refusée : dite, et l'image ne change pas.
    const avant = await pixels();
    for (const [saisie, motif] of [["", fr ? /Aucune hauteur/ : /No height/], ["-2", fr ? /point le plus bas/ : /lowest point/], ["deux", fr ? /ne se lit pas/ : /cannot be read/]]) {
      await champ.fill(saisie);
      await etat.filter({ hasText: motif }).filter({ hasText: "15 m" }).waitFor();
      assert.equal(await champ.getAttribute("aria-invalid"), "true");
      assert((await pixels()).equals(avant), "image inchangée pour « " + saisie + " »");
    }
    await redessine(() => champ.fill("1,60"));
    assert.equal((await etat.textContent()).trim(), "");
    await toucher(vers([40, 15, 28], 270, 1.6), "volume-2", "œil à 1,60 m");

    // Un quart de tour : la vue vient du nord et reste face au diagramme.
    await redessine(() => bouton("Pivoter à gauche", "Turn left").click());
    await redessine(() => bouton("Pivoter à gauche", "Turn left").click());
    await toucher(vers([20, 45, 25], 90, 1.6), "volume-2", "vue du nord");

    // Glisser déplace l'image dans son plan ; cadrer la remet.
    const cadree = await pixels(), b = await canvas.boundingBox();
    if (fr) {
      await redessine(async () => {
        await page.mouse.move(b.x + 60, b.y + 60); await page.mouse.down();
        await page.mouse.move(b.x + 100, b.y + 90, { steps: 4 }); await page.mouse.up();
      });
      assert(!(await pixels()).equals(cadree), "l'image a glissé");
    }
    await redessine(() => bouton("Zoom avant", "Zoom in").click());
    await redessine(() => bouton("Cadrer", "Fit").click());
    assert((await pixels()).equals(cadree), "cadrer remet la vue");

    // 2 points de fuite : la hauteur est gardée ; la vue pivote de 15° et revient au même endroit.
    await redessine(() => projection("deux-points").click());
    assert.equal(await champ.inputValue(), "1,6");
    await redessine(() => champ.fill("25"));
    await montrer("deux-points");
    const depart = await pixels();
    await redessine(() => bouton("Pivoter à droite", "Turn right").click());
    assert(!(await pixels()).equals(depart));
    await redessine(() => bouton("Pivoter à gauche", "Turn left").click());
    assert((await pixels()).equals(depart), "aller et retour");
    await dialogue.locator("[data-gd-vue-etat]").filter({ hasText: fr ? "Vue modifiée, non enregistrée." : "View changed, not saved." }).waitFor();
    // Sans révision enregistrée, la vue ne s'enregistre pas, et c'est dit.
    assert(await bouton("Enregistrer cette vue", "Save this view").isDisabled());
    await dialogue.locator("[data-gd-vue-figee]").waitFor();

    await redessine(() => projection("axonometrie").click());
    assert.equal(await champ.count(), 0);
    assert(await dialogue.evaluate(e => e.scrollWidth <= e.clientWidth));
    assert.deepEqual(incidents, []);
    console.log(`GEO-100 ${langue} ${largeur} px OK`);
    await page.close();
  }
} finally {
  await navigateur?.close();
  await serveur.close();
}
