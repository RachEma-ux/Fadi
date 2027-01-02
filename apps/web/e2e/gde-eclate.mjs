// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-eclate.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { deplierSection } from "./lib-gde-sections.mjs";
import { createServer } from "vite";

function anneauDuTemoin(demiLargeur) {
  const premier = [-demiLargeur, -demiLargeur];
  return [premier, [demiLargeur, -demiLargeur], [demiLargeur, demiLargeur], [-demiLargeur, demiLargeur], premier];
}

const zone = {
  id: "zone-synthetique", nature: "zone", revision: 1, nom: "Zone synthétique", provenance: "Témoin synthétique",
  texte: "", geometrieReparee: false, aireM2: null, avertissement: "", creeLe: "2026-12-20T00:00:00Z",
  geometrie: {
    type: "Polygon", coordinates: [anneauDuTemoin(0.01)],
  },
};
const ids = ["triangle-synthetique", "milieu-synthetique", "haut-synthetique"];
// Titre lisible, distinct de l'identifiant : un titre égal à l'identifiant est dit « Nom indisponible » (libelles-couche).
const titres = { "triangle-synthetique": "Triangle synthétique", "milieu-synthetique": "Milieu synthétique", "haut-synthetique": "Haut synthétique" };
const couches = ids.map(id => ({
  id, titre: titres[id], description: "", typeGeometrie: "polygone", niveau: null,
  proprietesExposees: [], styleDefaut: { mode: "simple", couleur: "#1a6b70" },
  nombreObjets: 1, emprise: null, indicateurs: [], raster: null,
  version: {
    id: "v1", libelle: "1", etat: "publiee", droits: { consultation: "autorise", tuiles: "autorise" },
    empreinte: createHash("sha256").update(id).digest("hex"), attribution: "Témoin synthétique", licence: "Témoin",
    crsSource: "OGC:CRS84", synthetique: true, privee: true, urlSource: null, recupereLe: null,
    periode: null, precision: null, transformations: [], publieeLe: null,
    source: { id, titre: "Témoin synthétique", producteur: "", theme: "", couverture: "", description: "" },
  },
}));
const espacementDuTemoin = 1.25;
const toleranceDuTemoin = 0.001;

/** Observer les matrices déjà envoyées à WebGL sans exposer de compteurs applicatifs. */
function observerWebGL() {
  const original = WebGL2RenderingContext.prototype;
  const { getUniformLocation, uniformMatrix4fv, clear, drawArrays, drawElements, bufferData } = original;
  const emplacements = new WeakMap();
  const observation = { images: [], envoisTampons: 0 };
  let derniere = null;
  const estAxonometrie = contexte => contexte.canvas.classList.contains("gd-diagramme-canevas");
  original.getUniformLocation = function (programme, nom) {
    const valeur = getUniformLocation.call(this, programme, nom);
    if (valeur && estAxonometrie(this)) emplacements.set(valeur, nom);
    return valeur;
  };
  original.uniformMatrix4fv = function (position, transpose, data, ...options) {
    if (estAxonometrie(this) && emplacements.get(position) === "modelViewMatrix")
      derniere = Array.from(data).slice(options[0] ?? 0, (options[0] ?? 0) + 16);
    return uniformMatrix4fv.call(this, position, transpose, data, ...options);
  };
  original.clear = function (masque) {
    if (estAxonometrie(this)) observation.images.push([]);
    return clear.call(this, masque);
  };
  function observerDessin(dessiner) {
    return function (...args) {
      if (estAxonometrie(this) && derniere && this.getParameter(this.COLOR_WRITEMASK)[0])
        observation.images.at(-1)?.push(derniere);
      return dessiner.apply(this, args);
    };
  }
  original.drawArrays = observerDessin(drawArrays);
  original.drawElements = observerDessin(drawElements);
  original.bufferData = function (...args) {
    if (estAxonometrie(this)) observation.envoisTampons++;
    return bufferData.apply(this, args);
  };
  window.temoinEclate = observation;
}

