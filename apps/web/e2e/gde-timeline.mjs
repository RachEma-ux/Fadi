// Depuis apps/web : CHROMIUM_PATH=/usr/bin/chromium node e2e/gde-timeline.mjs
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
const titres = ["Triangle synthétique", "Milieu synthétique", "Haut synthétique"];
const couches = ids.map((id, rang) => ({
  id, titre: titres[rang], description: "", typeGeometrie: "polygone", niveau: null,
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
const echecs = [];
try {
  await recette.listen();
  const origine = recette.resolvedUrls.local[0];
  navigateur = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  for (const [langue, width, reducedMotion] of [["fr", 1280, "no-preference"], ["en", 390, "no-preference"], ["en", 390, "reduce"]]) {
    const page = await navigateur.newPage({ viewport: { width, height: 900 }, reducedMotion, hasTouch: width === 390 });
    try {
      const erreurs = [], mutations = [], lectures = [];
      const francais = langue === "fr";
      page.on("pageerror", e => erreurs.push(e.message));
      await page.clock.install();
      await page.addInitScript(observerWebGL);
      await page.route(new RegExp("/gde-timeline(?:[?].*)?$"), route => route.fulfill({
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

      await page.goto(origine + "gde-timeline");
      await page.locator("[data-gd-synthetique]").waitFor();
      await page.locator("[data-gd-diagramme]").click();
      const dialogue = page.getByRole("dialog");
      const axonometrie = dialogue.getByRole("button", { name: francais ? "Axonométrie" : "Axonometric", exact: true });
      await dialogue.locator("svg[role=img]").waitFor();
      // Témoin hors produit, sur le lecteur réellement utilisé par le panneau.
      await page.evaluate(async () => {
        const {LecteurScene3D} = await import("/src/lib/moteur-3d/lecteur-scene.ts");
        const proto = LecteurScene3D.prototype;
        const {liberer, rendreImage} = proto;
        const trace = window.traceRecit = {images:0, sorties:[]};
        const pose = c => [c.zoom, ...c.position.toArray(), ...c.quaternion.toArray(), c.near, c.far];
        proto.rendreImage = function(...args) {
          trace.images++;
          trace.pose = pose(this.parallele);
          return rendreImage.apply(this,args);
        };
        proto.liberer = function() {
          trace.sorties.push({pose:pose(this.parallele),images:trace.images});
          return liberer.call(this);
        };
      });
      await axonometrie.click();
      const recit = dialogue.locator("[data-gd-recit]");
      const curseur = recit.getByRole("slider");
      const lecture = recit.locator("[data-gd-lecture]");
      const compteur = recit.locator("[data-gd-compteur]");
      const chapitre = recit.locator(".gd-chapitres button");
      const zoom = dialogue.getByRole("button", { name: francais ? "Zoom avant" : "Zoom in", exact: true });
      await recit.waitFor({timeout:10000});
      await zoom.waitFor({timeout:5000});
      await compteur.waitFor();
      // Sections pliées par défaut, boutons de lecture visibles, puis dépliées pour les contrôles.
      assert.equal(await dialogue.locator("details[data-gd-section][open]").count(),0);
      assert.ok(await lecture.isVisible());
      const deplier = () => deplierSection(dialogue,"progression","chapitres","calques-visibles","presentation");
      await deplier();
      assert.equal(await chapitre.count(),3);
      assert.ok(await dialogue.evaluate(el => el.scrollWidth <= el.clientWidth+1));
      assert.match(await lecture.innerText(),francais ? /Lire/ : /Play/);
      const aller = async i => {
        if (francais) await chapitre.nth(i).click();
        else await chapitre.nth(i).tap();
        assert.equal(await chapitre.nth(i).getAttribute("aria-pressed"),"true");
      };
      await aller(1);
      assert.match(await compteur.innerText(),francais ? /Chapitre 2 sur 3/ : /Chapter 2 of 3/);
      await curseur.fill("0.5");
      assert.match((await recit.locator(".gd-instant").innerText()).replace(/[^0-9]/g,""),/^31000$/);
      await curseur.press("ArrowLeft");
      assert.ok(Number(await curseur.inputValue()) < 0.5);
      await curseur.press("End");
      assert.equal(await curseur.inputValue(),"1");
      await recit.getByRole("button",{name:francais?"Précédent":"Previous"}).click();
      assert.ok(Number(await curseur.inputValue()) < 1);
      await curseur.press("Home");
      assert.equal(await curseur.inputValue(),"0");
      await dialogue.getByRole("button",{name:francais?"Sélectionner au centre":"Select at center"}).click();
      await dialogue.locator("[data-gd-objet-selectionne]").waitFor({timeout:3000});
      assert.match(await dialogue.locator("[data-gd-objet-selectionne]").innerText(),/triangle-synthetique$/);
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 500));
      const image = () => page.evaluate(() => window.temoinEclate.images.filter(v => v.length).at(-1));
      const reseau = [];
      const compter = r => reseau.push(r.url());
      page.on("request", compter);
      if (reducedMotion === "no-preference") {
        // L’horloge Playwright reste arrêtée. Livrer les rappels par lots
        // jusqu’à chaque frontière pour ne pas dépendre de la vitesse du GPU.
        await page.evaluate(() => {
          const raf = window.requestAnimationFrame, annuler = window.cancelAnimationFrame;
          const file = new Map();
          let id = -1, temps = performance.now();
          window.requestAnimationFrame = rappel => { file.set(--id, rappel); return id; };
          window.cancelAnimationFrame = cle => { if (!file.delete(cle)) annuler.call(window, cle); };
          window.cadence = {
            avancer(pas) {
              for (let ecoule = 0; ecoule < 3000; ecoule += pas) {
                temps += pas;
                const image = Array.from(file.values());
                file.clear();
                for (const rappel of image) rappel(temps);
              }
            },
            reinitialiser() { temps = performance.now(); },
            restaurer() {
              window.requestAnimationFrame = raf;
              window.cancelAnimationFrame = annuler;
              for (const rappel of file.values()) requestAnimationFrame(rappel);
            },
          };
        });
        for (const pas of [100, 50]) {
          await curseur.press("Home");
          await page.evaluate(() => window.cadence.reinitialiser());
          await lecture.press("Space");
          for (const index of [1, 2]) {
            await page.evaluate(dt => window.cadence.avancer(dt), pas);
            const instant = index === 1 ? "1000" : "61000";
            await page.waitForFunction(ms => document.querySelector(".gd-instant strong").textContent.replace(/[^0-9]/g,"") === ms,
              instant, { polling: 20, timeout: 3000 });
            const actif = await chapitre.evaluateAll(elements => elements.findIndex(b => b.getAttribute("aria-pressed") === "true"));
            const visibles = await recit.locator("[data-gd-calque-visible]").allTextContents();
            console.log("Cadence", langue, width, pas, index * 3000, actif + 1, visibles);
            assert.equal(actif, index);
            assert.deepEqual(visibles, titres.slice(0, index + 1));
          }
          await lecture.press("Space");
        }
        await page.evaluate(() => window.cadence.restaurer());
        await curseur.press("Home");
      }
      const jouer = async () => {
        await lecture.press("Space");
        const etapes = [];
        for (const ms of [1600, 3200, 4800]) {
          await page.clock.fastForward(ms);
          await page.clock.runFor(64);
          etapes.push({ p: Number(await curseur.inputValue()), matrice: await image() });
        }
        assert.equal(etapes[2].p,1);
        if (reducedMotion === "no-preference") {
          assert.ok(etapes[0].p > 0 && etapes[0].p < 1/3);
          assert.ok(etapes[1].p > 1/3 && etapes[1].p < 2/3);
          assert.notDeepEqual(etapes[0].matrice[0],etapes[1].matrice[0]);
          assert.ok(etapes[1].matrice.length > etapes[0].matrice.length);
        } else {
          assert.ok(etapes.every(e=>e.p===1));
          assert.match(await recit.innerText(),/Reduced motion/);
        }
        return etapes;
      };
      const premier = await jouer();
      const second = await jouer();
      assert.deepEqual(second,premier);
      page.off("request", compter);
      assert.deepEqual(reseau,[]);
      assert.deepEqual(mutations,[]);
      const retour = recit.getByRole("button", { name: francais ? "Vue initiale" : "Initial view" });
      await retour.press("Enter");
      await page.clock.runFor(64);
      assert.equal(await compteur.count(),0);
      assert.equal(await recit.locator("[aria-pressed=true]").count(),0);
      const initiale = await page.evaluate(() => window.traceRecit.pose);
      await chapitre.last().press("Enter");
      await page.clock.runFor(64);
      assert.notDeepEqual(await page.evaluate(() => window.traceRecit.pose), initiale);
      const verifierSortie = async () => {
        await page.clock.runFor(400);
        const trace = await page.evaluate(() => window.traceRecit);
        const sortie = trace.sorties.at(-1);
        assert.equal(trace.images,sortie.images);
        sortie.pose.forEach((v,i)=>assert.ok(Math.abs(v-initiale[i]) < 1e-10, "Pose non restaurée : "+v+" au lieu de "+initiale[i]));
      };
      await dialogue.locator("[data-gd-modes-apercu]").getByRole("button",{name:"Plan",exact:true}).press("Enter");
      await verifierSortie();
      await axonometrie.press("Enter");
      await page.clock.runFor(120);
      await deplier();
      await chapitre.first().press("Enter");
      await page.clock.runFor(64);
      const ecartement = dialogue.locator("[data-gd-eclatement]").getByRole("spinbutton");
      await ecartement.fill("1.25");
      await page.clock.runFor(64);
      assert.equal(await compteur.count(),0);
      await dialogue.locator("[data-gd-eclatement] button").press("Enter");
      await page.clock.runFor(320);
      await lecture.press("Space");
      await page.clock.runFor(160);
      if (reducedMotion === "no-preference") {
        await lecture.press("Space");
        await page.clock.runFor(64);
        const arret = await curseur.inputValue();
        await page.clock.runFor(320);
        assert.equal(await curseur.inputValue(),arret);
        await lecture.press("Space");
      }
      await page.locator("[data-gd-revoquer]").evaluate(el => el.click());
      await page.clock.runFor(100);
      assert.equal(await recit.count(),0);
      await verifierSortie();
      await page.clock.resume();
      for (const cas of ["long","absent"]) {
        await page.goto(origine+"gde-timeline?"+cas);
        await page.locator("[data-gd-diagramme]").click();
        await dialogue.locator("svg[role=img]").waitFor();
        await axonometrie.click();
        if (cas==="long") {
          await deplier();
          await chapitre.nth(21).waitFor();
          await aller(15);
          assert.match(await compteur.innerText(),francais?/Chapitre 16 sur 22/:/Chapter 16 of 22/);
          await recit.getByRole("button",{name:francais?"Suivant":"Next"}).click();
          assert.equal(await chapitre.nth(16).getAttribute("aria-pressed"),"true");
        } else {
          const vide=dialogue.locator("[data-gd-sans-recit]");
          await vide.waitFor({timeout:5000});
          assert.match(await vide.innerText(),francais?/Aucune narration disponible/:/No narrative available/);
          for (const titre of titres) assert.ok((await vide.innerText()).includes(titre));
          assert.equal(await vide.locator("button,input").count(),0);
          assert.equal(await recit.count(),0);
        }
      }
      assert.deepEqual(erreurs,[]);
      console.log("T06",langue,width,reducedMotion,"deux lectures identiques, requêtes",reseau.length);
    } catch (erreur) { echecs.push(erreur); } finally { await page.close(); }
  }
  if (echecs.length) throw new AggregateError(echecs, "T06");
} finally {
  await navigateur?.close();
  await recette.close();
}