const recette = await createServer({
  appType: "custom",
  root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, esbuild: { jsx: "automatic" },
  server: { host: "127.0.0.1", port: 0, hmr: false }, optimizeDeps: { force: true, entries: ["e2e/gde-axonometrie-hote.tsx"] },
});
let navigateur;
try {
  await recette.listen();
  const origine = recette.resolvedUrls.local[0];
  navigateur = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  for (const [langue, width, reducedMotion] of [["fr", 1280, "no-preference"], ["en", 390, "reduce"]]) {
    const page = await navigateur.newPage({ viewport: { width, height: 900 }, reducedMotion, hasTouch: width === 390 });
    try {
      const erreurs = [], mutations = [], lectures = [];
      const francais = langue === "fr";
      page.on("pageerror", e => erreurs.push(e.message));
      await page.clock.install();
      await page.addInitScript(observerWebGL);
      await page.route(origine + "gde-eclate", route => route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="${langue}"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/e2e/gde-axonometrie-hote.tsx"></script></body></html>`,
      }));
      await page.route("**/geodata/api/**", route => {
        const requete = route.request();
        const chemin = new URL(requete.url()).pathname.slice("/geodata/api/".length);
        if (requete.method() === "GET") lectures.push(chemin);
        else mutations.push([requete.method(), chemin]);
        if (chemin === "zones") return route.fulfill({ json: { zones: [zone] } });
        const couche = couches.find(c => chemin === "couches/" + c.id);
        if (couche) return route.fulfill({ json: couche });
        if (chemin.startsWith("tuiles/")) return route.fulfill({ contentType: "application/x-protobuf", body: Buffer.alloc(0) });
        return route.fulfill({ status: 404, json: {} });
      });

      await page.goto(origine + "gde-eclate");
      await page.locator("[data-gd-synthetique]").waitFor();
      await page.locator("[data-gd-diagramme]").click();
      const dialogue = page.getByRole("dialog");
      const axonometrie = dialogue.getByRole("button", { name: francais ? "Axonométrie" : "Axonometric", exact: true });
      await dialogue.locator("svg[role=img]").waitFor();
      await axonometrie.click();
      const commandes = dialogue.locator("[data-gd-eclatement]");
      const saisie = commandes.getByRole("spinbutton");
      const action = commandes.getByRole("button");
      const choisirCentre = dialogue.getByRole("button", { name: francais ? "Sélectionner au centre" : "Select at center" });
      await deplierSection(dialogue, "presentation");
      await commandes.waitFor();
      assert.equal(await saisie.getAttribute("max"), null);
      assert.equal(await action.isDisabled(), true);
      await choisirCentre.click();
      const selection = dialogue.locator("[data-gd-objet-selectionne]");
      await selection.waitFor();
      const identite = await selection.textContent();
      await page.waitForFunction(() => window.temoinEclate.images.some(image => image.length >= 4));
      const avant = await page.evaluate(() => {
        const { images, envoisTampons } = window.temoinEclate;
        return { matrice: images.filter(image => image.length >= 4).at(-1).slice(0, 3), envoisTampons, images: images.length };
      });
      const lecturesAvant = lectures.filter(chemin => !chemin.startsWith("tuiles/")).length;
      await saisie.fill(String(espacementDuTemoin));
      assert.equal(await action.textContent().then(s => s.trim()), francais ? "Éclater" : "Explode");
      assert.equal(await action.isEnabled(), true);
      // Exécuter les images intermédiaires même si Chromium est temporairement occupé.
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 10_000));
      await action.dispatchEvent("click");
      await page.clock.runFor(320);
      await page.clock.resume();
      await page.waitForFunction(({ avant, espacement, tolerance }) => {
        const derniere = window.temoinEclate.images.slice(avant.images).filter(image => image.length >= 3).at(-1);
        if (!derniere) return false;
        return [1, 2].every(i => Math.abs(Math.hypot(...derniere[i].slice(12, 15)
          .map((n, axe) => n - avant.matrice[i][12 + axe])) - i * espacement) < tolerance);
      }, { avant, espacement: espacementDuTemoin, tolerance: toleranceDuTemoin });
      const ecart = await page.evaluate(avant => window.temoinEclate.images.slice(avant.images)
        .filter(image => image.length >= 3).map(image => image.slice(0, 3)), avant);
      assert.deepEqual(ecart.at(-1)[0], avant.matrice[0]);
      const intermediaire = ecart.some(image => {
        const distance = Math.hypot(...image[2].slice(12, 15).map((n, axe) => n - avant.matrice[2][12 + axe]));
        return distance > toleranceDuTemoin && distance < 2 * espacementDuTemoin - toleranceDuTemoin;
      });
      assert.equal(intermediaire, reducedMotion === "no-preference");
      assert.equal(await selection.textContent(), identite);

      const avantRetour = await page.evaluate(() => window.temoinEclate.images.length);
      await action.click();
      await page.waitForFunction(({ depuis, attendu }) => window.temoinEclate.images.slice(depuis).some(
        image => JSON.stringify(image.slice(0, 3)) === JSON.stringify(attendu),
      ), { depuis: avantRetour, attendu: avant.matrice });
      assert.equal(await page.evaluate(() => window.temoinEclate.envoisTampons), avant.envoisTampons);
      assert.equal(lectures.filter(chemin => !chemin.startsWith("tuiles/")).length, lecturesAvant);
      assert.equal(await selection.textContent(), identite);

      const boutonPlan = dialogue.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Plan", exact: true });
      await boutonPlan.click();
      await commandes.waitFor({ state: "detached" });
      await axonometrie.click();
      await deplierSection(dialogue, "presentation");
      await commandes.waitFor();
      assert.equal(await saisie.inputValue(), String(espacementDuTemoin));
      assert.equal(await action.getAttribute("aria-pressed"), "false");

      await action.click();
      await boutonPlan.click();
      await commandes.waitFor({ state: "detached" });
      const depuisPlan = await page.evaluate(() => window.temoinEclate.images.length);
      await axonometrie.click();
      await deplierSection(dialogue, "presentation");
      await commandes.waitFor();
      assert.equal(await saisie.inputValue(), String(espacementDuTemoin));
      assert.equal(await action.getAttribute("aria-pressed"), "true");
      await page.waitForFunction(({ depuis, espacement, tolerance }) => {
        const image = window.temoinEclate.images.slice(depuis).find(image => image.length >= 3);
        return image && [1, 2].every(i => Math.abs(Math.hypot(...image[i].slice(12, 15)
          .map((n, axe) => n - image[0][12 + axe])) - i * espacement) < tolerance);
      }, { depuis: depuisPlan, espacement: espacementDuTemoin, tolerance: toleranceDuTemoin });
      assert.equal(await selection.textContent(), identite);

      if (francais) {
        const milieu = dialogue.getByRole("group", { name: titres[ids[1]], exact: true });
        const visibilite = milieu.getByRole("button", { name: "Afficher la couche" });
        assert.equal(await visibilite.getAttribute("aria-pressed"), "true");
        const depuis = await page.evaluate(() => window.temoinEclate.images.length);
        await visibilite.click();
        await page.waitForFunction(({ depuis, espacement, tolerance }) => {
          const image = window.temoinEclate.images.slice(depuis).filter(image => image.length === 3).at(-1);
          return image && Math.abs(Math.hypot(...image[1].slice(12, 15)
            .map((n, axe) => n - image[0][12 + axe])) - 2 * espacement) < tolerance;
        }, { depuis, espacement: espacementDuTemoin, tolerance: toleranceDuTemoin });
        assert.equal(await visibilite.getAttribute("aria-pressed"), "false");
        assert.equal(await selection.textContent(), identite);

        await visibilite.click();
        await commandes.waitFor();
        assert.equal(await visibilite.getAttribute("aria-pressed"), "true");
        await milieu.getByRole("button", { name: "Monter la couche" }).click();
        assert.equal(await selection.textContent(), identite);
        const avantRassemblement = await page.evaluate(() => window.temoinEclate.images.length);
        await action.click();
        await page.waitForFunction(depuis => {
          if (window.temoinEclate.images.length <= depuis) return false;
          const image = window.temoinEclate.images.at(-1);
          return image?.length >= 3 && [1, 2].every(i => image[i].slice(12, 15)
            .every((n, axe) => n === image[0][12 + axe]));
        }, avantRassemblement);
        await choisirCentre.click();
        assert.match(await selection.textContent(), new RegExp(ids[1] + "$"));
      }

      await action.click();
      await page.locator("[data-gd-revoquer]").evaluate(el => el.click());
      await dialogue.locator("[data-gd-axonometrie]").waitFor({ state: "detached" });
      await dialogue.locator("svg[role=img]").waitFor();
      assert.equal(await selection.count(), 0);
      assert(await dialogue.evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.deepEqual(mutations, []);
      assert.deepEqual(erreurs, []);
      console.log(`GDE-L07 ${langue} ${width}px ${reducedMotion} OK`);
    } finally {
      await page.close();
    }
  }
} finally {
  await navigateur?.close();
  await recette.close();
}
